// Enlace de donación (Ko-fi, Buy Me a Coffee, PayPal…). Pégalo aquí para activar el botón.
const SUPPORT_URL = '';

const PDF_URL = 'libro.pdf';

const readerEl = document.getElementById('leer');
const viewport = document.getElementById('viewport');
const pagesEl = document.getElementById('pages');
const statusEl = document.getElementById('status');
const pageNowEl = document.getElementById('pageNow');
const pageTotalEl = document.getElementById('pageTotal');
const prevBtn = document.getElementById('prevBtn');
const nextBtn = document.getElementById('nextBtn');
const zoomIn = document.getElementById('zoomIn');
const zoomOut = document.getElementById('zoomOut');
const zoomLabel = document.getElementById('zoomLabel');
const fullscreenBtn = document.getElementById('fullscreenBtn');
const fsExitBtn = document.getElementById('fsExitBtn');
const progressFill = document.getElementById('progressFill');
const supportBtn = document.getElementById('supportBtn');
const supportNote = document.getElementById('supportNote');

if (SUPPORT_URL) {
  supportBtn.href = SUPPORT_URL;
  supportBtn.hidden = false;
} else {
  supportNote.textContent = 'El botón de donación se activará cuando el autor agregue su enlace.';
}

// Los navegadores internos de Instagram, Facebook y TikTok no pueden guardar
// archivos: al pedir una descarga solo ofrecen abrir el navegador del teléfono.
// Ahí mostramos el aviso y el botón dispara esa apertura externa, donde el PDF
// sí se descarga (GitHub Releases lo sirve como adjunto).
const inAppBrowser = /Instagram|FBAN|FBAV|FB_IAB|TikTok|BytedanceWebview/i.test(navigator.userAgent);
if (inAppBrowser) {
  document.querySelectorAll('.inapp-hint').forEach((el) => { el.hidden = false; });
  document.querySelectorAll('a[download]').forEach((link) => {
    link.target = '_blank';
    link.rel = 'noopener';
  });
}

if (typeof pdfjsLib === 'undefined') {
  statusEl.textContent = 'No se pudo cargar el visor. Revisa tu conexión o descarga el PDF.';
} else {
  pdfjsLib.GlobalWorkerOptions.workerSrc =
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

  let pdfDoc = null;
  let zoom = 1;
  let currentCssWidth = 0;
  let lastLayoutWidth = 0;
  const pages = [];
  const visible = new Set();
  const queue = [];
  let working = false;

  pdfjsLib.getDocument(PDF_URL).promise
    .then((doc) => {
      pdfDoc = doc;
      pageTotalEl.textContent = doc.numPages;
      const pagePromises = [];
      for (let i = 1; i <= doc.numPages; i++) pagePromises.push(doc.getPage(i));
      return Promise.all(pagePromises);
    })
    .then((pageObjs) => {
      statusEl.remove();
      pageObjs.forEach((page, i) => {
        const base = page.getViewport({ scale: 1 });
        const ratio = base.height / base.width;

        const wrap = document.createElement('div');
        wrap.className = 'reader__page';
        wrap.style.aspectRatio = `${base.width} / ${base.height}`;

        const canvas = document.createElement('canvas');
        wrap.appendChild(canvas);
        pagesEl.appendChild(wrap);

        pages.push({
          num: i + 1,
          wrap,
          canvas,
          page,
          width: base.width,
          ratio,
          renderedWidth: 0,
        });
      });

      setupObserver();
      layout();
      renderVisible();
      updateScrollUI();
    })
    .catch(() => {
      statusEl.textContent = 'No se pudo cargar el libro. Intenta recargar la página.';
    });

  function setupObserver() {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const item = pages.find((p) => p.wrap === entry.target);
          if (!item) return;
          if (entry.isIntersecting) {
            visible.add(item);
            if (item.renderedWidth !== currentCssWidth) enqueue(item);
          } else {
            visible.delete(item);
          }
        });
      },
      { root: viewport, rootMargin: '600px 0px' }
    );
    pages.forEach((p) => observer.observe(p.wrap));
  }

  // Cambia el tamaño de TODAS las hojas a la vez (marco y canvas),
  // así nunca quedan páginas con tamaños distintos mientras se redibujan.
  function layout() {
    const style = getComputedStyle(viewport);
    const padX = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
    const padY = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
    const available = Math.max(viewport.clientWidth - padX, 220);
    let baseWidth = available;
    // En pantalla completa la hoja se ajusta también al alto, para que entre entera.
    if (readerEl.classList.contains('is-fullscreen') && pages.length) {
      const availableH = Math.max(viewport.clientHeight - padY, 160);
      baseWidth = Math.min(available, availableH / pages[0].ratio);
    }
    const cssWidth = Math.floor(baseWidth * zoom);
    const changed = cssWidth !== lastLayoutWidth;
    if (!changed) return false;
    currentCssWidth = cssWidth;
    lastLayoutWidth = cssWidth;
    pages.forEach((p) => {
      const cssHeight = Math.round(cssWidth * p.ratio);
      p.wrap.style.width = cssWidth + 'px';
      p.wrap.style.height = cssHeight + 'px';
      p.canvas.style.width = cssWidth + 'px';
      p.canvas.style.height = cssHeight + 'px';
    });
    return true;
  }

  function renderVisible() {
    pages.forEach((p) => {
      if (visible.has(p)) enqueue(p);
    });
  }

  function enqueue(item) {
    if (!queue.includes(item)) queue.push(item);
    runQueue();
  }

  function runQueue() {
    if (working) return;
    const item = queue.shift();
    if (!item) return;
    working = true;

    const cssWidth = currentCssWidth;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const vp = item.page.getViewport({ scale: (cssWidth * dpr) / item.width });

    item.canvas.width = Math.floor(vp.width);
    item.canvas.height = Math.floor(vp.height);

    item.page
      .render({ canvasContext: item.canvas.getContext('2d'), viewport: vp })
      .promise.then(() => {
        item.renderedWidth = cssWidth;
      })
      .catch(() => {})
      .finally(() => {
        working = false;
        runQueue();
      });
  }

  function scrollByPage(dir) {
    viewport.scrollBy({ top: dir * viewport.clientHeight * 0.85, behavior: 'smooth' });
  }

  function updateScrollUI() {
    const max = viewport.scrollHeight - viewport.clientHeight;
    const ratio = max > 0 ? Math.min(Math.max(viewport.scrollTop / max, 0), 1) : 0;
    progressFill.style.width = ratio * 100 + '%';

    if (!pages.length) return;
    const mid = viewport.getBoundingClientRect().top + viewport.clientHeight / 2;
    let current = 1;
    for (const p of pages) {
      const r = p.wrap.getBoundingClientRect();
      if (r.top <= mid) current = p.num;
      else break;
    }
    pageNowEl.textContent = current;
  }

  prevBtn.addEventListener('click', () => scrollByPage(-1));
  nextBtn.addEventListener('click', () => scrollByPage(1));

  zoomIn.addEventListener('click', () => {
    zoom = Math.min(2.4, +(zoom + 0.15).toFixed(2));
    zoomLabel.textContent = Math.round(zoom * 100) + '%';
    zoomOut.disabled = zoom <= 0.6;
    zoomIn.disabled = zoom >= 2.4;
    if (layout()) renderVisible();
  });
  zoomOut.addEventListener('click', () => {
    zoom = Math.max(0.6, +(zoom - 0.15).toFixed(2));
    zoomLabel.textContent = Math.round(zoom * 100) + '%';
    zoomOut.disabled = zoom <= 0.6;
    zoomIn.disabled = zoom >= 2.4;
    if (layout()) renderVisible();
  });

  viewport.addEventListener('scroll', updateScrollUI, { passive: true });

  // Pantalla completa de lectura: modo inmersivo dentro de la misma página.
  // El lector ocupa toda la ventana sin salir de la página; se sale con el
  // botón de minimizar, el botón de pantalla completa o la tecla Escape.
  function setReaderFullscreen(on) {
    if (readerEl.classList.contains('is-fullscreen') === on) return;
    readerEl.classList.toggle('is-fullscreen', on);
    document.body.classList.toggle('reader-locked', on);
    const label = on ? 'Salir de pantalla completa' : 'Pantalla completa';
    fullscreenBtn.setAttribute('aria-label', label);
    fullscreenBtn.title = label;
    lastLayoutWidth = -1;
    requestAnimationFrame(() => {
      if (layout()) renderVisible();
      updateScrollUI();
    });
  }

  fullscreenBtn.addEventListener('click', () => {
    setReaderFullscreen(!readerEl.classList.contains('is-fullscreen'));
  });
  fsExitBtn.addEventListener('click', () => setReaderFullscreen(false));

  document.addEventListener('keydown', (e) => {
    if (e.target.matches('input, textarea')) return;
    if (e.key === 'Escape' && readerEl.classList.contains('is-fullscreen')) {
      setReaderFullscreen(false);
      return;
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') scrollByPage(-1);
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') scrollByPage(1);
  });

  let resizeTimer = null;
  window.addEventListener('resize', () => {
    if (!pdfDoc) return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (layout()) renderVisible();
      updateScrollUI();
    }, 100);
  });
}

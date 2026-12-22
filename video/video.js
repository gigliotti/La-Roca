// La Roca · portada de video. El scroll es la barra de tiempo de la película:
// bajar la avanza, quedarse quieto la pausa y subir la retrocede.
(() => {
  const FPS = 24;
  const SUAVIDAD = 90; // ms que tarda la imagen en alcanzar al scroll

  const raiz = document.documentElement;
  const quieto = matchMedia('(prefers-reduced-motion: reduce)');
  const vertical = matchMedia('(max-aspect-ratio: 4/5)');
  const escenas = [...document.querySelectorAll('.escena')].map((nodo) => ({
    nodo,
    cuadro: nodo.querySelector('.cuadro'),
    toma: nodo.dataset.toma,
    video: null,
    dato: null, // promesa con la dirección local del clip ya descargado
  }));
  const capitulos = document.getElementById('capitulos');
  const enlaces = [...capitulos.querySelectorAll('a')];
  const grano = document.querySelector('.grano');

  let encendido = false;
  let puedeBajar = false; // los clips esperan a que la página termine de cargar
  let inicio = 0;
  let largo = 1;
  let actual = 0; // posición en la película: 3.5 = mitad de la cuarta escena
  let meta = 0;
  let activa = -1;
  let pedido = 0;
  let antes = 0;

  const limitar = (x, a, b) => Math.min(b, Math.max(a, x));

  // ---------- Clips ----------

  function bajar(e) {
    const formato = vertical.matches ? 'v' : 'h';
    e.dato ??= fetch(`/video/media-v1/${e.toma}-${formato}.mp4`)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(r.status))))
      .then((b) => URL.createObjectURL(b))
      .catch(() => { e.dato = null; return null; }); // si falla queda la foto
    return e.dato;
  }

  function montar(e) {
    if (e.video) return;
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.disablePictureInPicture = true;
    v.tabIndex = -1;
    v.setAttribute('aria-hidden', 'true');
    e.video = v;
    e.puesto = -1;
    v.addEventListener('loadeddata', () => {
      // iOS no dibuja los cuadros de un video que nunca arrancó
      v.play().then(() => v.pause(), () => {}).finally(() => { e.lista = true; ubicar(e); });
    }, { once: true });
    v.addEventListener('seeked', () => {
      if (e.video !== v) return;
      v.classList.add('lista');
      ubicar(e);
    });
    e.cuadro.querySelector('.foto').after(v);
    bajar(e).then((url) => {
      if (url && e.video === v) v.src = url;
      else if (!url && e.video === v) desmontar(e);
    });
  }

  function desmontar(e) {
    if (!e.video) return;
    e.video.removeAttribute('src');
    e.video.load();
    e.video.remove();
    e.video = null;
    e.lista = false;
  }

  // Lleva el video de la escena al cuadro que le toca. Si está ocupado, se reintenta al terminar.
  function ubicar(e) {
    const v = e.video;
    if (!v || !e.lista || v.seeking || !v.duration) return;
    const cuadros = Math.round(v.duration * FPS);
    const p = limitar(actual - escenas.indexOf(e), 0, 1);
    const n = limitar(Math.floor(p * cuadros), 0, cuadros - 1);
    if (n === e.puesto) return;
    e.puesto = n;
    v.currentTime = (n + 0.5) / FPS;
  }

  function acomodarClips() {
    escenas.forEach((e, k) => {
      const d = k - activa;
      e.nodo.classList.toggle('cerca', Math.abs(d) <= 1);
      if (Math.abs(d) > 1) desmontar(e);
    });
    if (!puedeBajar) return;
    // Primero lo que se ve, después lo que viene
    [0, 1, -1].forEach((d) => escenas[activa + d] && montar(escenas[activa + d]));
    if (escenas[activa + 2]) bajar(escenas[activa + 1]).then(() => encendido && bajar(escenas[activa + 2] ?? escenas[activa]));
  }

  // ---------- Reloj ----------

  function medir() {
    const antesLargo = largo;
    const enPelicula = meta < escenas.length - 0.001;
    inicio = escenas[0].nodo.offsetTop;
    largo = escenas[0].nodo.offsetHeight || 1;
    // Al girar el teléfono o cambiar la ventana, la película sigue en el mismo cuadro
    if (largo !== antesLargo && enPelicula) scrollTo(0, inicio + meta * largo);
    leer();
  }

  function leer() {
    meta = limitar((scrollY - inicio) / largo, 0, escenas.length - 0.0001);
    if (!pedido) { antes = performance.now(); pedido = requestAnimationFrame(cuadro); }
  }

  function cuadro(ahora) {
    pedido = 0;
    if (!encendido) return;
    const dt = Math.min(64, Math.max(0, ahora - antes));
    antes = ahora;
    const falta = meta - actual;
    // Un salto largo (menú de escenas, tecla Fin) corta directo: no pasa todas las tomas volando
    if (Math.abs(falta) > 1.2 || Math.abs(falta) < 0.0005) actual = meta;
    else actual += falta * (1 - Math.exp(-dt / SUAVIDAD));
    dibujar();
    if (actual !== meta) pedido = requestAnimationFrame(cuadro);
  }

  function dibujar() {
    const k = Math.floor(actual);
    if (k !== activa) {
      escenas[activa]?.nodo.classList.remove('activa');
      enlaces[activa]?.removeAttribute('aria-current');
      activa = k;
      escenas[k].nodo.classList.add('activa');
      enlaces[k].setAttribute('aria-current', 'true');
      acomodarClips();
    }
    const e = escenas[k];
    e.nodo.style.setProperty('--p', (actual - k).toFixed(4));
    [e, escenas[k + 1], escenas[k - 1]].forEach((x) => x && ubicar(x));
    const n = Math.floor(actual * 115);
    grano.style.backgroundPosition = `${(n * 67) % 160}px ${(n * 101) % 160}px`;
  }

  // ---------- Encendido ----------

  function encender() {
    if (encendido) return;
    const donde = scrollY / Math.max(1, escenas[0].nodo.offsetHeight);
    encendido = true;
    raiz.classList.add('cine');
    capitulos.hidden = false;
    largo = escenas[0].nodo.offsetHeight;
    if (scrollY > 0 && donde > 0) scrollTo(0, donde * largo);
    addEventListener('scroll', leer, { passive: true });
    addEventListener('resize', medir);
    inicio = escenas[0].nodo.offsetTop;
    leer();
    actual = meta;
    dibujar();
  }

  function apagar() {
    if (!encendido) return;
    encendido = false;
    raiz.classList.remove('cine');
    capitulos.hidden = true;
    removeEventListener('scroll', leer);
    removeEventListener('resize', medir);
    escenas.forEach((e) => { desmontar(e); e.nodo.classList.remove('activa', 'cerca'); });
    enlaces.forEach((a) => a.removeAttribute('aria-current'));
    activa = -1;
  }

  const elegir = () => {
    if (quieto.matches || navigator.connection?.saveData) apagar();
    else encender();
  };
  quieto.addEventListener('change', elegir);

  // Al girar el teléfono cambia el recorte: se descartan los clips del otro formato
  vertical.addEventListener('change', () => {
    escenas.forEach((e) => {
      desmontar(e);
      e.dato?.then((url) => url && URL.revokeObjectURL(url));
      e.dato = null;
    });
    if (encendido) { medir(); acomodarClips(); }
  });

  const empezarABajar = () => setTimeout(() => {
    puedeBajar = true;
    if (encendido) acomodarClips();
  }, 200);
  if (document.readyState === 'complete') empezarABajar();
  else addEventListener('load', empezarABajar, { once: true });

  elegir();

  // Cuando la sección de Bruno tapa la película, lo que quedó debajo no recibe el foco
  new IntersectionObserver(([pelicula]) => {
    document.getElementById('cabecera').inert = !pelicula.isIntersecting;
    capitulos.inert = !pelicula.isIntersecting;
  }, { rootMargin: '-1px 0px -98% 0px' }).observe(document.getElementById('pelicula'));

  // ---------- Video completo, con sonido ----------

  const sala = document.getElementById('sala');
  const abrir = document.getElementById('abrir-video');
  const completo = document.getElementById('video-completo');
  if (sala.showModal) {
    abrir.hidden = false;
    abrir.addEventListener('click', () => { sala.showModal(); completo.play().catch(() => {}); });
    document.getElementById('cerrar-video').addEventListener('click', () => sala.close());
    sala.addEventListener('click', (ev) => { if (ev.target === sala) sala.close(); });
    sala.addEventListener('close', () => completo.pause());
  }
})();

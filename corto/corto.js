// La Roca · "Martes", el corto. El scroll es la barra de tiempo:
// bajar lo avanza, quedarse quieto lo pausa y subir lo retrocede.
// Todo se mide en segundos de película, porque cada plano dura distinto.
(() => {
  const FPS = 24;
  const SUAVIDAD = 90; // ms que tarda la imagen en alcanzar al scroll

  const raiz = document.documentElement;
  const quieto = matchMedia('(prefers-reduced-motion: reduce)');
  const vertical = matchMedia('(max-aspect-ratio: 4/5)');
  const cabecera = document.getElementById('cabecera');
  const capitulos = document.getElementById('capitulos');
  const enlaces = [...capitulos.querySelectorAll('a')];
  const grano = document.querySelector('.grano');
  const portada = document.querySelector('.portada');

  let total = 0;
  const escenas = [...document.querySelectorAll('.escena')].map((nodo) => {
    const dura = Number(nodo.dataset.dura);
    const e = {
      nodo,
      cuadro: nodo.querySelector('.cuadro'),
      texto: nodo.querySelector('.texto'),
      parte: nodo.closest('.capitulo').id,
      toma: nodo.dataset.toma,
      dura,
      desde: total,
      video: null,
      dato: null, // promesa con la dirección local del clip ya descargado
    };
    total += dura;
    nodo.style.setProperty('--dura', dura);
    return e;
  });

  let encendido = false;
  let puedeBajar = false; // los clips esperan a que la página termine de cargar
  let inicio = 0;
  let porSegundo = 1; // píxeles de scroll que dura un segundo de película
  let actual = 0;
  let meta = 0;
  let activa = -1;
  let habla = null;
  let pedido = 0;
  let antes = 0;

  const limitar = (x, a, b) => Math.min(b, Math.max(a, x));

  // ---------- Clips ----------

  function bajar(e) {
    const formato = vertical.matches ? 'v' : 'h';
    e.dato ??= fetch(`/corto/media-v1/${e.toma}-${formato}.mp4`)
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
    e.cuadro.append(v);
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

  // Lleva el video del plano al cuadro que le toca. Si está ocupado, se reintenta al terminar.
  function ubicar(e) {
    const v = e.video;
    if (!v || !e.lista || v.seeking || !v.duration) return;
    const cuadros = Math.round(e.dura * FPS);
    const n = limitar(Math.floor((actual - e.desde) * FPS), 0, cuadros - 1);
    if (n === e.puesto) return;
    e.puesto = n;
    v.currentTime = (n + 0.5) / FPS;
  }

  function acomodarClips() {
    escenas.forEach((e, k) => {
      const d = Math.abs(k - activa);
      e.nodo.classList.toggle('cerca', d <= 1);
      if (d > 1) desmontar(e);
    });
    if (!puedeBajar) return;
    // Primero lo que se ve, después lo que viene
    [0, 1, -1].forEach((d) => escenas[activa + d] && montar(escenas[activa + d]));
    const [sigue, ...lejos] = escenas.slice(activa + 1, activa + 5);
    if (sigue) bajar(sigue).then(() => encendido && lejos.forEach(bajar));
  }

  // ---------- Reloj ----------

  function medir() {
    const antesPorSegundo = porSegundo;
    const enPelicula = meta < total - 0.01;
    inicio = escenas[0].nodo.getBoundingClientRect().top + scrollY;
    porSegundo = escenas[0].nodo.offsetHeight / escenas[0].dura || 1;
    // Al girar el teléfono o cambiar la ventana, la película sigue en el mismo cuadro
    if (porSegundo !== antesPorSegundo && enPelicula && meta > 0) scrollTo(0, inicio + meta * porSegundo);
    leer();
  }

  function leer() {
    // El navegador redondea el scroll: un píxel de margen evita quedar en el plano anterior al saltar de parte
    meta = limitar((scrollY - inicio + 1) / porSegundo, 0, total - 0.001);
    if (!pedido) { antes = performance.now(); pedido = requestAnimationFrame(cuadro); }
  }

  function cuadro(ahora) {
    pedido = 0;
    if (!encendido) return;
    const dt = Math.min(64, Math.max(0, ahora - antes));
    antes = ahora;
    const falta = meta - actual;
    // Un salto largo (menú de partes, tecla Fin) corta directo: no pasa todos los planos volando
    if (Math.abs(falta) > 6 || Math.abs(falta) < 0.002) actual = meta;
    else actual += falta * (1 - Math.exp(-dt / SUAVIDAD));
    dibujar();
    if (actual !== meta) pedido = requestAnimationFrame(cuadro);
  }

  function dibujar() {
    let k = escenas.length - 1;
    while (k > 0 && escenas[k].desde > actual) k -= 1;
    if (k !== activa) {
      escenas[activa]?.nodo.classList.remove('activa');
      activa = k;
      escenas[k].nodo.classList.add('activa');
      enlaces.forEach((a) => {
        if (a.hash === `#${escenas[k].parte}`) a.setAttribute('aria-current', 'true');
        else a.removeAttribute('aria-current');
      });
      acomodarClips();
    }
    const e = escenas[k];
    // En vertical el texto va debajo de la imagen: se queda hasta que llega el siguiente
    let q = k;
    if (vertical.matches) while (q > 0 && !escenas[q].texto) q -= 1;
    const nuevo = escenas[q].texto;
    if (nuevo !== habla) {
      habla?.classList.remove('habla');
      nuevo?.classList.add('habla');
      habla = nuevo;
    }
    habla?.style.setProperty('--p', limitar((actual - escenas[q].desde) / escenas[q].dura, 0, 1).toFixed(4));
    portada.style.setProperty('--p', limitar(actual / escenas[0].dura, 0, 1).toFixed(4));
    portada.inert = actual > escenas[0].dura * 0.25;
    [e, escenas[k + 1], escenas[k - 1]].forEach((x) => x && ubicar(x));
    const n = Math.floor(actual * FPS);
    grano.style.backgroundPosition = `${(n * 67) % 160}px ${(n * 101) % 160}px`;
  }

  // ---------- Encendido ----------

  function encender() {
    if (encendido) return;
    encendido = true;
    raiz.classList.add('cine');
    capitulos.hidden = false;
    addEventListener('scroll', leer, { passive: true });
    addEventListener('resize', medir);
    porSegundo = escenas[0].nodo.offsetHeight / escenas[0].dura || 1;
    inicio = escenas[0].nodo.getBoundingClientRect().top + scrollY;
    leer();
    actual = meta;
    dibujar();
  }

  function apagar() {
    if (!encendido) return;
    encendido = false;
    raiz.classList.remove('cine');
    capitulos.hidden = true;
    portada.inert = false;
    removeEventListener('scroll', leer);
    removeEventListener('resize', medir);
    escenas.forEach((e) => { desmontar(e); e.nodo.classList.remove('activa', 'cerca'); });
    habla?.classList.remove('habla');
    habla = null;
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

  // Cuando el cierre tapa la película, lo que quedó debajo no recibe el foco
  new IntersectionObserver(([pelicula]) => {
    cabecera.inert = !pelicula.isIntersecting;
    capitulos.inert = !pelicula.isIntersecting;
  }, { rootMargin: '-1px 0px -98% 0px' }).observe(document.getElementById('pelicula'));

  // ---------- El corto completo, con sonido ----------

  const sala = document.getElementById('sala');
  const completo = document.getElementById('video-completo');
  if (sala.showModal) {
    document.querySelectorAll('.abrir-video').forEach((boton) => {
      boton.hidden = false;
      boton.addEventListener('click', () => { sala.showModal(); completo.play().catch(() => {}); });
    });
    document.getElementById('cerrar-video').addEventListener('click', () => sala.close());
    sala.addEventListener('click', (ev) => { if (ev.target === sala) sala.close(); });
    sala.addEventListener('close', () => completo.pause());
  }
})();

// Modo "a escala real": el modelo aparece en el lugar que decidió el diseñador.
//
// Dos maneras de alinear lo virtual con lo físico (las dos se definen dentro del GLB):
//
// · Marcador QR (recomendada). El GLB trae un plano llamado "marcador" con la imagen del QR, en el
//   lugar exacto donde estará el QR impreso. La app lee la cámara (WebXR Raw Camera Access), encuentra
//   las 4 esquinas del QR en varios cuadros y calcula dónde está el modelo para que el QR virtual caiga
//   sobre el real. El tamaño impreso debe ser el mismo que el del plano: con eso la escala es exacta.
// · Soporte. El GLB trae una cámara llamada "soporte"; la persona deja el teléfono en un soporte fijo y
//   toca Sincronizar. Se usa si el teléfono no permite leer la cámara.
//
// En ambos casos WebXR ya entrega la proyección de la cámara real de cada teléfono (campo de visión,
// resolución, centro óptico), y solo se estiman posición y rumbo: la vertical la da la gravedad.

import {
  Scene, WebGLRenderer, PerspectiveCamera, Group, Matrix4, Vector3, Quaternion,
  HemisphereLight, DirectionalLight, GridHelper, MathUtils, Box3, SRGBColorSpace, GLTFLoader,
} from '../vendor/three-xr.min.js';
import { registrarMarcador } from './registro.js';
import { crearLectorCamara, crearDetectorQR, esquinasANdc } from './camara-xr.js';

// ---------------------------------------------------------------------------
// Matemática común
// ---------------------------------------------------------------------------

/** Rumbo horizontal (radianes) de una pose de cámara. 0 = mirando hacia -Z. */
export function rumboDe(m) {
  const e = m.elements;
  let fx = -e[8], fy = -e[9], fz = -e[10]; // adelante = -Z local
  if (Math.abs(fy) > 0.9) { fx = e[4]; fz = e[6]; } // casi vertical: borde superior del teléfono
  return Math.atan2(-fx, -fz);
}

export function marcoHorizontal(posicion, rumbo) {
  return new Matrix4().makeRotationY(rumbo).setPosition(posicion);
}

/** Ajuste fino visto desde la referencia: x derecha, y arriba, z alejar, rumbo en grados (antihorario). */
export function matrizAjuste(ajuste = {}) {
  return new Matrix4()
    .makeRotationY(MathUtils.degToRad(ajuste.rumbo || 0))
    .setPosition(ajuste.x || 0, ajuste.y || 0, -(ajuste.z || 0));
}

/** mundo ← modelo, a partir del marco de la referencia medido en el mundo y su marco en el modelo. */
export function matrizModelo(marcoMundo, referencia, ajuste) {
  return marcoMundo.clone()
    .multiply(matrizAjuste(ajuste))
    .multiply(marcoHorizontal(referencia.posicion, referencia.rumbo).invert());
}

export function promediarPoses(poses) {
  const p = new Vector3();
  let s = 0, c = 0;
  const rumbos = [];
  for (const m of poses) {
    p.add(new Vector3().setFromMatrixPosition(m));
    const r = rumboDe(m);
    rumbos.push(r); s += Math.sin(r); c += Math.cos(r);
  }
  p.divideScalar(poses.length);
  const rumbo = Math.atan2(s, c);
  let dispersionPos = 0, dispersionRumbo = 0;
  poses.forEach((m, i) => {
    dispersionPos = Math.max(dispersionPos, new Vector3().setFromMatrixPosition(m).distanceTo(p));
    const d = Math.atan2(Math.sin(rumbos[i] - rumbo), Math.cos(rumbos[i] - rumbo));
    dispersionRumbo = Math.max(dispersionRumbo, Math.abs(d));
  });
  return { marco: marcoHorizontal(p, rumbo), posicion: p, rumbo, dispersionPos, dispersionRumboGrados: MathUtils.radToDeg(dispersionRumbo) };
}

/**
 * Marco horizontal de un marcador a partir de sus esquinas [sup-izq, sup-der, inf-der, inf-izq]:
 * centro del QR y rumbo de quien lo mira de frente (si está acostado, mirando hacia su borde superior).
 */
export function marcoDelMarcador(esquinas) {
  const [TL, TR, BR, BL] = esquinas;
  const centro = new Vector3().add(TL).add(TR).add(BR).add(BL).multiplyScalar(0.25);
  const arriba = new Vector3().addVectors(TL, TR).sub(BL).sub(BR).normalize();
  const derecha = new Vector3().subVectors(TR, TL).normalize();
  const normal = new Vector3().crossVectors(derecha, arriba).normalize(); // hacia quien lo mira
  const adelante = Math.abs(normal.y) > 0.9 ? arriba.clone() : normal.clone().negate();
  return { posicion: centro, rumbo: Math.atan2(-adelante.x, -adelante.z) };
}

// ---------------------------------------------------------------------------
// Modelo
// ---------------------------------------------------------------------------

/**
 * Esquinas del plano "marcador" en coordenadas del modelo, ordenadas según su imagen (UV).
 * Si se da tamanoEstandar (metros), el plano solo aporta posición y orientación: las esquinas se
 * construyen con ese tamaño, que es el del QR impreso.
 */
export function marcadorDesdeModelo(escena, nombre = 'marcador', tamanoEstandar = null) {
  const nodo = escena.getObjectByName(nombre);
  if (!nodo) return null;
  let malla = null;
  nodo.traverse((o) => { if (!malla && o.isMesh) malla = o; });
  if (!malla) return null;
  malla.updateWorldMatrix(true, false);
  const pos = malla.geometry.attributes.position;
  const uv = malla.geometry.attributes.uv;
  const vertices = [];
  for (let i = 0; i < pos.count; i++) {
    vertices.push({
      p: new Vector3().fromBufferAttribute(pos, i).applyMatrix4(malla.matrixWorld),
      uv: uv ? [uv.getX(i), uv.getY(i)] : null,
    });
  }
  let esquinas;
  if (uv) {
    // En glTF la UV (0,0) es la esquina superior izquierda de la imagen.
    esquinas = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => vertices.reduce((mejor, x) => {
      const d = (x.uv[0] - u) ** 2 + (x.uv[1] - v) ** 2;
      return !mejor || d < mejor.d ? { d, p: x.p } : mejor;
    }, null).p);
  } else {
    // Sin UV: plano por defecto de Blender exportado (XZ local, borde superior hacia -Z local).
    malla.geometry.computeBoundingBox();
    const b = malla.geometry.boundingBox;
    esquinas = [[b.min.x, b.min.z], [b.max.x, b.min.z], [b.max.x, b.max.z], [b.min.x, b.max.z]]
      .map(([x, z]) => new Vector3(x, 0, z).applyMatrix4(malla.matrixWorld));
  }
  const lados = [0, 1, 2, 3].map((i) => esquinas[i].distanceTo(esquinas[(i + 1) % 4]));
  const tamanoPlano = lados.reduce((a, b) => a + b) / 4;
  if (tamanoEstandar) {
    const [TL, TR, BR, BL] = esquinas;
    const centro = new Vector3().add(TL).add(TR).add(BR).add(BL).multiplyScalar(0.25);
    const der = new Vector3().subVectors(TR, TL).add(new Vector3().subVectors(BR, BL)).normalize();
    const arr = new Vector3().subVectors(TL, BL).add(new Vector3().subVectors(TR, BR));
    arr.addScaledVector(der, -arr.dot(der)).normalize();
    const h = tamanoEstandar / 2;
    const punto = (a, b) => centro.clone().addScaledVector(der, a * h).addScaledVector(arr, b * h);
    esquinas = [punto(-1, 1), punto(1, 1), punto(1, -1), punto(-1, -1)];
  }
  return {
    nodo, malla, esquinas,
    tamano: tamanoEstandar || tamanoPlano,
    tamanoPlano,
    marco: marcoDelMarcador(esquinas),
  };
}

export async function cargarModeloSitio(enSitio, { tamanoMarcador = null } = {}) {
  const gltf = await new GLTFLoader().loadAsync(enSitio.modelo);
  const escena = gltf.scene;
  escena.updateMatrixWorld(true);

  // Referencia "soporte" (cámara en el GLB o datos en el JSON)
  let soporte = null;
  const conf = enSitio.soporte || {};
  if (Array.isArray(conf.posicion)) {
    soporte = { posicion: new Vector3(...conf.posicion), rumbo: MathUtils.degToRad(conf.rumbo || 0) };
  } else {
    const nodo = escena.getObjectByName(conf.nodo || 'soporte') || gltf.cameras?.[0];
    if (nodo) {
      nodo.updateWorldMatrix(true, false);
      soporte = { posicion: new Vector3().setFromMatrixPosition(nodo.matrixWorld), rumbo: rumboDe(nodo.matrixWorld) };
    }
  }

  // Referencia "marcador" (plano con el QR)
  const marcador = marcadorDesdeModelo(escena, enSitio.marcador?.nodo || 'marcador', enSitio.marcador?.tamano || tamanoMarcador);
  if (marcador) marcador.nodo.visible = false; // solo se ve en modo ajuste

  const materiales = new Set();
  escena.traverse((o) => {
    if (o.isMesh && !(marcador && o === marcador.malla)) [].concat(o.material).forEach((m) => materiales.add(m));
  });

  const caja = new Box3().setFromObject(escena);
  const extra = [soporte?.posicion, marcador?.marco.posicion].filter(Boolean);
  const alcance = Math.max(
    Math.abs(caja.min.x), Math.abs(caja.max.x), Math.abs(caja.min.z), Math.abs(caja.max.z),
    ...extra.flatMap((p) => [Math.abs(p.x), Math.abs(p.z)])
  );
  const lado = Math.ceil(alcance * 2 + 10);
  const cuadricula = new GridHelper(lado, lado, 0xd8a350, 0x8db0d6);
  cuadricula.material.transparent = true;
  cuadricula.material.opacity = 0.45;
  cuadricula.position.y = 0.01;

  const modelo = new Group();
  modelo.add(escena, cuadricula);
  modelo.matrixAutoUpdate = false;

  return {
    modelo, soporte, marcador, cuadricula,
    ponerOpacidad(valor) {
      for (const m of materiales) {
        m.transparent = valor < 0.99;
        m.opacity = valor;
        m.depthWrite = valor >= 0.99;
        m.needsUpdate = true;
      }
    },
  };
}

export function prepararEscena() {
  const escena = new Scene();
  escena.add(new HemisphereLight(0xffffff, 0x8a96a8, 2.4));
  const sol = new DirectionalLight(0xfff4e6, 2.2);
  sol.position.set(-0.6, 1, 0.8);
  escena.add(sol);
  return escena;
}

// ---------------------------------------------------------------------------
// Interfaz
// ---------------------------------------------------------------------------

export async function soportaEnSitio() {
  try {
    return Boolean(navigator.xr && await navigator.xr.isSessionSupported('immersive-ar'));
  } catch {
    return false;
  }
}

const TEXTOS = {
  cargando: 'Cargando el modelo a escala real…',
  // marcador
  buscando: 'Apunta al código QR del cartel, a unos 50 cm o 1 m de distancia.',
  leyendo: 'Leyendo el código. Muévete despacio hacia los lados sin dejar de verlo.',
  acercate: 'Acércate un poco más al código.',
  otraParada: (otra, esta) => `Ese código es de «${otra}». Busca el de «${esta}».`,
  desconocido: (esta) => `Ese código no es de este recorrido. Busca el código de «${esta}».`,
  noCoincide: (cm) => `El código no coincide con el modelo. Revisa que esté impreso al 100 %: el cuadro del QR debe medir ${cm} cm de lado.`,
  sinCamara: 'Este teléfono no permite leer la cámara durante la realidad aumentada.',
  alineado: 'Listo. Ya puedes alejarte del código y caminar alrededor.',
  perdidoMarcador: 'Se perdió la referencia. Si el edificio se ve fuera de lugar, vuelve al código y toca Volver a alinear.',
  // soporte
  rastreando: 'Mueve el teléfono despacio de un lado a otro para que reconozca el lugar.',
  listo: 'Coloca el teléfono en el soporte y toca Sincronizar. Después no lo toques hasta que termine.',
  cuenta: (n) => `No muevas el teléfono… ${n}`,
  midiendo: 'Midiendo…',
  movido: 'El teléfono se movió durante la medición. Déjalo quieto en el soporte y vuelve a sincronizar.',
  sincronizado: 'Listo. Toma el teléfono y camina alrededor.',
  perdido: 'Se perdió la referencia. Si el edificio se ve fuera de lugar, vuelve al soporte y sincroniza de nuevo.',
};

export function crearInterfaz(parada, conAjuste) {
  const ui = document.createElement('div');
  ui.className = 'sitio';
  ui.hidden = true;
  ui.innerHTML = `
    <div class="sitio__puntos" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
    <div class="sitio__barra">
      <p class="sitio__titulo"></p>
      <button type="button" class="sitio__salir">Salir</button>
    </div>
    <div class="sitio__panel">
      <p class="sitio__estado" role="status" aria-live="polite"></p>
      <div class="sitio__progreso" hidden><span></span></div>
      <p class="sitio__indicacion"></p>
      <button type="button" class="boton boton--bronce sitio__accion" hidden disabled></button>
      <div class="sitio__controles" hidden>
        <label class="sitio__deslizador">Hoy
          <input type="range" min="0.15" max="1" step="0.05" value="1" aria-label="Opacidad del edificio histórico">
          Antes</label>
        <label class="sitio__casilla"><input type="checkbox" class="sitio__cuadricula" checked> Cuadrícula en el suelo</label>
      </div>
      <details class="sitio__ajuste" hidden>
        <summary class="sitio__ajuste-titulo">Ajuste fino</summary>
        <p class="sitio__ajuste-info"></p>
        <div class="sitio__ajuste-botones">
          <button type="button" data-eje="x" data-signo="-1" aria-label="Mover a la izquierda">◀</button>
          <button type="button" data-eje="x" data-signo="1" aria-label="Mover a la derecha">▶</button>
          <button type="button" data-eje="z" data-signo="-1">Acercar</button>
          <button type="button" data-eje="z" data-signo="1">Alejar</button>
          <button type="button" data-eje="y" data-signo="1">Subir</button>
          <button type="button" data-eje="y" data-signo="-1">Bajar</button>
          <button type="button" data-eje="rumbo" data-signo="1" aria-label="Girar a la izquierda">⟲</button>
          <button type="button" data-eje="rumbo" data-signo="-1" aria-label="Girar a la derecha">⟳</button>
        </div>
        <div class="sitio__ajuste-paso">
          Paso:
          <button type="button" data-paso="0.01" data-paso-g="0.1">1 cm</button>
          <button type="button" data-paso="0.05" data-paso-g="0.5" aria-pressed="true">5 cm</button>
          <button type="button" data-paso="0.25" data-paso-g="2">25 cm</button>
        </div>
        <code class="sitio__ajuste-valores"></code>
        <button type="button" class="sitio__copiar">Copiar valores</button>
      </details>
    </div>`;
  ui.querySelector('.sitio__titulo').textContent = parada.titulo;
  ui.querySelector('.sitio__indicacion').textContent = parada.enSitio.indicacion || '';
  ui.addEventListener('beforexrselect', (e) => e.preventDefault());
  if (conAjuste) ui.querySelector('.sitio__ajuste').hidden = false;
  document.body.append(ui);
  return ui;
}

/** Dibuja (o esconde) los 4 puntos sobre las esquinas detectadas. ndc: [[x,y]×4] o null */
export function mostrarEsquinas(ui, ndc) {
  const puntos = ui.querySelectorAll('.sitio__puntos i');
  puntos.forEach((p, i) => {
    if (!ndc) { p.style.opacity = '0'; return; }
    p.style.opacity = '1';
    p.style.left = `${((ndc[i][0] + 1) / 2) * 100}%`;
    p.style.top = `${((1 - ndc[i][1]) / 2) * 100}%`;
  });
}

// ---------------------------------------------------------------------------
// Sesión WebXR
// ---------------------------------------------------------------------------

/**
 * Debe llamarse directamente desde un toque del usuario (requestSession lo exige).
 * opciones: { parada, conAjuste, alSalir, tamanoMarcador (m), tokens (Map token → título de parada) }
 */
export async function iniciarEnSitio({ parada, conAjuste = false, alSalir = () => {}, tamanoMarcador = null, tokens = new Map() }) {
  const enSitio = parada.enSitio;
  const quiereMarcador = enSitio.metodo !== 'soporte';
  const ui = crearInterfaz(parada, conAjuste);
  let sesion;
  try {
    sesion = await navigator.xr.requestSession('immersive-ar', {
      optionalFeatures: ['dom-overlay', 'anchors', ...(quiereMarcador ? ['camera-access'] : [])],
      domOverlay: { root: ui },
    });
  } catch (e) {
    ui.remove();
    throw e;
  }
  ui.hidden = false;

  const $ = (sel) => ui.querySelector(sel);
  const estado = $('.sitio__estado');
  const boton = $('.sitio__accion');
  const progreso = $('.sitio__progreso');
  const decir = (t) => { estado.textContent = t; };
  const ponerProgreso = (v) => { progreso.hidden = v == null; if (v != null) progreso.firstElementChild.style.width = `${Math.round(v * 100)}%`; };

  const renderer = new WebGLRenderer({ antialias: true, alpha: true });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local');
  await renderer.xr.setSession(sesion);
  const gl = renderer.getContext();

  const escena = prepararEscena();
  const camara = new PerspectiveCamera();
  decir(TEXTOS.cargando);

  let sitio;
  try {
    sitio = await cargarModeloSitio(enSitio, { tamanoMarcador });
  } catch (e) {
    console.error(e);
    decir(`No se pudo cargar el modelo a escala real (${enSitio.modelo}).`);
    $('.sitio__salir').addEventListener('click', () => sesion.end());
    sesion.addEventListener('end', () => { ui.remove(); alSalir(); });
    return;
  }
  sitio.modelo.visible = false;
  escena.add(sitio.modelo);

  if (conAjuste && sitio.marcador) {
    // En modo ajuste se ve el QR virtual, para comprobar que cae sobre el real.
    sitio.marcador.nodo.visible = true;
    [].concat(sitio.marcador.malla.material).forEach((m) => { m.transparent = true; m.opacity = 0.6; });
  }

  let metodo = quiereMarcador && sitio.marcador ? 'marcador' : sitio.soporte ? 'soporte' : null;
  if (!metodo) {
    decir('El modelo no tiene un plano "marcador" ni una cámara "soporte": no hay cómo alinearlo.');
  }

  const ajuste = { x: 0, y: 0, z: 0, rumbo: 0, ...(enSitio.ajuste || {}) };
  let referencia = null;      // { posicion, rumbo } en el modelo
  let marcoMundo = null;      // Matrix4: marco horizontal de la referencia en el mundo de WebXR
  let ancla = null, pedirAncla = false;
  let fase = metodo === 'marcador' ? 'buscando' : 'rastreando';
  decir(metodo === 'marcador' ? TEXTOS.buscando : TEXTOS.rastreando);
  if (metodo === 'marcador') ponerProgreso(0);

  const colocar = (nuevoMarco, nuevaReferencia, info) => {
    marcoMundo = nuevoMarco;
    referencia = nuevaReferencia;
    ancla?.delete?.(); ancla = null; pedirAncla = true;
    sitio.modelo.visible = true;
    $('.sitio__controles').hidden = false;
    if (info) $('.sitio__ajuste-info').textContent = info;
  };

  // ---------- Método marcador ----------
  const lector = crearLectorCamara(gl);
  let detector = null;
  let observaciones = [];
  let voltear = true, orientacionFija = false, fallos = 0;
  let ultimaLectura = 0, sinCamara = 0, avisoOtra = 0;
  const posicionesCamara = [];

  const reiniciarLectura = () => {
    observaciones = []; posicionesCamara.length = 0;
    fase = 'buscando'; decir(TEXTOS.buscando); ponerProgreso(0);
    boton.hidden = true;
  };

  const procesarDeteccion = (res, datos) => {
    if (fase !== 'buscando' && fase !== 'leyendo') return;
    if (!res) {
      mostrarEsquinas(ui, null);
      fallos++;
      if (!orientacionFija && fallos % 5 === 0) voltear = !voltear; // por si la imagen llega invertida
      return;
    }
    const ndc = esquinasANdc(res.esquinas, datos.ancho, datos.alto, datos.voltear);
    // Un QR impreso siempre se ve con sus esquinas en sentido horario. Si sale al revés, la imagen
    // llegó espejada (jsQR la lee igual, pero con las esquinas cambiadas): se corrige y se descarta.
    const [a, b, c] = ndc;
    if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) >= 0) {
      if (!orientacionFija) voltear = !datos.voltear;
      return;
    }
    orientacionFija = true; fallos = 0;
    // El QR del marcador solo dice el token de la parada (sin token, se acepta el QR con la dirección).
    const leido = res.texto.trim().toUpperCase();
    const esEste = parada.token
      ? leido === parada.token.trim().toUpperCase()
      : res.texto.includes(`id=${encodeURIComponent(parada.id)}`) || res.texto.includes(`id=${parada.id}`);
    if (!esEste) {
      if (performance.now() - avisoOtra > 3000) {
        const otra = tokens.get(leido);
        decir(otra ? TEXTOS.otraParada(otra, parada.titulo) : TEXTOS.desconocido(parada.titulo));
        avisoOtra = performance.now();
      }
      mostrarEsquinas(ui, null);
      return;
    }
    mostrarEsquinas(ui, ndc);
    const ladoPx = Math.hypot(res.esquinas[1][0] - res.esquinas[0][0], res.esquinas[1][1] - res.esquinas[0][1]);
    if (ladoPx < 110) { decir(TEXTOS.acercate); return; }

    observaciones.push({ vista: datos.vista, proyeccion: datos.proyeccion, esquinas: ndc, ancho: datos.ancho, alto: datos.alto });
    posicionesCamara.push(new Vector3(datos.vista[12], datos.vista[13], datos.vista[14]));
    fase = 'leyendo'; decir(TEXTOS.leyendo);

    // Se necesita algo de movimiento: varios puntos de vista fijan mucho mejor el giro.
    const caja = new Box3().setFromPoints(posicionesCamara);
    const recorrido = caja.getSize(new Vector3()).length();
    const avance = Math.min(1, Math.min(observaciones.length / 15, 1) * 0.6 + Math.min(recorrido / 0.25, 1) * 0.4);
    ponerProgreso(avance);
    if (!(avance >= 1 || observaciones.length >= 40)) return;

    const r = registrarMarcador(observaciones.slice(-40), sitio.marcador.esquinas);
    if (!r || r.errorPx > 4) {
      decir(TEXTOS.noCoincide((sitio.marcador.tamano * 100).toFixed(1)));
      observaciones = []; posicionesCamara.length = 0; ponerProgreso(0); fase = 'buscando';
      return;
    }
    const mk = sitio.marcador.marco;
    const marco = r.matriz.clone().multiply(marcoHorizontal(mk.posicion, mk.rumbo));
    const avisoPlano = Math.abs(sitio.marcador.tamanoPlano - sitio.marcador.tamano) > 0.005
      ? ` El plano del modelo mide ${(sitio.marcador.tamanoPlano * 100).toFixed(1)} cm; se usó el estándar de ${(sitio.marcador.tamano * 100).toFixed(1)} cm.`
      : '';
    colocar(marco, mk, `Lectura: ${r.usadas} cuadros, error ${r.errorPx.toFixed(1)} px${r.descartadas ? `, ${r.descartadas} descartados` : ''}.${avisoPlano}`);
    fase = 'alineado';
    decir(TEXTOS.alineado);
    ponerProgreso(null);
    mostrarEsquinas(ui, null);
    boton.hidden = false; boton.disabled = false; boton.textContent = 'Volver a alinear';
  };

  // ---------- Método soporte ----------
  let framesBuenos = 0, recorrido = 0, ultimaPos = null, cuentaHasta = 0, medicion = [];

  const pasarASoporte = (motivo) => {
    metodo = 'soporte'; fase = 'rastreando';
    ponerProgreso(null); mostrarEsquinas(ui, null);
    decir(`${motivo} ${TEXTOS.rastreando}`);
  };

  boton.addEventListener('click', () => {
    if (boton.disabled) return;
    if (metodo === 'marcador') { reiniciarLectura(); return; }
    fase = 'cuenta';
    cuentaHasta = performance.now() + 3000;
    medicion = [];
    boton.disabled = true;
  });
  sesion.addEventListener('select', () => { if (!sesion.domOverlayState && metodo === 'soporte') boton.click(); });

  // ---------- Controles comunes ----------
  $('.sitio__salir').addEventListener('click', () => sesion.end());
  $('.sitio__controles input[type=range]').addEventListener('input', (e) => sitio.ponerOpacidad(Number(e.target.value)));
  $('.sitio__cuadricula').addEventListener('change', (e) => { sitio.cuadricula.visible = e.target.checked; });

  let paso = 0.05, pasoGrados = 0.5;
  const mostrarAjuste = () => {
    $('.sitio__ajuste-valores').textContent = JSON.stringify({
      x: +ajuste.x.toFixed(3), y: +ajuste.y.toFixed(3), z: +ajuste.z.toFixed(3), rumbo: +ajuste.rumbo.toFixed(2),
    });
  };
  mostrarAjuste();
  ui.querySelectorAll('[data-eje]').forEach((b) => b.addEventListener('click', () => {
    const eje = b.dataset.eje;
    ajuste[eje] += Number(b.dataset.signo) * (eje === 'rumbo' ? pasoGrados : paso);
    mostrarAjuste();
  }));
  ui.querySelectorAll('[data-paso]').forEach((b) => b.addEventListener('click', () => {
    paso = Number(b.dataset.paso); pasoGrados = Number(b.dataset.pasoG);
    ui.querySelectorAll('[data-paso]').forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
  }));
  $('.sitio__copiar').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(`"ajuste": ${$('.sitio__ajuste-valores').textContent}`); $('.sitio__copiar').textContent = 'Copiado'; } catch { /* sin permiso */ }
  });

  sesion.addEventListener('end', () => {
    renderer.setAnimationLoop(null);
    ancla?.delete?.();
    detector?.cerrar();
    renderer.dispose();
    ui.remove();
    alSalir();
  });

  // ---------- Bucle de cada cuadro ----------
  renderer.setAnimationLoop((t, frame) => {
    if (!frame) return;
    const ref = renderer.xr.getReferenceSpace();
    const pose = frame.getViewerPose(ref);
    const rastreando = pose && !pose.emulatedPosition;

    if (metodo === 'marcador' && (fase === 'buscando' || fase === 'leyendo') && pose) {
      const vista = pose.views[0];
      if (!vista.camera) {
        if (++sinCamara > 60) {
          if (sitio.soporte) pasarASoporte(TEXTOS.sinCamara);
          else decir(TEXTOS.sinCamara);
        }
      } else if (rastreando && t - ultimaLectura > 120 && !(detector && detector.ocupado)) {
        ultimaLectura = t;
        detector ??= crearDetectorQR();
        const binding = renderer.xr.getBinding?.() || new XRWebGLBinding(sesion, gl);
        const textura = binding.getCameraImage(vista.camera);
        if (textura) {
          const img = lector.leer(textura, vista.camera.width, vista.camera.height);
          renderer.resetState();
          const datos = {
            voltear,
            vista: Float32Array.from(vista.transform.matrix),
            proyeccion: Float32Array.from(vista.projectionMatrix),
            ancho: img.ancho, alto: img.alto,
          };
          detector.buscar(img.pixeles, img.ancho, img.alto, voltear).then((res) => procesarDeteccion(res, datos));
        }
      }
    }

    if (metodo === 'soporte') {
      if (rastreando) {
        const m = new Matrix4().fromArray(pose.transform.matrix);
        const p = new Vector3().setFromMatrixPosition(m);
        if (ultimaPos) recorrido += Math.min(p.distanceTo(ultimaPos), 0.2);
        ultimaPos = p;
        framesBuenos++;
        if (fase === 'rastreando' && framesBuenos > 45 && recorrido > 0.3) {
          fase = 'listo'; decir(TEXTOS.listo);
          boton.hidden = false; boton.disabled = false; boton.textContent = 'Sincronizar';
        } else if (fase === 'cuenta') {
          const faltan = Math.ceil((cuentaHasta - t) / 1000);
          if (faltan > 0) decir(TEXTOS.cuenta(faltan));
          else { fase = 'midiendo'; decir(TEXTOS.midiendo); medicion = []; cuentaHasta = t + 1000; }
        } else if (fase === 'midiendo') {
          medicion.push(m);
          if (t >= cuentaHasta && medicion.length >= 10) {
            const r = promediarPoses(medicion);
            if (r.dispersionPos > 0.02 || r.dispersionRumboGrados > 1) {
              decir(TEXTOS.movido);
              fase = sitio.modelo.visible ? 'alineado' : 'listo';
            } else {
              colocar(r.marco, sitio.soporte, `Medición: ${(r.dispersionPos * 1000).toFixed(0)} mm, ${r.dispersionRumboGrados.toFixed(2)}°.`);
              fase = 'alineado'; decir(TEXTOS.sincronizado);
            }
            boton.disabled = false;
            boton.textContent = sitio.modelo.visible ? 'Volver a sincronizar' : 'Sincronizar';
          }
        }
      } else {
        framesBuenos = 0;
        if (fase === 'cuenta' || fase === 'midiendo') { fase = 'listo'; decir(TEXTOS.movido); boton.disabled = false; }
      }
    }

    // Pérdida y recuperación del seguimiento después de alinear
    if (fase === 'alineado' && !rastreando) { fase = 'perdido'; decir(metodo === 'marcador' ? TEXTOS.perdidoMarcador : TEXTOS.perdido); }
    else if (fase === 'perdido' && rastreando) { fase = 'alineado'; decir(metodo === 'marcador' ? TEXTOS.alineado : TEXTOS.sincronizado); }

    // Ancla de ARCore en la referencia: se corrige sola si ARCore mejora su mapa del lugar.
    if (pedirAncla && frame.createAnchor && marcoMundo) {
      pedirAncla = false;
      const pos = new Vector3().setFromMatrixPosition(marcoMundo);
      const q = new Quaternion().setFromRotationMatrix(marcoMundo);
      frame.createAnchor(new XRRigidTransform({ x: pos.x, y: pos.y, z: pos.z }, { x: q.x, y: q.y, z: q.z, w: q.w }), ref)
        .then((a) => { ancla = a; })
        .catch(() => { /* sin anclas: se usa la pose medida */ });
    }

    if (sitio.modelo.visible && marcoMundo) {
      let marco = marcoMundo;
      if (ancla) {
        const pa = frame.getPose(ancla.anchorSpace, ref);
        if (pa) {
          const ma = new Matrix4().fromArray(pa.transform.matrix);
          marco = marcoHorizontal(new Vector3().setFromMatrixPosition(ma), rumboDe(ma));
        }
      }
      sitio.modelo.matrix.copy(matrizModelo(marco, referencia, ajuste));
      sitio.modelo.matrixWorldNeedsUpdate = true;
    }

    renderer.render(escena, camara);
  });
}

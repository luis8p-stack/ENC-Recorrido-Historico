import { cargarTour, esActiva, el, mostrarErrorCarga } from './datos.js';

const entrada = document.getElementById('base');
const aviso = document.getElementById('aviso');
const contenedor = document.getElementById('carteles');
const CLAVE_BASE = 'tour-ar:base-qr';

function baseInicial() {
  try {
    const guardada = localStorage.getItem(CLAVE_BASE);
    if (guardada) return guardada;
  } catch { /* sin almacenamiento */ }
  return new URL('./', location.href).href;
}

function normalizarBase(valor) {
  let v = valor.trim();
  if (!v) return '';
  if (!/^https?:\/\//i.test(v)) v = `https://${v}`;
  if (!v.endsWith('/')) v += '/';
  return v;
}

function esDireccionLocal(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'file:' ||
      /^(localhost|127\.|0\.0\.0\.0|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(u.hostname) ||
      u.hostname.endsWith('.local');
  } catch {
    return true;
  }
}

// Dibuja el QR como un único <path> SVG nítido a cualquier tamaño.
function qrSvg(texto) {
  const qr = window.qrcode(0, 'Q'); // corrección alta: aguanta desgaste y suciedad
  qr.addData(texto);
  qr.make();
  const n = qr.getModuleCount();
  const margen = 2;
  let d = '';
  for (let f = 0; f < n; f++) {
    for (let c = 0; c < n; c++) {
      if (qr.isDark(f, c)) d += `M${c + margen} ${f + margen}h1v1h-1z`;
    }
  }
  const lado = n + margen * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${lado} ${lado}" shape-rendering="crispEdges" role="img" aria-label="Código QR"><rect width="${lado}" height="${lado}" fill="#fff"/><path d="${d}" fill="#0f2647"/></svg>`;
}

// Marcador de alineación: un QR que solo dice el token de la parada. El cuadro negro del código
// (sin el margen blanco) mide exactamente el tamaño estándar del recorrido (15 cm por defecto).
const ALFANUMERICO = /^[0-9A-Z $%*+\-./:]+$/;

function qrMarcador(token) {
  // Corrección Q: aguanta desgaste y, sobre todo, el QR sale con patrón de alineación, que hace
  // que sus esquinas se ubiquen con más precisión (probado: 0.65 px contra 1.2 px sin él).
  const qr = window.qrcode(0, 'Q');
  // Modo alfanumérico: con letras mayúsculas y números el código sale más chico (módulos más grandes).
  qr.addData(token, ALFANUMERICO.test(token) ? 'Alphanumeric' : 'Byte');
  qr.make();
  return qr;
}

function svgMarcador(qr, tamanoMm) {
  const n = qr.getModuleCount();
  let d = '';
  for (let f = 0; f < n; f++) for (let c = 0; c < n; c++) if (qr.isDark(f, c)) d += `M${c} ${f}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${tamanoMm}mm" height="${tamanoMm}mm" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" role="img" aria-label="Código QR del marcador"><rect width="${n}" height="${n}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

function pngMarcador(qr, lado = 1024) {
  const n = qr.getModuleCount();
  const k = Math.floor(lado / n);
  const lienzo = document.createElement('canvas');
  lienzo.width = lienzo.height = n * k;
  const ctx = lienzo.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, n * k, n * k);
  ctx.fillStyle = '#000';
  for (let f = 0; f < n; f++) for (let c = 0; c < n; c++) if (qr.isDark(f, c)) ctx.fillRect(c * k, f * k, k, k);
  return new Promise((ok) => lienzo.toBlob(ok, 'image/png'));
}

export function tokenNuevo(largo = 17) {
  const alfabeto = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const azar = crypto.getRandomValues(new Uint32Array(largo));
  return Array.from(azar, (v) => alfabeto[v % alfabeto.length]).join('');
}

function revisarTokens(paradas) {
  const problemas = [];
  const vistos = new Map();
  for (const p of paradas) {
    if (!p.token) continue;
    const t = p.token.trim();
    if (!ALFANUMERICO.test(t)) problemas.push(`El token de «${p.titulo}» tiene minúsculas o símbolos: funciona, pero el QR sale más denso. Usa solo mayúsculas y números.`);
    if (t.length < 8) problemas.push(`El token de «${p.titulo}» es muy corto (${t.length}); usa al menos 8 caracteres para no confundirlo con otro.`);
    const clave = t.toUpperCase();
    if (vistos.has(clave)) problemas.push(`«${p.titulo}» y «${vistos.get(clave)}» tienen el mismo token. Cada sitio necesita uno distinto.`);
    vistos.set(clave, p.titulo);
  }
  return problemas;
}

function dibujarMarcadores(activas) {
  const seccion = document.getElementById('marcadores');
  const conToken = activas.filter((p) => p.token);
  if (!conToken.length) { seccion.replaceChildren(); return; }
  const tamanoTour = datos.tour.marcador?.tamano || 0.15;
  const problemas = revisarTokens(datos.paradas);

  const hojas = conToken.map((p) => {
    const tam = p.enSitio?.marcador?.tamano || tamanoTour;
    const mm = +(tam * 1000).toFixed(1);
    const token = p.token.trim();
    const qr = qrMarcador(token);
    const n = qr.getModuleCount();
    const svg = svgMarcador(qr, mm);
    // Margen blanco de hasta 4 módulos sin pasar del ancho útil de un A4: si algo se sale de la hoja,
    // el navegador achica toda la página y el QR ya no mediría lo que debe.
    const margen = Math.max(0, Math.min(4 * mm / n, (192 - mm) / 2));
    const caja = el('div', { class: 'marcador-hoja__qr', style: `padding:${margen.toFixed(1)}mm` });
    caja.innerHTML = svg; // SVG generado aquí
    const numero = activas.indexOf(p) + 1;
    return el('article', { class: 'marcador-hoja' },
      el('p', { class: 'marcador-hoja__titulo', text: `Marcador de la parada ${numero}: ${p.titulo}` }),
      caja,
      el('p', { class: 'marcador-hoja__token', text: token }),
      el('p', { class: 'marcador-hoja__texto', text: 'Para ver el lugar a escala real, abre la parada, toca Recorrer a escala real y apunta a este código.' }),
      el('div', { class: 'marcador-hoja__regla' }, el('span', { text: 'Esta línea mide 10 cm' })),
      el('p', { class: 'marcador-hoja__control', text: `Antes de colocarlo, mide: el cuadro negro del código debe medir ${(mm / 10).toFixed(1)} × ${(mm / 10).toFixed(1)} cm (el margen blanco va aparte). Imprime al 100 % (tamaño real), sin "ajustar a la página".` }),
      mm > 185 ? el('p', { class: 'mensaje no-imprimir', text: 'Este marcador no cabe en una hoja A4: imprímelo en A3 o descarga el SVG para una imprenta (ya tiene el tamaño real).' }) : null,
      el('div', { class: 'marcador-hoja__acciones no-imprimir' },
        el('button', { class: 'boton', type: 'button', onclick: () => descargar(`marcador-${p.id}.svg`, svg) }, 'Descargar SVG a tamaño real'),
        el('button', { class: 'boton', type: 'button', onclick: async () => descargar(`marcador-${p.id}.png`, await pngMarcador(qr)) }, 'Descargar PNG para Blender'))
    );
  });

  seccion.replaceChildren(
    el('h2', { class: 'no-imprimir', text: 'Marcadores para escala real' }),
    el('p', { class: 'no-imprimir panel-nota', text: `Cada sitio tiene su token; el QR del marcador solo contiene ese texto, así que no abre ninguna página: sirve para alinear el modelo desde la app. El cuadro del código mide ${(tamanoTour * 100).toFixed(0)} × ${(tamanoTour * 100).toFixed(0)} cm y va en el lugar exacto del plano "marcador" de su modelo 3D. Se imprime uno por hoja.` }),
    ...problemas.map((t) => el('p', { class: 'mensaje no-imprimir', text: t })),
    ...hojas
  );
}

function descargar(nombre, contenido) {
  const blob = contenido instanceof Blob ? contenido : new Blob([contenido], { type: 'image/svg+xml' });
  const a = el('a', { href: URL.createObjectURL(blob), download: nombre });
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
}

let datos;

function dibujar() {
  const base = normalizarBase(entrada.value);
  try { localStorage.setItem(CLAVE_BASE, base); } catch { /* sin almacenamiento */ }

  if (!base) {
    aviso.textContent = 'Escribe la dirección donde publicaste el sitio, por ejemplo https://mi-recorrido.netlify.app/';
    aviso.hidden = false;
    contenedor.replaceChildren();
    return;
  }
  if (esDireccionLocal(base)) {
    aviso.textContent = 'Esta dirección solo funciona en tu computadora o tu red. Publica el sitio y escribe aquí su dirección pública antes de imprimir.';
    aviso.hidden = false;
  } else if (base.startsWith('http://')) {
    aviso.textContent = 'La realidad aumentada necesita https. Cambia la dirección a https:// antes de imprimir.';
    aviso.hidden = false;
  } else {
    aviso.hidden = true;
  }

  const activas = datos.paradas.filter(esActiva);
  const hostCorto = new URL(base).host + new URL(base).pathname.replace(/\/$/, '');

  contenedor.replaceChildren(...activas.map((p, i) => {
    const url = `${base}parada.html?id=${encodeURIComponent(p.id)}`;
    const svg = qrSvg(url);
    const cajaQr = el('div', { class: 'cartel__qr' });
    cajaQr.innerHTML = svg; // SVG generado aquí, sin contenido del usuario

    return el('div', { class: 'cartel-bloque' },
      el('article', { class: 'cartel plano', 'aria-label': `Cartel de ${p.titulo}` },
        el('p', { class: 'cartel__num', text: `${datos.tour.nombre}, parada ${i + 1}` }),
        p.anio ? el('p', { class: 'cartel__anio', text: p.anio }) : null,
        el('p', { class: 'cartel__titulo', text: p.titulo }),
        cajaQr,
        el('p', { class: 'cartel__instruccion', text: `Escanea con la cámara para ver cómo era${p.anio ? ` en ${p.anio}` : ''}` }),
        el('p', { class: 'cartel__pie', text: hostCorto })
      ),
      el('p', { class: 'cartel-bloque__url no-imprimir', text: url }),
      el('button', {
        class: 'boton no-imprimir', type: 'button',
        onclick: () => descargar(`qr-${p.id}.svg`, svg),
      }, 'Descargar QR (SVG)')
    );
  }));
  dibujarMarcadores(activas);
}

async function iniciar() {
  try {
    datos = await cargarTour();
  } catch (e) {
    mostrarErrorCarga(contenedor, e);
    return;
  }
  entrada.value = baseInicial();
  entrada.addEventListener('change', dibujar);
  entrada.addEventListener('input', () => { clearTimeout(entrada._t); entrada._t = setTimeout(dibujar, 400); });
  document.getElementById('imprimir').addEventListener('click', () => window.print());
  const salida = document.getElementById('token-nuevo');
  document.getElementById('generar-token').addEventListener('click', () => { salida.value = tokenNuevo(); salida.select(); });
  dibujar();
}

iniciar();

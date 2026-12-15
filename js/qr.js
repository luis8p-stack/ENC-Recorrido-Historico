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

function descargar(nombre, contenido) {
  const blob = new Blob([contenido], { type: 'image/svg+xml' });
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
  dibujar();
}

iniciar();

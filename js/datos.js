// Carga del contenido del tour y memoria de paradas visitadas.

const CLAVE_VISITADAS = 'tour-ar:visitadas';

export async function cargarTour() {
  const resp = await fetch('data/paradas.json', { cache: 'no-cache' });
  if (!resp.ok) throw new Error(`data/paradas.json respondió ${resp.status}`);
  const datos = await resp.json();
  datos.paradas = (datos.paradas || []).map((p, i) => ({ ...p, numero: i + 1 }));
  return datos;
}

export function esActiva(parada) {
  return parada.estado !== 'proximamente' && Boolean(parada.modelo);
}

export function leerVisitadas() {
  try {
    return new Set(JSON.parse(localStorage.getItem(CLAVE_VISITADAS) || '[]'));
  } catch {
    return new Set();
  }
}

export function marcarVisitada(id) {
  try {
    const s = leerVisitadas();
    s.add(id);
    localStorage.setItem(CLAVE_VISITADAS, JSON.stringify([...s]));
  } catch { /* modo privado o almacenamiento bloqueado: no pasa nada */ }
}

export function urlParada(id) {
  return `parada.html?id=${encodeURIComponent(id)}`;
}

export function urlComoLlegar(ubicacion) {
  if (!ubicacion || ubicacion.lat == null || ubicacion.lng == null) return null;
  return `https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=${ubicacion.lat},${ubicacion.lng}`;
}

// Crea elementos sin usar innerHTML (el contenido viene de un archivo editable).
export function el(tag, attrs = {}, ...hijos) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const h of hijos.flat()) {
    if (h == null || h === false) continue;
    n.append(h instanceof Node ? h : document.createTextNode(String(h)));
  }
  return n;
}

export function mostrarErrorCarga(contenedor, error) {
  console.error(error);
  const enArchivo = location.protocol === 'file:';
  contenedor.replaceChildren(
    el('div', { class: 'lectura' },
      el('p', { class: 'mensaje' },
        enArchivo
          ? 'Esta página necesita un servidor web para cargar el contenido. Abre una terminal en la carpeta del proyecto y ejecuta: npx serve (o python3 -m http.server) y entra a la dirección que te muestre.'
          : 'No se pudo cargar data/paradas.json. Revisa que el archivo exista y que sea JSON válido (sin comas al final de una lista).'
      )
    )
  );
}

import { cargarTour, leerVisitadas, esActiva, urlParada, el, mostrarErrorCarga } from './datos.js';

async function iniciar() {
  let datos;
  try {
    datos = await cargarTour();
  } catch (e) {
    mostrarErrorCarga(document.getElementById('ruta').parentElement, e);
    return;
  }
  const { tour, paradas } = datos;
  const visitadas = leerVisitadas();

  document.title = tour.nombre || document.title;
  document.getElementById('titulo').textContent = tour.nombre || '';
  document.getElementById('ciudad').textContent = tour.ciudad || '';
  document.getElementById('descripcion').textContent = tour.descripcion || '';

  const activas = paradas.filter(esActiva);
  const vistas = activas.filter((p) => visitadas.has(p.id)).length;
  const progreso = document.getElementById('progreso');
  progreso.replaceChildren(
    el('strong', { text: `${vistas}/${activas.length}` }),
    vistas === 0 ? 'lugares descubiertos. Empieza por el primero.'
      : vistas === activas.length ? 'lugares descubiertos. Completaste el recorrido.'
      : 'lugares descubiertos'
  );
  progreso.hidden = false;

  const ruta = document.getElementById('ruta');
  ruta.replaceChildren(...paradas.map((p) => {
    const activa = esActiva(p);
    const vista = visitadas.has(p.id);
    const bloqueada = activa && tour.bloquearParadas && !vista;

    let estado;
    if (!activa) estado = 'Próximamente';
    else if (vista) estado = 'Ya la descubriste';
    else if (bloqueada) estado = 'Escanea el código en el lugar para abrirla';
    else estado = p.ubicacion?.referencia || 'Escanea el código en el lugar';

    const contenido = [
      p.anio ? el('span', { class: 'ruta__anio', text: p.anio }) : null,
      el('span', { class: 'ruta__titulo', text: p.titulo }),
      p.resumen ? el('span', { class: 'ruta__resumen', text: p.resumen }) : null,
      el('span', { class: 'ruta__estado', text: estado }),
    ];

    const clase = ['ruta__parada', vista && 'ruta__parada--vista', !activa && 'ruta__parada--pronto']
      .filter(Boolean).join(' ');

    return el('li', { class: clase },
      el('span', { class: 'ruta__marca', 'aria-hidden': 'true' }),
      activa && !bloqueada
        ? el('a', { class: 'ruta__enlace', href: urlParada(p.id) }, contenido)
        : el('div', {}, contenido)
    );
  }));
}

iniciar();

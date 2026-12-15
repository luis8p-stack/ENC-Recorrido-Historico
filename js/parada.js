import {
  cargarTour, esActiva, marcarVisitada, leerVisitadas, urlParada, urlComoLlegar, el, mostrarErrorCarga,
} from './datos.js';

const app = document.getElementById('app');
const id = new URLSearchParams(location.search).get('id');

const ICONO_AR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l8.5 4.9v9.8L12 21.6l-8.5-4.9V6.9L12 2zm0 2.3L5.8 7.9 12 11.4l6.2-3.5L12 4.3zM5.5 9.6v6l5.5 3.2v-6L5.5 9.6zm13 0L13 12.8v6l5.5-3.2v-6z" fill="currentColor"/></svg>';

function esNavegadorDentroDeApp() {
  return /Instagram|FBAN|FBAV|FB_IAB|WhatsApp|Line\/|TikTok|musical_ly|Snapchat|Twitter/i.test(navigator.userAgent);
}
function esIOS() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}
function esTactil() {
  return matchMedia('(pointer: coarse)').matches;
}

function pantallaSinParada(mensaje) {
  document.getElementById('cuenta').textContent = '';
  app.replaceChildren(
    el('div', { class: 'lectura' },
      el('h2', { text: 'Parada no disponible' }),
      el('p', { text: mensaje }),
      el('a', { class: 'boton boton--tinta', href: './' }, 'Ver el recorrido completo')
    )
  );
}

async function iniciar() {
  let datos;
  try {
    datos = await cargarTour();
  } catch (e) {
    mostrarErrorCarga(app, e);
    return;
  }
  const { tour, paradas } = datos;
  const parada = paradas.find((p) => p.id === id);

  if (!parada) {
    pantallaSinParada('No hay ninguna parada con este código. Puede que el QR sea de una versión anterior del recorrido.');
    return;
  }
  if (!esActiva(parada)) {
    pantallaSinParada(`"${parada.titulo}" todavía no está lista. Mientras tanto puedes visitar las demás paradas.`);
    return;
  }

  marcarVisitada(parada.id);
  const activas = paradas.filter(esActiva);
  const posicion = activas.findIndex((p) => p.id === parada.id);
  document.title = `${parada.titulo} · ${tour.nombre}`;
  document.getElementById('cuenta').textContent = `Parada ${posicion + 1} de ${activas.length}`;

  const visor = document.getElementById('visor');
  const estado = document.getElementById('estado');
  const { mv, botonesPunto } = crearVisor(parada, visor, estado);

  // ----- Cajetín: año, nombre, lugar y botón de RA -----
  const botonAR = el('button', { class: 'boton boton--bronce', type: 'button', disabled: true });
  botonAR.innerHTML = ICONO_AR;
  botonAR.append(el('span', { text: 'Cargando maqueta…' }));
  const nota = el('p', { class: 'cajetin__nota', hidden: true, role: 'status' });

  const cajetin = el('section', { class: 'cajetin', 'aria-label': 'Datos del lugar' },
    el('div', { class: 'cajetin__anio', 'aria-label': `Año ${parada.anio}` }, parada.anio || '—'),
    el('h1', { class: 'cajetin__titulo', text: parada.titulo }),
    el('p', { class: 'cajetin__lugar', text: parada.ubicacion?.referencia || tour.ciudad || '' }),
    el('div', { class: 'cajetin__accion' }, botonAR, nota)
  );

  const ponerNota = (texto) => { nota.textContent = texto; nota.hidden = !texto; };

  botonAR.addEventListener('click', () => {
    if (mv.canActivateAR) {
      ponerNota('');
      mv.activateAR();
    }
  });

  const revisarAR = () => {
    const etiqueta = botonAR.querySelector('span');
    if (mv.canActivateAR) {
      botonAR.disabled = false;
      botonAR.hidden = false;
      etiqueta.textContent = parada.enSitio?.modelo ? 'Ver la maqueta en realidad aumentada' : 'Ver en realidad aumentada';
      ponerNota('Apunta la cámara al suelo y mueve el teléfono despacio hasta que aparezca la maqueta.');
    } else {
      botonAR.hidden = true;
      if (!esTactil()) {
        ponerNota('Abre esta página en tu celular para ver la maqueta en realidad aumentada. Aquí puedes girarla con el ratón.');
      } else if (esNavegadorDentroDeApp()) {
        ponerNota(`Esta app no permite realidad aumentada. Abre el enlace en ${esIOS() ? 'Safari' : 'Chrome'} (menú ⋯ › Abrir en el navegador). Mientras, puedes girar la maqueta con el dedo.`);
      } else {
        ponerNota('Tu teléfono no abre realidad aumentada desde el navegador. Puedes girar la maqueta con el dedo y acercarla con dos dedos.');
      }
    }
  };

  mv.addEventListener('load', () => {
    estado.hidden = true;
    revisarAR();
    // La detección de WebXR es asíncrona en algunos teléfonos.
    setTimeout(revisarAR, 800);
  });
  mv.addEventListener('error', () => {
    estado.hidden = false;
    estado.textContent = `No se encontró el modelo: ${parada.modelo}`;
    botonAR.hidden = true;
  });
  mv.addEventListener('ar-status', (ev) => {
    if (ev.detail.status === 'failed') {
      ponerNota('No se pudo iniciar la realidad aumentada. Busca un lugar con más luz y un suelo con textura (no uniforme), y vuelve a intentarlo.');
    }
  });

  // ----- Lectura -----
  const lectura = el('article', { class: 'lectura' });
  if (parada.resumen) lectura.append(el('p', { class: 'resumen', text: parada.resumen }));
  if (parada.historia?.length) {
    lectura.append(el('div', { class: 'historia' }, parada.historia.map((t) => el('p', { text: t }))));
  }

  if (parada.audio) {
    lectura.append(
      el('section', { class: 'audio' },
        el('h2', { text: 'Escuchar la historia' }),
        el('audio', { controls: true, preload: 'none', src: parada.audio })
      )
    );
  }

  const botonesLista = [];
  if (parada.puntos?.length) {
    const lista = el('ol', { class: 'detalles' });
    parada.puntos.forEach((pt, i) => {
      const b = el('button', { type: 'button', 'aria-pressed': 'false' },
        el('span', { class: 'detalles__num', text: i + 1 }),
        el('span', { class: 'detalles__titulo', text: pt.titulo }),
        el('span', { class: 'detalles__texto', text: pt.texto })
      );
      b.addEventListener('click', () => {
        seleccionar(i);
        visor.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      });
      botonesLista.push(b);
      lista.append(el('li', {}, b));
    });
    lectura.append(el('h2', { text: 'Detalles en la maqueta' }), lista);
  }

  if (parada.creditos) lectura.append(el('p', { class: 'creditos', text: parada.creditos }));

  // ----- Siguiente parada -----
  const siguiente = activas[posicion + 1];
  const hayPendientes = paradas.some((p) => !esActiva(p));
  if (siguiente) {
    const comoLlegar = urlComoLlegar(siguiente.ubicacion);
    const puedeVer = !tour.bloquearParadas || leerVisitadas().has(siguiente.id);
    lectura.append(
      el('section', { class: 'siguiente', 'aria-label': 'Siguiente parada' },
        el('p', { class: 'siguiente__rotulo', text: 'Siguiente parada' }),
        el('p', { class: 'siguiente__titulo', text: siguiente.titulo }),
        siguiente.ubicacion?.referencia ? el('p', { class: 'siguiente__ref', text: siguiente.ubicacion.referencia }) : null,
        el('div', { class: 'siguiente__acciones' },
          comoLlegar ? el('a', { class: 'boton boton--tinta', href: comoLlegar, target: '_blank', rel: 'noopener' }, 'Cómo llegar') : null,
          puedeVer ? el('a', { class: 'boton', href: urlParada(siguiente.id) }, 'Ver la parada') : null
        )
      )
    );
  } else {
    lectura.append(
      el('section', { class: 'siguiente', 'aria-label': 'Fin del recorrido' },
        el('p', { class: 'siguiente__titulo', text: 'Llegaste al final del recorrido' }),
        el('p', { class: 'siguiente__ref', text: hayPendientes ? 'Pronto habrá más paradas en la ciudad.' : 'Gracias por caminar la historia de la ciudad.' }),
        el('div', { class: 'siguiente__acciones' }, el('a', { class: 'boton boton--tinta', href: './' }, 'Ver el recorrido completo'))
      )
    );
  }
  const anterior = activas[posicion - 1];
  if (anterior) {
    lectura.append(el('nav', { class: 'pie-nav', 'aria-label': 'Paradas' },
      el('a', { href: urlParada(anterior.id) }, `‹ ${anterior.titulo}`)));
  }

  app.append(cajetin, lectura);

  if (parada.enSitio?.modelo) {
    prepararEnSitio(parada, { accion: cajetin.querySelector('.cajetin__accion'), nota, lectura, visor, tour, paradas });
  }

  // ----- Selección de puntos de interés -----
  const detalle = visor.querySelector('.visor__detalle');
  function seleccionar(i) {
    const yaActivo = botonesPunto[i]?.getAttribute('aria-pressed') === 'true';
    botonesPunto.forEach((b, j) => b.setAttribute('aria-pressed', String(j === i && !yaActivo)));
    botonesLista.forEach((b, j) => b.setAttribute('aria-pressed', String(j === i && !yaActivo)));
    if (yaActivo) { detalle.hidden = true; return; }
    const pt = parada.puntos[i];
    detalle.querySelector('.visor__detalle-titulo').textContent = `${i + 1}. ${pt.titulo}`;
    detalle.querySelector('.visor__detalle-texto').textContent = pt.texto;
    detalle.hidden = false;
  }
  botonesPunto.forEach((b, i) => b.addEventListener('click', () => seleccionar(i)));
  detalle.querySelector('button').addEventListener('click', () => {
    const activo = botonesPunto.findIndex((b) => b.getAttribute('aria-pressed') === 'true');
    if (activo >= 0) seleccionar(activo);
    else detalle.hidden = true;
  });
}

// Modo a escala real: solo se ofrece si el navegador tiene WebXR con realidad aumentada.
async function prepararEnSitio(parada, { accion, nota, lectura, visor, tour, paradas }) {
  let soporta = false;
  try {
    soporta = Boolean(navigator.xr && await navigator.xr.isSessionSupported('immersive-ar'));
  } catch { /* sin WebXR */ }

  if (!soporta) {
    let motivo;
    if (!esTactil()) motivo = 'Ábrelo en un teléfono Android, en el lugar, para usarlo.';
    else if (esIOS()) motivo = 'En iPhone todavía no está disponible, porque Safari no lo permite. La maqueta sí funciona.';
    else if (esNavegadorDentroDeApp()) motivo = 'Ábrelo en Chrome para usarlo (menú ⋯ › Abrir en el navegador).';
    else motivo = 'Este teléfono no tiene el seguimiento de realidad aumentada que necesita este modo.';
    const aviso = el('section', { class: 'en-sitio-aviso' },
      el('h2', { text: 'A escala real, en su lugar' }),
      el('p', { text: `${parada.enSitio.indicacion ? parada.enSitio.indicacion + ' ' : ''}Aquí puedes ver el edificio a su tamaño real, justo donde estaba, y recorrerlo. ${motivo}` })
    );
    lectura.insertBefore(aviso, lectura.querySelector('.siguiente'));
    return;
  }

  const boton = el('button', { class: 'boton boton--contorno-claro', type: 'button', disabled: true }, 'Preparando escala real…');
  accion.insertBefore(boton, nota);
  let modulo;
  try {
    modulo = await import('./sitio.js'); // three.js se descarga solo aquí
  } catch (e) {
    console.error(e);
    boton.remove();
    return;
  }
  boton.disabled = false;
  boton.textContent = 'Recorrer a escala real';
  boton.addEventListener('click', async () => {
    visor.hidden = true; // pausa la maqueta mientras dura la sesión
    try {
      await modulo.iniciarEnSitio({
        parada,
        conAjuste: new URLSearchParams(location.search).has('ajuste'),
        tamanoMarcador: tour.marcador?.tamano || 0.15,
        tokens: new Map(paradas.filter((p) => p.token).map((p) => [p.token.trim().toUpperCase(), p.titulo])),
        alSalir: () => { visor.hidden = false; },
      });
    } catch (e) {
      console.error(e);
      visor.hidden = false;
      nota.hidden = false;
      nota.textContent = 'No se pudo iniciar el modo a escala real. Revisa que Chrome tenga permiso para usar la cámara.';
    }
  });
}

function crearVisor(parada, visor, estado) {
  const mv = document.createElement('model-viewer');
  const atributos = {
    src: parada.modelo,
    alt: `Maqueta 3D de ${parada.titulo}${parada.anio ? ` en ${parada.anio}` : ''}`,
    ar: '',
    'ar-modes': 'webxr scene-viewer quick-look',
    'ar-placement': 'floor',
    'ar-scale': parada.escalaAR === 'fixed' ? 'fixed' : 'auto',
    'camera-controls': '',
    'touch-action': 'pan-y',
    'auto-rotate': '',
    'auto-rotate-delay': '2500',
    'rotation-per-second': '12deg',
    'interaction-prompt': 'auto',
    'camera-orbit': '-30deg 72deg auto',
    'shadow-intensity': '1',
    'shadow-softness': '0.9',
    exposure: '1.05',
    'environment-image': 'neutral',
    loading: 'eager',
  };
  if (parada.modeloIos) atributos['ios-src'] = parada.modeloIos;
  for (const [k, v] of Object.entries(atributos)) mv.setAttribute(k, v);

  // Se oculta el botón de RA por defecto: usamos el nuestro, debajo del visor.
  mv.append(el('span', { slot: 'ar-button', hidden: true }));

  const barra = el('div', { class: 'visor__carga', slot: 'progress-bar' }, el('span'));
  mv.append(barra);
  mv.addEventListener('progress', (ev) => {
    const p = ev.detail.totalProgress;
    barra.firstChild.style.width = `${Math.round(p * 100)}%`;
    barra.hidden = p >= 1;
  });

  const botonesPunto = (parada.puntos || []).map((pt, i) => {
    const b = el('button', {
      class: 'punto', type: 'button', slot: `hotspot-${i + 1}`,
      'data-position': pt.posicion, 'data-normal': pt.normal || '0 0 1',
      'data-visibility-attribute': 'visible', // model-viewer pone data-visible cuando mira a la cámara
      'aria-label': `Detalle ${i + 1}: ${pt.titulo}`, 'aria-pressed': 'false',
    }, String(i + 1));
    mv.append(b);
    return b;
  });

  visor.prepend(mv);
  if (parada.modeloProvisional) {
    visor.append(el('p', { class: 'visor__aviso-provisional', text: 'Maqueta provisional' }));
  }
  visor.append(
    el('div', { class: 'visor__detalle', hidden: true, role: 'status' },
      el('p', { class: 'visor__detalle-titulo' }),
      el('p', { class: 'visor__detalle-texto' }),
      el('button', { type: 'button', class: 'visor__detalle-cerrar', 'aria-label': 'Cerrar detalle' }, '×')
    )
  );
  estado.textContent = 'Cargando maqueta…';
  return { mv, botonesPunto };
}

iniciar();

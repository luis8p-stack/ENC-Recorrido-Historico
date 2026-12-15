// Registro con un marcador QR: encuentra dónde está el modelo en el mundo de WebXR a partir de
// las 4 esquinas del QR vistas por la cámara en uno o varios cuadros.
//
// Incógnitas: posición (x, y, z) y rumbo (giro alrededor de la vertical) del modelo.
// La vertical no se estima: la da la gravedad (WebXR ya tiene +Y hacia arriba), así que el edificio
// nunca queda inclinado por un error de medición. Con cada cuadro tenemos la pose de la cámara y su
// proyección (que en WebXR ya corresponde a la cámara real del teléfono), así que solo hay que
// encontrar los 4 parámetros que hacen que las esquinas virtuales caigan sobre las reales.

import { Matrix4, Vector3 } from '../vendor/three-xr.min.js';

/**
 * Observación de un cuadro:
 * {
 *   vista: Float32Array(16)     pose de la cámara (mundo ← cámara), como XRView.transform.matrix
 *   proyeccion: Float32Array(16) XRView.projectionMatrix
 *   esquinas: [[x, y] ×4]        en NDC (-1..1, y hacia arriba), orden: sup-izq, sup-der, inf-der, inf-izq
 *   ancho, alto                   tamaño en píxeles de la imagen analizada (para medir el error en px)
 * }
 */
export function prepararObservacion(o) {
  const inv = new Matrix4().fromArray(o.vista).invert().elements; // mundo → cámara
  return { ...o, inv: Array.from(inv), P: Array.from(o.proyeccion) };
}

/** Matriz mundo ← modelo para p = [rumbo, tx, ty, tz]. */
export function matrizDesdeParametros(p) {
  return new Matrix4().makeRotationY(p[0]).setPosition(p[1], p[2], p[3]);
}

function proyectar(obs, X) {
  const m = obs.inv, P = obs.P;
  const vx = m[0] * X[0] + m[4] * X[1] + m[8] * X[2] + m[12];
  const vy = m[1] * X[0] + m[5] * X[1] + m[9] * X[2] + m[13];
  const vz = m[2] * X[0] + m[6] * X[1] + m[10] * X[2] + m[14];
  const cx = P[0] * vx + P[4] * vy + P[8] * vz + P[12];
  const cy = P[1] * vx + P[5] * vy + P[9] * vz + P[13];
  const cw = P[3] * vx + P[7] * vy + P[11] * vz + P[15];
  return [cx / cw, cy / cw, cw];
}

function puntosMundo(p, puntosModelo) {
  const c = Math.cos(p[0]), s = Math.sin(p[0]);
  // makeRotationY: x' = c·x + s·z ; z' = -s·x + c·z
  return puntosModelo.map(([x, y, z]) => [c * x + s * z + p[1], y + p[2], -s * x + c * z + p[3]]);
}

/** Residuos en píxeles de la imagen analizada. */
export function residuos(p, observaciones, puntosModelo) {
  const mundo = puntosMundo(p, puntosModelo);
  const r = [];
  for (const o of observaciones) {
    const sx = o.ancho / 2, sy = o.alto / 2;
    mundo.forEach((X, j) => {
      const [x, y, w] = proyectar(o, X);
      if (w <= 0.01) { r.push(1e4, 1e4); return; } // detrás de la cámara
      r.push((x - o.esquinas[j][0]) * sx, (y - o.esquinas[j][1]) * sy);
    });
  }
  return r;
}

const rms = (r) => Math.sqrt(r.reduce((a, v) => a + v * v, 0) / r.length);

/** Con el rumbo fijo, la posición sale de un sistema lineal (3 incógnitas). */
function posicionParaRumbo(rumbo, observaciones, puntosModelo) {
  const c = Math.cos(rumbo), s = Math.sin(rumbo);
  const AtA = [0, 0, 0, 0, 0, 0, 0, 0, 0], Atb = [0, 0, 0];
  for (const o of observaciones) {
    const m = o.inv, P = o.P;
    puntosModelo.forEach(([x0, y0, z0], j) => {
      const Xr = [c * x0 + s * z0, y0, -s * x0 + c * z0];
      // a = R·Xr + t_cam (punto en cámara sin la traslación desconocida)
      const a = [
        m[0] * Xr[0] + m[4] * Xr[1] + m[8] * Xr[2] + m[12],
        m[1] * Xr[0] + m[5] * Xr[1] + m[9] * Xr[2] + m[13],
        m[2] * Xr[0] + m[6] * Xr[1] + m[10] * Xr[2] + m[14],
      ];
      for (const [fila, u] of [[0, o.esquinas[j][0]], [1, o.esquinas[j][1]]]) {
        // (fila_P - u·fila_w) · [v; 1] = 0, con v = a + R·t
        const g = [P[fila] - u * P[3], P[4 + fila] - u * P[7], P[8 + fila] - u * P[11], P[12 + fila] - u * P[15]];
        // coeficientes sobre t: Rᵀ·g
        const k = [
          m[0] * g[0] + m[1] * g[1] + m[2] * g[2],
          m[4] * g[0] + m[5] * g[1] + m[6] * g[2],
          m[8] * g[0] + m[9] * g[1] + m[10] * g[2],
        ];
        const b = -(g[0] * a[0] + g[1] * a[1] + g[2] * a[2] + g[3]);
        for (let i = 0; i < 3; i++) {
          Atb[i] += k[i] * b;
          for (let q = 0; q < 3; q++) AtA[i * 3 + q] += k[i] * k[q];
        }
      }
    });
  }
  return resolver3(AtA, Atb);
}

function resolver3(A, b) {
  const M = new Matrix4().set(A[0], A[1], A[2], 0, A[3], A[4], A[5], 0, A[6], A[7], A[8], 0, 0, 0, 0, 1);
  if (Math.abs(M.determinant()) < 1e-12) return null;
  const v = new Vector3(b[0], b[1], b[2]).applyMatrix4(M.invert());
  return [v.x, v.y, v.z];
}

function resolverN(A, b, n) {
  // Eliminación gaussiana con pivoteo (n pequeño)
  const M = A.map((fila, i) => [...fila, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let f = c + 1; f < n; f++) if (Math.abs(M[f][c]) > Math.abs(M[piv][c])) piv = f;
    [M[c], M[piv]] = [M[piv], M[c]];
    if (Math.abs(M[c][c]) < 1e-15) return null;
    for (let f = c + 1; f < n; f++) {
      const k = M[f][c] / M[c][c];
      for (let q = c; q <= n; q++) M[f][q] -= k * M[c][q];
    }
  }
  const x = new Array(n).fill(0);
  for (let f = n - 1; f >= 0; f--) {
    let s = M[f][n];
    for (let q = f + 1; q < n; q++) s -= M[f][q] * x[q];
    x[f] = s / M[f][f];
  }
  return x;
}

/** Levenberg-Marquardt sobre [rumbo, tx, ty, tz]. */
function refinar(p0, observaciones, puntosModelo, iteraciones = 40) {
  let p = p0.slice();
  let r = residuos(p, observaciones, puntosModelo);
  let costo = r.reduce((a, v) => a + v * v, 0);
  let lambda = 1e-3;
  const h = [1e-6, 1e-6, 1e-6, 1e-6];
  for (let it = 0; it < iteraciones; it++) {
    const J = [];
    for (let k = 0; k < 4; k++) {
      const pp = p.slice(); pp[k] += h[k];
      const pm = p.slice(); pm[k] -= h[k];
      const rp = residuos(pp, observaciones, puntosModelo), rm = residuos(pm, observaciones, puntosModelo);
      J.push(rp.map((v, i) => (v - rm[i]) / (2 * h[k])));
    }
    const JtJ = [0, 1, 2, 3].map((a) => [0, 1, 2, 3].map((b) => J[a].reduce((s, v, i) => s + v * J[b][i], 0)));
    const Jtr = [0, 1, 2, 3].map((a) => J[a].reduce((s, v, i) => s + v * r[i], 0));
    let mejoro = false;
    for (let intento = 0; intento < 10; intento++) {
      const A = JtJ.map((fila, i) => fila.map((v, j) => (i === j ? v * (1 + lambda) + 1e-12 : v)));
      const d = resolverN(A, Jtr.map((v) => -v), 4);
      if (!d) { lambda *= 10; continue; }
      const pn = p.map((v, i) => v + d[i]);
      const rn = residuos(pn, observaciones, puntosModelo);
      const cn = rn.reduce((a, v) => a + v * v, 0);
      if (cn < costo) {
        const relativo = (costo - cn) / costo;
        p = pn; r = rn; costo = cn; lambda = Math.max(lambda / 10, 1e-9); mejoro = true;
        if (relativo < 1e-10) it = iteraciones;
        break;
      }
      lambda *= 10;
    }
    if (!mejoro) break;
  }
  return { p, r };
}

/**
 * Encuentra la pose del modelo (mundo ← modelo) a partir de las observaciones del QR.
 * puntosModelo: 4 esquinas del plano "marcador" en coordenadas del modelo, mismo orden que esquinas.
 * Devuelve { matriz, parametros, errorPx, descartadas }.
 */
export function registrarMarcador(observacionesCrudas, puntosModelo) {
  let obs = observacionesCrudas.map((o) => (o.inv ? o : prepararObservacion(o)));
  const pts = puntosModelo.map((v) => (Array.isArray(v) ? v : [v.x, v.y, v.z]));

  const resolverCon = (lista) => {
    // 1) Barrido del rumbo cada 5°: para cada uno la posición es lineal.
    let mejor = null;
    for (let k = 0; k < 72; k++) {
      const rumbo = (k / 72) * 2 * Math.PI - Math.PI;
      const t = posicionParaRumbo(rumbo, lista, pts);
      if (!t) continue;
      const p = [rumbo, ...t];
      const e = rms(residuos(p, lista, pts));
      if (!mejor || e < mejor.e) mejor = { p, e };
    }
    if (!mejor) return null;
    // 2) Refinamiento no lineal de los 4 parámetros.
    return refinar(mejor.p, lista, pts);
  };

  let sol = resolverCon(obs);
  if (!sol) return null;
  let descartadas = 0;

  // 3) Si algún cuadro quedó muy mal (lectura errónea), se descarta y se resuelve otra vez.
  if (obs.length >= 4) {
    const porCuadro = obs.map((_, i) => rms(sol.r.slice(i * 8, i * 8 + 8)));
    const mediana = [...porCuadro].sort((a, b) => a - b)[Math.floor(porCuadro.length / 2)];
    const umbral = Math.max(3 * mediana, 2);
    const buenas = obs.filter((_, i) => porCuadro[i] <= umbral);
    if (buenas.length < obs.length && buenas.length >= 3) {
      descartadas = obs.length - buenas.length;
      obs = buenas;
      sol = resolverCon(obs) || sol;
    }
  }

  return {
    matriz: matrizDesdeParametros(sol.p),
    parametros: sol.p,
    errorPx: rms(sol.r),
    usadas: obs.length,
    descartadas,
  };
}

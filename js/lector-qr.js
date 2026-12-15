// Worker: busca un código QR en una imagen RGBA y devuelve su texto y sus 4 esquinas exteriores
// (en el orden del propio QR: superior izquierda, superior derecha, inferior derecha, inferior izquierda).
importScripts('../vendor/jsQR.min.js');

self.onmessage = (e) => {
  const { id, pixeles, ancho, alto, voltear } = e.data;
  let datos = pixeles;
  if (voltear) {
    // WebGL entrega las filas de abajo hacia arriba; jsQR espera de arriba hacia abajo.
    datos = new Uint8ClampedArray(pixeles.length);
    const fila = ancho * 4;
    for (let y = 0; y < alto; y++) {
      datos.set(pixeles.subarray((alto - 1 - y) * fila, (alto - y) * fila), y * fila);
    }
  } else {
    datos = new Uint8ClampedArray(pixeles.buffer);
  }
  let resultado = null;
  try {
    const qr = self.jsQR(datos, ancho, alto, { inversionAttempts: 'dontInvert' });
    if (qr) {
      const l = qr.location;
      resultado = {
        texto: qr.data,
        esquinas: [l.topLeftCorner, l.topRightCorner, l.bottomRightCorner, l.bottomLeftCorner].map((p) => [p.x, p.y]),
      };
    }
  } catch { /* imagen ilegible */ }
  self.postMessage({ id, resultado });
};

// Lee la imagen de la cámara que entrega WebXR (Raw Camera Access) y la reduce a un tamaño
// manejable para buscar el QR. La imagen está alineada con la vista: su píxel (u, v) corresponde
// directamente a las coordenadas de la proyección de ese cuadro.

const VERT = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;
const FRAG = `#version 300 es
precision mediump float;
in vec2 vUv;
uniform sampler2D uCamara;
out vec4 color;
void main() { color = texture(uCamara, vUv); }`;

export function crearLectorCamara(gl) {
  let programa = null, vao = null, fbo = null, tex = null, ancho = 0, alto = 0;

  function compilar() {
    const sh = (tipo, src) => {
      const s = gl.createShader(tipo);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    programa = gl.createProgram();
    gl.attachShader(programa, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(programa, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(programa);
    if (!gl.getProgramParameter(programa, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(programa));
    vao = gl.createVertexArray();
  }

  function destino(w, h) {
    if (fbo && w === ancho && h === alto) return;
    if (tex) gl.deleteTexture(tex);
    if (fbo) gl.deleteFramebuffer(fbo);
    tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    ancho = w; alto = h;
  }

  /**
   * texturaCamara: WebGLTexture de XRWebGLBinding.getCameraImage(view.camera)
   * Devuelve { pixeles (RGBA, filas de abajo hacia arriba), ancho, alto }.
   * Después de llamarla hay que hacer renderer.resetState() para que three.js recupere su estado.
   */
  function leer(texturaCamara, anchoCamara, altoCamara, ladoMax = 1280) {
    if (!programa) compilar();
    const k = Math.min(1, ladoMax / Math.max(anchoCamara, altoCamara));
    const w = Math.round(anchoCamara * k), h = Math.round(altoCamara * k);
    destino(w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST);
    gl.colorMask(true, true, true, true);
    gl.useProgram(programa);
    gl.bindVertexArray(vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texturaCamara);
    gl.uniform1i(gl.getUniformLocation(programa, 'uCamara'), 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const pixeles = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixeles);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { pixeles, ancho: w, alto: h };
  }

  return { leer };
}

/**
 * Busca QR en un Web Worker para no trabar la imagen.
 * buscar(pixeles, ancho, alto, voltear) → Promise<{ texto, esquinas:[[x,y]×4] } | null>
 * Las esquinas vuelven en píxeles con origen arriba-izquierda de la imagen tal como se analizó.
 */
export function crearDetectorQR(urlWorker = new URL('./lector-qr.js', import.meta.url)) {
  const worker = new Worker(urlWorker);
  let ocupado = false;
  let siguienteId = 0;
  const pendientes = new Map();
  worker.onmessage = (e) => {
    const { id, resultado } = e.data;
    const resolver = pendientes.get(id);
    pendientes.delete(id);
    ocupado = false;
    resolver?.(resultado);
  };
  return {
    get ocupado() { return ocupado; },
    buscar(pixeles, ancho, alto, voltear) {
      ocupado = true;
      const id = siguienteId++;
      return new Promise((resolver) => {
        pendientes.set(id, resolver);
        worker.postMessage({ id, pixeles, ancho, alto, voltear }, [pixeles.buffer]);
      });
    },
    cerrar() { worker.terminate(); },
  };
}

/** Pasa esquinas en píxeles a NDC según cómo se analizó la imagen. */
export function esquinasANdc(esquinas, ancho, alto, volteada) {
  return esquinas.map(([x, y]) => [
    (x / ancho) * 2 - 1,
    volteada ? 1 - (y / alto) * 2 : (y / alto) * 2 - 1,
  ]);
}

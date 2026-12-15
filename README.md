# Recorrido histórico con realidad aumentada

Webapp para celulares: cada lugar del recorrido tiene un cartel con un código QR. Al escanearlo se abre la parada en el navegador (sin instalar nada), con una maqueta 3D del lugar como era antes, que se puede colocar en el suelo con realidad aumentada (RA).

No necesita servidor propio ni base de datos: son archivos estáticos.

## Qué hay en la carpeta

```
index.html            Inicio: presentación y la ruta con todas las paradas
parada.html           Una parada (se abre con ?id=...): maqueta 3D, botón de RA, historia
qr.html               Genera los carteles con QR para imprimir
data/paradas.json     TODO el contenido del recorrido (lo único que editas normalmente)
modelos/              Modelos 3D (.glb). Ahora hay dos maquetas provisionales
css/estilos.css       Estilos
js/                   Lógica (datos.js, inicio.js, parada.js, qr.js)
vendor/               model-viewer 4.4 de Google y el generador de QR (incluidos, sin CDN)
fuentes/, iconos/     Tipografías e íconos de la app
manifest.webmanifest  Permite "Agregar a pantalla de inicio"
```

## Probarlo en tu computadora

Las páginas cargan `paradas.json` y los modelos, así que no funcionan abriendo el archivo con doble clic. Abre una terminal en esta carpeta y ejecuta uno de estos:

```bash
npx serve .
# o
python3 -m http.server 8000
```

y entra a la dirección que te muestre (por ejemplo http://localhost:8000).

En la computadora verás la maqueta en 3D. **La realidad aumentada solo funciona en el celular y con https**, así que para probarla hay que publicarlo.

## Publicarlo (gratis, con https)

**Opción rápida: Netlify Drop**
1. Entra a https://app.netlify.com/drop
2. Arrastra esta carpeta completa.
3. Te da una dirección tipo `https://nombre-raro.netlify.app`. Crea una cuenta para conservarla y cambiarle el nombre.
4. Para actualizar: en el panel del sitio, arrastra la carpeta de nuevo.

**Opción con historial de cambios: GitHub Pages**
Sube la carpeta a un repositorio, ve a *Settings → Pages* y elige la rama `main`. La dirección será `https://tu-usuario.github.io/tu-repo/`.

## Qué ve cada teléfono

| Teléfono | Qué pasa al tocar "Ver en realidad aumentada" |
|---|---|
| Android con ARCore (la mayoría desde 2018) | Se abre la RA de Google (Scene Viewer) o WebXR en Chrome |
| iPhone / iPad con Safari | Se abre AR Quick Look de Apple. El modelo se convierte solo a USDZ |
| Teléfonos sin RA, o el navegador interno de WhatsApp/Instagram | Ve la maqueta en 3D y la puede girar. La página le explica cómo abrirla en el navegador |

## Imprimir los QR

1. Publica el sitio primero.
2. Abre `https://tu-sitio/qr.html` (no aparece en el menú, es para ti).
3. Revisa que la dirección sea la pública y toca **Imprimir carteles** (4 por hoja A4, de 9.5 × 13.5 cm cada uno), o descarga cada QR en SVG para mandarlo a una imprenta.

Consejos:
- **Decide el dominio antes de imprimir.** Los QR apuntan a esa dirección; si cambia, hay que reimprimir. Si puedes, usa un dominio propio (ej. `recorrido.tuciudad.org`) apuntando a Netlify/GitHub.
- El `id` de cada parada va dentro del QR: **no lo cambies** después de imprimir.
- Tamaño del QR: más o menos 1/10 de la distancia desde donde se escanea (a 50 cm, un QR de 5 cm). En el cartel mide 6.2 cm.
- Los QR usan corrección de errores alta: aguantan algo de suciedad o desgaste. Aun así, conviene enmicarlos o imprimirlos en vinil.

## Agregar o editar paradas

Todo está en `data/paradas.json`. Cada parada:

| Campo | Qué es |
|---|---|
| `id` | Identificador en la URL y en el QR. Minúsculas, sin espacios ni acentos. No cambiar tras imprimir |
| `titulo`, `anio`, `resumen` | Nombre, año representado (texto: puede ser "1890" o "c. 1900") y una frase |
| `historia` | Lista de párrafos |
| `modelo` | Ruta al `.glb` |
| `modeloIos` | Opcional: `.usdz` hecho a mano para iPhone. Si está vacío, se genera solo |
| `modeloProvisional` | `true` muestra la etiqueta "Maqueta provisional" |
| `escalaAR` | `"auto"`: la gente puede agrandar/achicar en RA. `"fixed"`: siempre a tamaño real |
| `ubicacion` | `lat`, `lng` (activa el botón "Cómo llegar" desde la parada anterior) y `referencia` en texto |
| `audio` | Opcional: ruta a un mp3 con narración (crea una carpeta `audio/`) |
| `puntos` | Detalles numerados sobre la maqueta: `titulo`, `texto`, `posicion` "x y z" en metros, `normal` (hacia dónde mira) |
| `creditos` | Fuentes e imágenes de referencia |
| `estado` | `"proximamente"`: aparece en la ruta pero no se puede abrir ni genera QR |

En `tour`: `nombre`, `ciudad`, `descripcion` y `bloquearParadas` (si es `true`, cada parada solo se abre escaneando su QR en el lugar: buen modo "búsqueda del tesoro").

Las paradas que ya abrió cada persona se guardan en su teléfono (marca ✓ en la ruta). No se envía nada a ningún servidor.

Los dos lugares que vienen de ejemplo (el kiosco y la "Próxima parada") son de muestra: bórralos o reemplázalos.

## Cambiar la maqueta provisional por el modelo real

1. Formato **.glb** (glTF binario). Desde Blender: *File → Export → glTF 2.0*, formato "glTF Binary".
2. **Escala en metros**, eje Y hacia arriba, y la fachada principal mirando a +Z (al frente).
3. Elige qué experiencia quieres:
   - **Maqueta** (recomendado para empezar): el edificio mide 0.5–1 m y se coloca en el suelo frente a la persona, que puede rodearlo.
   - **Tamaño real**: el modelo mide lo que medía el edificio y `escalaAR` va en `"fixed"`. Impresiona, pero no se alinea solo con el lugar real: la persona lo coloca a mano.
4. **Peso**: idealmente menos de 5 MB (la gente lo baja con datos móviles en la calle). Reduce polígonos y usa texturas de 1024 px o 2048 px como máximo. `npx @gltf-transform/cli optimize entrada.glb salida.glb` lo comprime mucho.
5. Ponlo en `modelos/` y cambia el campo `modelo` de la parada.
6. Para colocar los `puntos`, abre https://modelviewer.dev/editor/, carga tu .glb, agrega *hotspots* tocando el modelo y copia los valores `data-position` y `data-normal`.

## Ideas para siguientes versiones

- Modo sin conexión (service worker) para zonas con mala señal.
- Comparador "antes / ahora" con fotos de archivo.
- Versión en inglés para turistas.
- Estadísticas simples de qué paradas se visitan (por ejemplo con Plausible o GoatCounter).

## Licencias

- `<model-viewer>` de Google: Apache 2.0 (`vendor/model-viewer-LICENSE.txt`).
- qrcode-generator de Kazuhiko Arase: MIT (aviso en el encabezado de `vendor/qrcode.js`).
- Barlow Condensed y Source Serif 4: SIL Open Font License.

# Recorrido histórico con realidad aumentada

Webapp para celulares: cada lugar del recorrido tiene un cartel con un código QR. Al escanearlo se abre la parada en el navegador (sin instalar nada), con una maqueta 3D del lugar como era antes, que se puede colocar en el suelo con realidad aumentada (RA).

No necesita servidor propio ni base de datos: son archivos estáticos.

## Qué hay en la carpeta

```
index.html            Inicio: presentación y la ruta con todas las paradas
parada.html           Una parada (se abre con ?id=...): maqueta 3D, botón de RA, historia
qr.html               Genera los carteles con QR para imprimir
data/paradas.json     TODO el contenido del recorrido (lo único que editas normalmente)
modelos/              Modelos 3D (.glb): dos maquetas provisionales y una versión a escala real
css/estilos.css       Estilos
js/                   Lógica (datos.js, inicio.js, parada.js, qr.js)
                      Modo a escala real: sitio.js, registro.js (cálculo con el QR),
                      camara-xr.js y lector-qr.js (lectura de la cámara y detección del QR)
herramientas/         Script de Blender para crear el plano "marcador"
vendor/               model-viewer 4.4, three.js, jsQR (estos dos solo para la escala real) y el generador de QR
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
| `token` | Código del sitio para su marcador de escala real (ej. `W431351DAFJRGSEFS`). Mayúsculas y números, único. No cambiar tras imprimir |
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

## Modo a escala real: el modelo donde tú lo decides

Además de la maqueta, una parada puede tener un modo **a escala real**: el edificio aparece a su tamaño verdadero, en el lugar exacto que tú definiste en el modelo 3D, y la gente puede caminar alrededor. Hay un deslizador **Hoy ↔ Antes** (transparencia) y una cuadrícula en el suelo.

Para que lo virtual coincida con lo físico, en el GLB pones una **referencia** que también existe en la realidad. Hay dos tipos:

- **Marcador QR (recomendado).** Cada sitio tiene un **token** (por ejemplo `W431351DAFJRGSEFS`) y su marcador es un QR que solo contiene ese texto, siempre de **15 × 15 cm**. En el GLB pones un plano llamado `marcador` en el lugar exacto donde estará ese QR impreso.
- **Soporte (respaldo).** Una cámara llamada `soporte` donde la persona apoya el teléfono. Se usa solo si el teléfono no permite leer la cámara dentro de la realidad aumentada.

### Cómo funciona el marcador

1. La persona toca **Recorrer a escala real** y apunta al marcador desde 50 cm a 1 m. La app lo encuentra, comprueba que el token sea el de esa parada y marca sus cuatro esquinas. Si es el de otra parada, le dice de cuál.
2. Se mueve despacio hacia los lados durante 2 o 3 segundos (la barra muestra el avance). Ver el código desde varios ángulos hace la alineación mucho más precisa.
3. El edificio aparece en su lugar. Ya puede alejarse y caminar; si algo se desplaza, vuelve al código y toca **Volver a alinear**.

Por dentro, la app lee la imagen de la cámara con WebXR, encuentra las esquinas del QR en cada cuadro y calcula la posición y el giro del modelo para que el QR virtual caiga sobre el real. **La escala sale sola**: el modelo está en metros, ARCore mide en metros y el QR impreso mide siempre 15 cm. Del plano del GLB la app toma solo su posición y su orientación; el tamaño es siempre el estándar, así que no importa si en Blender el plano quedó un poco más grande o más chico.

**El marcador no abre la página.** Como el QR solo dice el token, si alguien lo escanea con la cámara normal del teléfono verá ese texto y nada más. Para abrir la parada sigue estando el cartel con su QR de dirección (puede ir en el mismo atril). Los dos códigos se imprimen desde `qr.html`. La proyección de cada teléfono (campo de visión, resolución, centro óptico) la entrega WebXR en cada cuadro, así que no hay que hacer nada por modelo de celular. La vertical la da la gravedad, así que el edificio nunca queda inclinado por un error de lectura.

### Paso a paso para el diseñador

1. **Modela a escala real en metros** en Blender, con el suelo a la altura 0.
2. **Asigna un token al sitio.** En `qr.html` toca **Generar** (junto a *Token para un sitio nuevo*) y copia el resultado al campo `"token"` de la parada en `paradas.json`. Usa solo mayúsculas y números, uno distinto por sitio, y no lo cambies una vez impreso.
3. **En qr.html descarga el "PNG para Blender"** del marcador de esa parada (sección *Marcadores para escala real*).
4. **Crea el plano** con `herramientas/blender_crear_marcador.py` (pestaña *Scripting* › abrir › cambia `IMAGEN` › ejecutar). Crea un plano `marcador` de 15 cm con el QR, inclinado como atril.
5. **Colócalo** donde estará el QR real: posición, altura, inclinación y hacia dónde mira. Fíjate en el borde superior del código (el lado con dos cuadros grandes): en la realidad debe quedar igual.
6. **Exporta** como glTF Binary (.glb) con +Y arriba.
7. En `paradas.json`:

```json
"token": "W431351DAFJRGSEFS",
"enSitio": {
  "modelo": "modelos/mi-edificio-sitio.glb",
  "metodo": "marcador",
  "indicacion": "El código está en el atril frente a la fachada.",
  "marcador": { "nodo": "marcador" },
  "ajuste": { "x": 0, "y": 0, "z": 0, "rumbo": 0 }
}
```

   El tamaño estándar está al principio del archivo, en `"tour": { "marcador": { "tamano": 0.15 } }` (en metros). Si algún sitio necesita otro, se puede poner `"tamano"` dentro de su `"marcador"`.
8. **Publica y abre qr.html**: en *Marcadores para escala real* sale una hoja por sitio con su QR y su token impreso debajo. **Los 15 cm son del cuadro negro del código**; el margen blanco va aparte. Imprime al 100 % (sin "ajustar a la página") y comprueba con una regla el cuadro y la línea de 10 cm. Si lo mandas a una imprenta, usa el SVG: ya viene a tamaño real.
9. **Monta el QR** en el lugar exacto. Lo que no coincida lo corriges con el ajuste fino (abajo).

El modelo de ejemplo `edificio-sitio.glb` tiene su marcador de 15 cm (token `W431351DAFJRGSEFS`) en un atril inclinado 35°, a 1 m de altura y 12 m frente a la fachada. Para probarlo en casa: imprime la hoja del marcador y apóyala sobre una mesa inclinada unos 35° (contra un libro o una caja), con el borde superior del código lejos de ti, y escanéala desde la parada. El edificio aparecerá 12 m más allá. El ejemplo espera el código a 1 m del suelo: sobre una mesa más baja, el edificio quedará unos centímetros hundido.

### Cómo colocar el QR físico para que sea preciso

Probé la alineación con cámaras simuladas, con un QR de 15 cm, unos 15 cuadros desde distintos ángulos y 2 px de error de lectura. Este es el error en la puerta del edificio, a 12 m del código:

| Cómo está el QR | Error típico | En el peor 10 % |
|---|---|---|
| Atril inclinado 30–45° | ~2–2.5 cm | ~5.5 cm |
| Acostado (horizontal) | ~1.6 cm | ~3.6 cm |
| En una pared (vertical) | ~9 cm | ~22 cm |
| Una sola lectura, sin moverse | ~25 cm | ~55 cm |

Con el detector real sobre imágenes renderizadas del marcador de ejemplo, las esquinas se ubican con unos 0.65 px de error y el edificio queda a 0.6–1.6 cm de su lugar. Una cámara real (desenfoque, reflejos, poca luz) dará algo más.

Conclusiones:
- **Mejor en atril inclinado o acostado que en una pared.** El giro se deduce muy bien de los bordes del código, y en una pared depende de su inclinación aparente, que es lo más difícil de medir.
- **15 cm funciona bien en atril.** Si algún sitio necesita un QR en pared, uno más grande ayuda mucho (con 30 cm el error baja a la mitad o menos); se puede definir otro tamaño solo para ese sitio.
- **Mate y bien iluminado.** Un enmicado brillante refleja el sol y la lectura falla. Usa vinil mate.
- **Firme.** Si alguien mueve el atril, el edificio se mueve con él.

### Respaldo: soporte para el teléfono

Si el GLB también tiene una cámara llamada `soporte` (en Blender: *Add › Camera*, donde queda el lente del teléfono apoyado y mirando hacia donde mira), la app la usa cuando el teléfono no permite leer la cámara. La persona deja el teléfono en un soporte fijo y toca **Sincronizar**. El soporte debe ser un **atril inclinado**, no una marca sobre la mesa: acostado, la cámara no ve nada y pierde el seguimiento. Para usar solo el soporte, pon `"metodo": "soporte"`.

### Ajuste fino en el lugar

1. Abre la parada agregando `&ajuste=1` a la dirección (ej. `parada.html?id=lugar-historico&ajuste=1`).
2. Alinea con el código. En este modo **se ve el QR virtual semitransparente**: debe quedar justo encima del impreso.
3. Abre **Ajuste fino**: mueve el edificio (izquierda/derecha, acercar/alejar, subir/bajar) y gíralo hasta que coincida con lo que queda hoy. El giro pivota sobre el código.
4. Toca **Copiar valores** y pégalos en `"ajuste"` de esa parada en `paradas.json`.

### Qué teléfonos lo soportan

- **Android con Chrome** y "Servicios de Google Play para RA": sí. Leer la cámara dentro de la realidad aumentada es una función estándar de Chrome para Android. El reconocimiento de imágenes nativo de WebXR, en cambio, sigue siendo experimental, y por eso la app detecta el QR por su cuenta.
- **iPhone**: no. Safari no tiene WebXR, así que en iPhone la parada lo explica y la maqueta sigue funcionando. El código usa el estándar, así que funcionará el día que Apple lo habilite. Antes de eso, las alternativas son servicios como Variant Launch (de pago para uso público) o el motor de 8th Wall (gratis, pero hay que reescribir el seguimiento).

### Qué más tener en cuenta

- Al caminar, el seguimiento de ARCore **deriva** un poco (más o menos 1–2 % de lo caminado). La app usa anclas de ARCore para corregirlo, pero en recorridos largos conviene volver a alinear.
- El modelo se dibuja encima de todo, también de personas y autos que pasan delante. Para eso está el deslizador Hoy ↔ Antes.
- Si el QR impreso no mide 15 cm, la app avisa que "no coincide" y dice cuánto debe medir.
- El QR del token usa corrección de errores Q: aguanta algo de desgaste y, sobre todo, incluye un patrón de alineación que hace que sus esquinas se ubiquen con más precisión.

## Ideas para siguientes versiones

- Modo sin conexión (service worker) para zonas con mala señal.
- Comparador "antes / ahora" con fotos de archivo.
- Versión en inglés para turistas.
- Estadísticas simples de qué paradas se visitan (por ejemplo con Plausible o GoatCounter).

## Licencias

- `<model-viewer>` de Google: Apache 2.0 (`vendor/model-viewer-LICENSE.txt`).
- three.js: MIT (`vendor/three-LICENSE.txt`).
- jsQR: Apache 2.0 (`vendor/jsQR-LICENSE.txt`).
- qrcode-generator de Kazuhiko Arase: MIT (aviso en el encabezado de `vendor/qrcode.js`).
- Barlow Condensed y Source Serif 4: SIL Open Font License.

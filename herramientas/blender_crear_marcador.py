# Crea en Blender el plano "marcador" con la imagen del QR, listo para colocarlo donde irá el
# código impreso. Uso: Blender › pestaña Scripting › Abrir este archivo › cambiar IMAGEN y TAMANO
# › Ejecutar (▶). Después mueve y gira el plano a su lugar real.
#
# IMAGEN: el PNG que descargas en qr.html con "Descargar PNG para Blender" (el QR del token del
#         sitio, sin margen blanco). Sirve para ver en Blender hacia dónde queda el borde superior.
# TAMANO: lado del cuadro del QR en metros: el estándar del recorrido es 15 cm.

import bpy
from math import radians

IMAGEN = r"C:\Users\TU_USUARIO\Downloads\marcador-lugar-historico.png"
TAMANO = 0.15          # metros (15 cm, el estándar)
INCLINACION = 35       # grados: 0 = acostado, 90 = vertical (en una pared)
NOMBRE = "marcador"

# El plano por defecto de Blender muestra la imagen derecha vista desde arriba (+Z), con el borde
# superior del QR hacia +Y. Al inclinarlo sobre X queda como un atril que mira hacia -Y (la vista
# frontal de Blender): quien lo lee está del lado -Y y el borde superior queda lejos de él.
bpy.ops.mesh.primitive_plane_add(size=TAMANO, location=bpy.context.scene.cursor.location,
                                 rotation=(radians(INCLINACION), 0, 0))
plano = bpy.context.active_object
plano.name = NOMBRE
plano.data.name = NOMBRE

mat = bpy.data.materials.new(NOMBRE)
mat.use_nodes = True
nodos = mat.node_tree.nodes
bsdf = nodos.get("Principled BSDF")
tex = nodos.new("ShaderNodeTexImage")
tex.image = bpy.data.images.load(IMAGEN, check_existing=True)
tex.interpolation = "Closest"  # módulos nítidos
mat.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
bsdf.inputs["Roughness"].default_value = 1.0
plano.data.materials.append(mat)

# Muévelo y gíralo hasta el lugar exacto del QR real. La app toma del plano solo su posición y su
# orientación; el tamaño siempre es el estándar (15 cm), aunque el plano quede de otro tamaño.
# Al exportar (File › Export › glTF 2.0): formato glTF Binary (.glb), +Y Up activado,
# y en Include › Data marca Cameras si también usas la cámara "soporte".
print(f'Marcador "{NOMBRE}" creado: {TAMANO * 100:.1f} cm, inclinado {INCLINACION}°')

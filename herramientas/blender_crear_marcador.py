# Crea en Blender el plano "marcador" con la imagen del QR, listo para colocarlo donde irá el
# código impreso. Uso: Blender › pestaña Scripting › Abrir este archivo › cambiar IMAGEN y TAMANO
# › Ejecutar (▶). Después mueve y gira el plano a su lugar real.
#
# IMAGEN: el PNG que descargas en qr.html con "Descargar PNG para Blender" (QR sin margen blanco).
# TAMANO: lado del cuadro del QR en metros (tamaño inicial; qr.html imprime el que quede en el GLB).

import bpy
from math import radians

IMAGEN = r"C:\Users\TU_USUARIO\Downloads\marcador-lugar-historico.png"
TAMANO = 0.18          # metros (18 cm)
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

# Puedes moverlo, girarlo y escalarlo, pero mantenlo cuadrado: qr.html lee el tamaño final del GLB
# e imprime el código exactamente de ese tamaño.
# Al exportar (File › Export › glTF 2.0): formato glTF Binary (.glb), +Y Up activado,
# y en Include › Data marca Cameras si también usas la cámara "soporte".
print(f'Marcador "{NOMBRE}" creado: {TAMANO * 100:.1f} cm, inclinado {INCLINACION}°')

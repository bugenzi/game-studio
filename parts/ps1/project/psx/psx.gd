extends Node
## Gives any scene the PS1 look: `Psx.model("name")` loads a Blender model with PS1 materials, and
## the dither layer sits over the 3D picture and under the HUD (put the HUD on layer 10 or higher).

const SURFACE := preload("res://psx/surface.gdshader")
const SCREEN := preload("res://psx/screen.gdshader")

var _materials := {}
var _film := ShaderMaterial.new()


func _ready() -> void:
	var layer := CanvasLayer.new()
	layer.layer = 1
	var rect := ColorRect.new()
	rect.set_anchors_preset(Control.PRESET_FULL_RECT)
	rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_film.shader = SCREEN
	rect.material = _film
	layer.add_child(rect)
	add_child(layer)


## The look of the whole picture: grain, saturation, vignette.
func film(setting: String, amount: float) -> void:
	_film.set_shader_parameter(setting, amount)


func model(model_name: String) -> Node3D:
	var scene: PackedScene = load("res://models/%s.glb" % model_name)
	var node: Node3D = scene.instantiate()
	apply(node)
	return node


func apply(node: Node) -> void:
	if node is MeshInstance3D:
		var mesh_node: MeshInstance3D = node
		for i in mesh_node.mesh.get_surface_count():
			mesh_node.set_surface_override_material(i, _convert(mesh_node.mesh.surface_get_material(i)))
	for child in node.get_children():
		apply(child)


func surface(color: Color, glow := Color.BLACK, texture: Texture2D = null) -> ShaderMaterial:
	var material := ShaderMaterial.new()
	material.shader = SURFACE
	material.set_shader_parameter("tint", color)
	material.set_shader_parameter("glow", Vector3(glow.r, glow.g, glow.b))
	if texture:
		material.set_shader_parameter("albedo_tex", texture)
	return material


func _convert(source: Material) -> Material:
	if not source is BaseMaterial3D:
		return surface(Color.WHITE)
	if not _materials.has(source):
		var base: BaseMaterial3D = source
		var glow := base.emission * base.emission_energy_multiplier if base.emission_enabled else Color.BLACK
		_materials[source] = surface(base.albedo_color, glow, base.albedo_texture)
	return _materials[source]

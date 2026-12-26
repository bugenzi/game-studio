class_name Field
extends Node3D
## The place in the starter: soft hills, a few rocks and crates, and a lamp 62 metres away.

const LAMP := Vector2(4, -62)  # x and z
const AREA := Rect2(-70, -110, 140, 150)
const CRATES := [Vector2(-3.4, -17), Vector2(6.0, -36)]

var terrain: Terrain
var _hills := FastNoiseLite.new()
var _light := OmniLight3D.new()
var _halo := Sprite3D.new()  # so that you see the lamp from far away
var _solid := StaticBody3D.new()


func _init() -> void:
	_hills.seed = 5
	_hills.frequency = 0.018
	var ground := ShaderMaterial.new()
	ground.shader = preload("res://psx/ground.gdshader")
	terrain = Terrain.new(_shape, AREA, ground)
	for side: Array in [[Vector3(60, 0, 0), Vector3.RIGHT], [Vector3(-60, 0, 0), Vector3.LEFT], [Vector3(0, 0, 25), Vector3.BACK], [Vector3(0, 0, -95), Vector3.FORWARD]]:
		terrain.edge(side[0], side[1])
	add_child(terrain)
	add_child(_solid)
	_sky()
	for at: Vector2 in CRATES:
		_put("crate", at, Vector3(1.3, 1.0, 1.3))
	var random := RandomNumberGenerator.new()
	random.seed = 9
	for i in 26:
		var at := Vector2(random.randf_range(-45, 45), random.randf_range(-90, 12))
		if absf(at.x) > 7.0:
			_put("rock", at, Vector3(1.5, 0.8, 1.2), random.randf() * TAU, random.randf_range(0.6, 1.8))
	_put("lamppost", LAMP, Vector3(0.3, 4.6, 0.3))
	_light.light_color = Color(1.0, 0.74, 0.42)
	_light.omni_range = 17.0
	_light.omni_attenuation = 0.8
	_light.position = Vector3(LAMP.x, height(LAMP.x, LAMP.y) + 4.3, LAMP.y + 0.8)
	add_child(_light)
	var glow := GradientTexture2D.new()
	glow.fill = GradientTexture2D.FILL_RADIAL
	glow.fill_from = Vector2(0.5, 0.5)
	glow.fill_to = Vector2(1.0, 0.5)
	glow.gradient = Gradient.new()
	glow.gradient.offsets = PackedFloat32Array([0.0, 0.12, 1.0])
	glow.gradient.colors = PackedColorArray([Color(1, 0.86, 0.6, 1), Color(1, 0.7, 0.36, 0.42), Color(1, 0.6, 0.25, 0)])
	_halo.texture = glow
	_halo.pixel_size = 0.13
	_halo.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	_halo.position = _light.position
	add_child(_halo)
	shine(1.0)


func height(x: float, z: float) -> float:
	return terrain.height(x, z)


func shine(amount: float) -> void:
	_light.light_energy = 5.0 * sqrt(amount)
	_halo.modulate.a = sqrt(amount)


func _shape(x: float, z: float) -> float:
	var flat := smoothstep(5.0, 20.0, Vector2(x - LAMP.x, z - LAMP.y).length())
	return _hills.get_noise_2d(x, z) * 5.0 * flat * lerpf(0.35, 1.0, smoothstep(3.0, 14.0, absf(x)))


func _put(model: String, at: Vector2, size: Vector3, turn := 0.0, big := 1.0) -> void:
	var node := Psx.model(model)
	node.position = Vector3(at.x, height(at.x, at.y), at.y)
	node.rotation.y = turn
	node.scale = Vector3.ONE * big
	add_child(node)
	var box := BoxShape3D.new()
	box.size = size * big
	var shape := CollisionShape3D.new()
	shape.shape = box
	shape.position = node.position + Vector3.UP * box.size.y * 0.5
	shape.rotation.y = turn
	_solid.add_child(shape)


func _sky() -> void:
	var env := Environment.new()
	env.background_mode = Environment.BG_SKY
	var shader := Shader.new()
	shader.code = """shader_type sky;
void sky() {
	float up = clamp(EYEDIR.y, 0.0, 1.0);
	COLOR = mix(vec3(0.085, 0.105, 0.150), vec3(0.018, 0.026, 0.055), smoothstep(0.0, 0.55, up));
}"""
	var material := ShaderMaterial.new()
	material.shader = shader
	env.sky = Sky.new()
	env.sky.sky_material = material
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.42, 0.48, 0.62)
	env.ambient_light_energy = 0.55
	env.fog_enabled = true
	env.fog_mode = Environment.FOG_MODE_DEPTH
	env.fog_light_color = Color(0.085, 0.105, 0.150)
	env.fog_depth_begin = 15.0
	env.fog_depth_end = 150.0
	env.fog_sky_affect = 0.0
	var world := WorldEnvironment.new()
	world.environment = env
	add_child(world)
	var moon := DirectionalLight3D.new()
	moon.light_color = Color(0.75, 0.84, 1.0)
	moon.light_energy = 1.35
	moon.rotation_degrees = Vector3(-24, -58, 0)
	moon.shadow_enabled = true
	moon.directional_shadow_mode = DirectionalLight3D.SHADOW_ORTHOGONAL
	moon.directional_shadow_max_distance = 48.0
	moon.shadow_normal_bias = 1.2
	add_child(moon)

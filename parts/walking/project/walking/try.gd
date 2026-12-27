extends Node3D
## A bare room to try the walking in: a floor, a box to climb, and you. It is also the example of how a game uses
## the part. The test players in bot.gd walk here, so they work in every game. A player never sees this room.

const BOX := Vector3(-3.4, 0.5, -17)

var player: Walker
var shot := Shot.new()
var sounds := Sounds.new()


func _ready() -> void:
	Controls.bind()
	_block(Vector3(0, -0.5, -20), Vector3(80, 1, 80), Color(0.42, 0.45, 0.42))
	_block(BOX, Vector3(1.3, 1.0, 1.3), Color(0.55, 0.40, 0.25))
	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-40, -50, 0)
	sun.shadow_enabled = true
	add_child(sun)
	var world := WorldEnvironment.new()
	world.environment = Environment.new()
	world.environment.background_mode = Environment.BG_COLOR
	world.environment.background_color = Color(0.62, 0.70, 0.78)
	world.environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	world.environment.ambient_light_color = Color(0.62, 0.70, 0.78)
	world.environment.ambient_light_energy = 0.7
	add_child(world)
	add_child(sounds)
	add_child(shot)
	player = Walker.new(figure())
	player.shot = shot
	player.rotation.y = PI
	player.did.connect(_did)
	player.landed.connect(func(fall: float) -> void: sounds.play("land", -10.0 + minf(fall, 8.0)))
	player.stepped.connect(func(_at: Vector3, pace: float) -> void: sounds.any("step", 6, -12.0 + pace * 1.6))
	add_child(player)
	shot.start(player.position)
	shot.camera.current = true


static func figure() -> Node3D:
	return (load("res://models/figure.glb") as PackedScene).instantiate()


func _did(what: String) -> void:
	match what:
		"jump", "climb", "dive":
			sounds.play(what, -8.0)
		"skid":
			sounds.play("land", -20.0, 0.15)
		"stand", "crouch", "prone":
			sounds.any("cloth", 2, -12.0)


func _input(event: InputEvent) -> void:
	shot.mouse(event, player.aiming)


func _physics_process(delta: float) -> void:
	shot.stick(delta)
	if Input.is_action_just_pressed("view"):
		shot.first = not shot.first
		player.person.ghost(shot.first)
	player.tick(delta)


func _process(delta: float) -> void:
	shot.follow(delta, player)


func _block(at: Vector3, size: Vector3, color: Color) -> void:
	var body := StaticBody3D.new()
	body.position = at
	var shape := CollisionShape3D.new()
	shape.shape = BoxShape3D.new()
	(shape.shape as BoxShape3D).size = size
	body.add_child(shape)
	var picture := MeshInstance3D.new()
	picture.mesh = BoxMesh.new()
	(picture.mesh as BoxMesh).size = size
	picture.material_override = StandardMaterial3D.new()
	(picture.material_override as StandardMaterial3D).albedo_color = color
	body.add_child(picture)
	add_child(body)

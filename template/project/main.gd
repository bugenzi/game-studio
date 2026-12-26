extends Node3D
## The starter: a field at night, one lamp, and a light that runs out. It is here so that a new game walks,
## looks and sounds like something from the first minute. Everything in this file and in field.gd is meant to
## be replaced. What is in kit/, psx/ and studio/ stays.

enum { TITLE, PLAY, WON, LOST }

var state := TITLE
var player: Walker
var field: Field
var shot := Shot.new()
var hud := Hud.new()
var sounds := Sounds.new()
var left := 1.0  # how much light the lamp still has, from 1 to 0
var _clock := 0.0


func _ready() -> void:
	Controls.bind()
	Psx.film("saturation", 0.9)
	Psx.film("grain", 0.045)
	Psx.film("vignette", 0.3)
	for node: Node in [hud, sounds, shot]:
		add_child(node)
	shot.camera.current = true
	_begin()
	state = TITLE
	hud.title.text = str(ProjectSettings.get_setting("application/config/name"))
	hud.hint.text = "Click, or press Space"


func _begin() -> void:
	for node: Node in [field, player]:
		if is_instance_valid(node):
			node.queue_free()
	field = Field.new()
	add_child(field)
	player = Walker.new("figure")
	player.ground = field.height
	player.shot = shot
	player.position = Vector3(0, field.height(0, 0) + 0.02, 0)
	player.rotation.y = PI
	player.did.connect(_did)
	player.landed.connect(func(fall: float) -> void: sounds.play("land", -10.0 + minf(fall, 8.0)))
	player.stepped.connect(func(_at: Vector3, pace: float) -> void: sounds.any("step", 6, -12.0 + pace * 1.6 - (6.0 if player.stance == Walker.CROUCH else 0.0)))
	add_child(player)
	shot.start(player.position)
	sounds.loop("wind", -10.0)
	hud.clear()
	hud.fade(0.0)
	left = 1.0
	_clock = 0.0
	state = PLAY


func _did(what: String) -> void:
	match what:
		"jump", "climb", "dive":
			sounds.play(what, -8.0)
		"skid":
			sounds.play("land", -20.0, 0.15)
		"stand", "crouch", "prone":
			sounds.any("cloth", 2, -12.0)


func _input(event: InputEvent) -> void:
	if Studio.is_bot():
		return
	if event is InputEventMouseButton and event.is_pressed() and Input.mouse_mode != Input.MOUSE_MODE_CAPTURED:
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	elif event is InputEventMouseMotion and state == PLAY:
		# Some browsers refuse to hand over the mouse. Then moving it over the game still turns you, only faster.
		var slow := (0.0011 if player.aiming else 0.0022) * (1.0 if Input.mouse_mode == Input.MOUSE_MODE_CAPTURED else 2.0)
		var move: Vector2 = (event as InputEventMouseMotion).relative
		shot.look(move.x * slow, -move.y * slow)
	elif event.is_action_pressed("ui_cancel"):
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE


func _physics_process(delta: float) -> void:
	_clock += delta
	if state != PLAY:
		if _clock > 0.6 and (Input.is_action_just_pressed("jump") or Input.is_action_just_pressed("use")):
			_begin()
			hud.speech.text = "Walk to the light."
		return
	var turn := Input.get_vector("look_left", "look_right", "look_up", "look_down", 0.2)
	if turn:
		shot.look(turn.x * delta * 2.4, -turn.y * delta * 1.6)
	if Input.is_action_just_pressed("view"):
		shot.first = not shot.first
		player.person.ghost(shot.first)
	player.tick(delta)
	if _clock > 5.0:
		hud.speech.text = ""
	left = 1.0 - _clock / Tuning.value("light_lasts", 90.0)
	field.shine(clampf(left, 0.0, 1.0))
	if Vector2(player.position.x - Field.LAMP.x, player.position.z - Field.LAMP.y).length() < 2.6:
		_end(WON, "You are there.")
	elif left <= 0.0:
		_end(LOST, "The light went out.")


func _process(delta: float) -> void:
	if state != PLAY:
		shot.yaw += delta * 0.03
	shot.follow(delta, player)


func _end(how: int, line: String) -> void:
	state = how
	_clock = 0.0
	hud.title.text = line
	hud.speech.text = ""
	hud.hint.text = "Space to begin again"
	Studio.finish("won" if how == WON else "lost")

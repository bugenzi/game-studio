class_name Shot
extends Node3D
## The camera. It stays low, far behind and level with the horizon, so the figure is small and the world is
## not. It comes closer when you go down, and over the shoulder when you aim. `first` looks through your eyes.
## Each frame below is one thing to change for a game: distance, height, to the side, field of view.

const FAR := Vector4(7.4, 1.35, 0.9, 40.0)
const RUNNING := Vector4(8.2, 1.18, 0.7, 45.0)
const LOW := Vector4(5.9, 0.98, 0.8, 40.0)
const LYING := Vector4(4.9, 0.62, 0.7, 40.0)
const AIMING := Vector4(3.3, 1.58, 0.95, 34.0)
const NEAR_TIP := 0.35  # never closer to the ground than this

var camera := Camera3D.new()
var yaw := 0.0
var pitch := 0.03
var reveal := 0.0  # 1 is a long first look at the place, 0 is normal
var first := false
var _eye := 1.62
var _pivot := Vector3.ZERO
var _frame := FAR
var _pull := FAR.x
var _idle := 0.0
var _time := 0.0
var _shake := 0.0
var _kick := Vector2.ZERO  # the picture jumps, like when a gun goes off: up, and to the side
var _kick_way := Vector2.ZERO
var _punch := 0.0
var _sink := 0.0  # how far a landing pushes you down
var _sink_way := 0.0


func _init() -> void:
	add_child(camera)
	camera.near = 0.08
	camera.far = 700.0


## The same for the mouse, the right stick, the arrow keys and the bots.
func look(right: float, up: float) -> void:
	yaw = wrapf(yaw - right, -PI, PI)
	pitch = clampf(pitch + up, -0.95, 0.6)
	_idle = 0.0


## Give it every event from _input. Browsers hand the mouse over only after a click, and some never do: then moving
## it over the game still turns you, only faster.
func mouse(event: InputEvent, aiming := false) -> void:
	if Studio.is_bot():
		return
	if event is InputEventMouseButton and event.is_pressed() and Input.mouse_mode != Input.MOUSE_MODE_CAPTURED:
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	elif event is InputEventMouseMotion:
		var slow := (0.0011 if aiming else 0.0022) * (1.0 if Input.mouse_mode == Input.MOUSE_MODE_CAPTURED else 2.0)
		var move: Vector2 = (event as InputEventMouseMotion).relative
		look(move.x * slow, -move.y * slow)
	elif event.is_action_pressed("ui_cancel"):
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE


## The right stick and the arrow keys, once per physics frame.
func stick(delta: float) -> void:
	var turn := Input.get_vector("look_left", "look_right", "look_up", "look_down", 0.2)
	if turn:
		look(turn.x * delta * 2.4, -turn.y * delta * 1.6)


func shake(amount: float) -> void:
	_shake = maxf(_shake, amount)


## Throws your view up. Most of it comes back by itself, a little stays.
func recoil(up: float) -> void:
	_kick_way += Vector2(up, randf_range(-0.35, 0.35) * up) * 26.0
	pitch = clampf(pitch + up * 0.22, -0.95, 0.6)
	_punch = 1.0


func sink(hard: float) -> void:
	_sink_way -= hard


func forward() -> Vector3:
	return -camera.global_basis.z


## A fixed picture, for a scene that you only watch.
func cut(at: Vector3, to: Vector3, fov: float) -> void:
	camera.position = at
	camera.look_at(to)
	camera.fov = fov


func start(at: Vector3, turn := 0.0) -> void:
	yaw = turn
	pitch = 0.03
	_frame = FAR
	_pull = FAR.x
	_pivot = at + Vector3.UP * FAR.y


func follow(delta: float, walker: Walker) -> void:
	_time += delta
	_idle += delta
	_shake = maxf(0.0, _shake - delta * 1.6)
	_springs(delta)
	reveal = maxf(0.0, reveal - delta / (5.5 if walker.speed() < 1.0 else 3.0))
	_eye = lerpf(_eye, [1.62, 1.02, 0.36][walker.stance], 1.0 - exp(-delta * 9.0))
	if first and reveal <= 0.0:
		_through_eyes(walker)
		return
	var goal := FAR
	if walker.aiming:
		goal = AIMING
		goal.y = [AIMING.y, 1.12, 0.55][walker.stance]
	elif walker.stance == Walker.PRONE:
		goal = LYING
	elif walker.stance == Walker.CROUCH:
		goal = LOW
	elif walker.speed() > 4.6:
		goal = RUNNING
	_frame = _frame.lerp(goal, 1.0 - exp(-delta * (9.0 if walker.aiming else 3.0)))
	# If you only use the keys, the camera drifts round behind you by itself.
	if _idle > 1.4 and walker.speed() > 1.0 and not walker.aiming:
		var off := wrapf(walker.rotation.y + PI - yaw, -PI, PI)
		if absf(off) < 2.4:
			yaw += off * delta * 0.7
	var far := smoothstep(0.0, 1.0, reveal)
	var to := walker.global_position + Vector3.UP * (_frame.y - 0.35 * far)
	_pivot.x = lerpf(_pivot.x, to.x, 1.0 - exp(-delta * 9.0))
	_pivot.z = lerpf(_pivot.z, to.z, 1.0 - exp(-delta * 9.0))
	_pivot.y = lerpf(_pivot.y, to.y, 1.0 - exp(-delta * 6.0))
	var sway := 0.0022 + walker.speed() * 0.0007
	var turn := Basis.from_euler(Vector3(pitch + _kick.x * 0.55 + sin(_time * 1.1) * sway + _shake * 0.012 * sin(_time * 61.0), yaw + _kick.y * 0.55 + sin(_time * 0.83) * sway, sin(_time * 0.6) * sway * 0.6 + _shake * 0.05 * sin(_time * 47.0)))
	var side := _pivot + turn * Vector3(_frame.z + far * 2.6, 0, 0)
	var back := turn * Vector3(0, 0, 1)
	var want := _frame.x + far * 15.0
	var hit := _ray(_pivot, side + back * want, walker)
	var reach := want
	if hit:
		reach = maxf(0.7, _pivot.distance_to(hit.position) - 0.35)
	_pull = reach if reach < _pull else lerpf(_pull, reach, 1.0 - exp(-delta * 3.5))
	var at := _pivot.lerp(side, clampf(_pull / want, 0.0, 1.0)) + back * _pull
	at.y = maxf(at.y + _sink * 0.6 - walker.person.dip * 0.35, walker.height_at(at.x, at.z) + NEAR_TIP)
	at += back * _punch * _punch * 0.22
	camera.global_transform = Transform3D(turn, at)
	camera.fov = _frame.w - far * 13.0 + _punch * _punch * 2.5


func _through_eyes(walker: Walker) -> void:
	var person := walker.person
	var pace := minf(1.0, walker.speed() / 4.0) if walker.is_on_floor() else 0.0
	var over := sin(person.phase * TAU)  # which foot you stand on
	var roll := over * 0.010 * pace - person.drive.x * 0.030 + _shake * 0.05 * sin(_time * 47.0)
	var turn := Basis.from_euler(Vector3(pitch + _kick.x - person.dip * 0.10 - person.drive.y * 0.014, yaw + _kick.y, roll))
	var at := walker.global_position + Vector3(-sin(yaw), 0, -cos(yaw)) * 0.14 + turn * Vector3(-over * 0.020 * pace, 0, _punch * _punch * 0.05)
	at.y = maxf(at.y + _eye + _sink - person.dip * 0.8, walker.height_at(at.x, at.z) + 0.22)
	camera.global_transform = Transform3D(turn, at)
	camera.fov = lerpf(camera.fov, (44.0 if walker.aiming else 62.0) + _punch * _punch * 4.0, 0.2)
	_pivot = walker.global_position + Vector3.UP * _frame.y


func _springs(delta: float) -> void:
	delta = minf(delta, 0.033)
	_kick_way += (-_kick * 210.0 - _kick_way * 19.0) * delta
	_kick += _kick_way * delta
	_sink_way += (-_sink * 120.0 - _sink_way * 15.0) * delta
	_sink = clampf(_sink + _sink_way * delta, -0.4, 0.15)
	_punch = maxf(0.0, _punch - delta * 5.0)


func _ray(from: Vector3, to: Vector3, walker: Walker) -> Dictionary:
	return get_world_3d().direct_space_state.intersect_ray(PhysicsRayQueryParameters3D.create(from, to, 1, [walker.get_rid()]))

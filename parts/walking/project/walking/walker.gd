class_name Walker
extends CharacterBody3D
## The one you play, seen from behind or through its eyes. Stands, crouches, crawls, runs, sprints, jumps,
## climbs and dives, with weight: it takes a step to get going and a step to stop. It knows nothing about the
## game around it. The game sets `ground` and `shot`, changes `slow` and `can_sprint`, and answers the signals
## with sounds, dust and tracks.

signal stepped(at: Vector3, pace: float)  # a foot has just touched the ground
signal landed(fall: float)  # metres per second
signal did(what: String)  # stand, crouch, prone, jump, climb, dive, skid, winded

enum { STAND, CROUCH, PRONE }

const TALL := [1.78, 1.12, 0.6]  # standing, crouching and lying down, for a person whose hips are 0.95 m high

var ground := Callable()  # (x, z) -> height. Leave it out when the ground is flat and at 0
var shot: Shot
var slow := 1.0  # below 1 in deep snow, in water, with something heavy
var can_sprint := true
var lungs := 6.0  # seconds you can sprint. 0 is forever
var jump := 4.7  # metres per second, straight up
var gravity := 13.0
var stance := STAND
var aiming := false
var winded := false  # you ran until nothing was left, and can't sprint until you have your breath back
var person: Person
var _shape := CollisionShape3D.new()
var _capsule := CapsuleShape3D.new()
var _tall := 1.78
var _squash := 0.0
var _airborne := 0.0
var _diving := false
var _slide := 0.0
var _climb := -1.0
var _climb_time := 1.0
var _from := Vector3.ZERO
var _to := Vector3.ZERO
var _held := 0.0
var _was := Vector3.ZERO
var _drive := Vector2.ZERO
var _skid := 0.0
var _push := Vector3.ZERO


func _init(model: Node3D, gait := "person") -> void:
	person = Person.new(model, gait)
	collision_layer = 2
	collision_mask = 1
	floor_max_angle = deg_to_rad(50.0)
	floor_snap_length = 0.35
	_capsule.radius = 0.3 * person.size
	_shape.shape = _capsule
	add_child(_shape)
	add_child(person)
	_fit(TALL[STAND] * person.size)


func speed() -> float:
	return Vector2(velocity.x, velocity.z).length()


func chest() -> Vector3:
	return global_position + Vector3.UP * _tall * 0.75


## A push from outside: a blow, a gun going off, a wave.
func shove(way: Vector3) -> void:
	_push = way


func height_at(x: float, z: float) -> float:
	return float(ground.call(x, z)) if ground.is_valid() else 0.0


func go(next: int) -> void:
	if next == stance or not _room_for(next):
		return
	stance = next
	did.emit(["stand", "crouch", "prone"][next])


## Call this from _physics_process while the player is in control.
func tick(delta: float) -> void:
	person.ground = ground
	if _climb >= 0.0:
		_climbing(delta)
		return
	var stick := Controls.stick()
	var way := Vector3(stick.x, 0, stick.y).rotated(Vector3.UP, shot.yaw)
	var on_floor := is_on_floor()
	aiming = Input.is_action_pressed("aim") and on_floor and not _diving
	var sprint := Input.is_action_pressed("sprint") and way.length() > 0.5 and not aiming and stance != PRONE and can_sprint and not winded
	if sprint and stance == CROUCH:
		go(STAND)
	_buttons(delta, way, on_floor)

	# How fast you would like to go, and what the ground makes of it.
	var run := Tuning.value("player_speed", 3.8)
	var top: float = [run * (1.6 if sprint and stance == STAND else 1.0), run * 0.5, run * 0.2][stance] * slow
	if aiming:
		top = minf(top, run * 0.45)
	if winded:
		top *= 0.85
	if on_floor and way.length() > 0.1:
		var normal := get_floor_normal()
		var uphill := -(normal.x * way.x + normal.z * way.z) / maxf(0.2, normal.y) / way.length()
		top *= clampf(1.0 - uphill * 0.9, 0.45, 1.12)
	var flat := Vector3(velocity.x, 0, velocity.z)
	var goal := way * top
	var grip := 7.5 if goal.length() > flat.length() else 9.5
	if aiming or stance != STAND:
		grip = 11.0
	elif sprint:
		grip = 5.5
	if not on_floor:
		grip = 1.6
		goal = flat if way.length() < 0.1 else goal
	if _slide > 0.0:  # after a dive you skid on your belly
		_slide -= delta
		grip = 7.0
		goal = Vector3.ZERO
	flat = flat.move_toward(goal, grip * delta)
	velocity.x = flat.x + _push.x
	velocity.z = flat.z + _push.z
	velocity.y = -0.5 if on_floor and velocity.y <= 0.0 else velocity.y - gravity * delta
	var falling := -velocity.y
	move_and_slide()
	velocity.x -= _push.x
	velocity.z -= _push.z
	_push = _push.move_toward(Vector3.ZERO, delta * 15.0)
	if is_on_floor():
		if _airborne > 0.12:
			_down(falling)
		_airborne = 0.0
	else:
		_airborne += delta

	_lean(delta, flat, goal)
	_turn(delta, flat)
	_fit(move_toward(_tall, TALL[stance] * person.size, delta * 5.0))
	_squash = maxf(0.0, _squash - delta * 2.6)
	_breathe(delta, sprint and flat.length() > 2.0, flat.length() < 0.4 or stance != STAND)
	_body(delta, flat)


func _fit(tall: float) -> void:
	_tall = tall
	_capsule.height = maxf(0.6, tall)
	_shape.position.y = _capsule.height * 0.5


func _room_for(next: int) -> bool:
	var more: float = TALL[next] * person.size - _tall
	return more <= 0.0 or not test_move(global_transform.translated(Vector3.UP * 0.05), Vector3.UP * more)


func _breathe(delta: float, running: bool, resting: bool) -> void:
	if lungs <= 0.0:
		return
	person.tired = clampf(person.tired + delta / lungs * (1.0 if running else (-1.0 if resting else -0.5)), 0.0, 1.0)
	if person.tired >= 1.0 and not winded:
		winded = true
		did.emit("winded")
	elif winded and person.tired < 0.5:
		winded = false


## Speeding up, braking and turning push the body around. That push is what you see as weight.
func _lean(delta: float, flat: Vector3, goal: Vector3) -> void:
	var push := ((flat - _was) / maxf(delta, 0.001)).rotated(Vector3.UP, -rotation.y)
	_was = flat
	var want := Vector2(push.x, push.z) / 8.0
	_drive = _drive.lerp(want.limit_length(1.0) if is_on_floor() else Vector2.ZERO, 1.0 - exp(-delta * 7.0))
	person.drive = _drive
	_skid = maxf(0.0, _skid - delta)
	if is_on_floor() and stance == STAND and _skid <= 0.0 and flat.length() > 3.6 and goal.dot(flat) < flat.length():
		_skid = 0.5
		did.emit("skid")


func _buttons(delta: float, way: Vector3, on_floor: bool) -> void:
	if Input.is_action_pressed("crouch"):  # a tap crouches, holding it lies down
		_held += delta
		if _held > 0.35 and _held - delta <= 0.35 and stance != PRONE:
			go(PRONE)
	elif _held > 0.0:
		if _held <= 0.35:
			go(STAND if stance == CROUCH else CROUCH)
		_held = 0.0
	if Input.is_action_just_pressed("prone"):
		if stance == PRONE:
			go(CROUCH)
		elif on_floor and speed() > 4.4:
			_diving = true
			stance = PRONE
			velocity = velocity.normalized() * (speed() + 0.7) + Vector3.UP * 2.7
			did.emit("dive")
		else:
			go(PRONE)
	if Input.is_action_just_pressed("jump") and on_floor:
		if stance == PRONE:
			go(CROUCH)
		elif not _ledge(way) and _room_for(STAND):
			stance = STAND
			velocity.y = jump
			_squash = 0.0
			did.emit("jump")


## Something in front of you between knee and head height: put your hands on it and go up.
func _ledge(way: Vector3) -> bool:
	var ahead := way.normalized() if way.length() > 0.2 else Vector3(sin(rotation.y), 0, cos(rotation.y))
	var space := get_world_3d().direct_space_state
	var hit := {}
	for up: float in [0.45, 0.9, 1.4]:
		hit = space.intersect_ray(PhysicsRayQueryParameters3D.create(position + Vector3.UP * up, position + Vector3.UP * up + ahead * 1.15, 1))
		if hit and absf(hit.normal.y) < 0.5:
			break
		hit = {}
	if not hit:
		return false
	var over: Vector3 = hit.position + ahead * 0.42
	var top := space.intersect_ray(PhysicsRayQueryParameters3D.create(Vector3(over.x, position.y + 2.3, over.z), Vector3(over.x, position.y + 0.2, over.z), 1))
	if not top or top.normal.y < 0.7:
		return false
	var rise: float = top.position.y - position.y
	if rise < 0.4 or rise > 1.9:
		return false
	if space.intersect_ray(PhysicsRayQueryParameters3D.create(top.position + Vector3.UP * 0.1, top.position + Vector3.UP * 1.15, 1)):
		return false
	_from = position
	_to = top.position
	_climb = 0.0
	_climb_time = 0.38 + rise * 0.26
	rotation.y = atan2(ahead.x, ahead.z)
	velocity = Vector3.ZERO
	stance = STAND
	did.emit("climb")
	return true


func _climbing(delta: float) -> void:
	_climb += delta / _climb_time
	var t := minf(1.0, _climb)
	var up := smoothstep(0.0, 0.72, t)
	var over := smoothstep(0.45, 1.0, t)
	position = Vector3(lerpf(_from.x, _to.x, over), lerpf(_from.y, _to.y + 0.03, up), lerpf(_from.z, _to.z, over))
	person.climb(delta, t)
	if t >= 1.0:
		_climb = -1.0
		if not _room_for(STAND):
			stance = CROUCH
		velocity = Vector3(sin(rotation.y), 0, cos(rotation.y)) * 1.4


func _down(falling: float) -> void:
	_squash = clampf(falling / 9.0, 0.15, 1.0)
	if _diving:
		_diving = false
		_slide = 0.55
	shot.sink(falling * 0.075)
	if falling > 5.0:
		shot.shake(falling * 0.05)
	landed.emit(falling)


func _turn(delta: float, flat: Vector3) -> void:
	if aiming or shot.first:
		rotation.y = lerp_angle(rotation.y, shot.yaw + PI, 1.0 - exp(-delta * 16.0))
	elif flat.length() > 0.25 and is_on_floor():
		var rate: float = [7.5, 6.5, 2.6][stance]
		if flat.length() > 4.4:
			rate = 4.2
		rotation.y = lerp_angle(rotation.y, atan2(flat.x, flat.z), 1.0 - exp(-delta * rate))


## Chooses the movement that fits what the physics just did.
func _body(delta: float, flat: Vector3) -> void:
	var local := flat.rotated(Vector3.UP, -rotation.y)
	var pace := flat.length()
	var way := Vector2(local.x, local.z) / maxf(pace, 0.01)
	var ahead := Vector3(sin(rotation.y), 0, cos(rotation.y)) * 0.7
	var hill := 0.0
	if position.y < height_at(position.x, position.z) + 0.2:
		hill = atan2(height_at(position.x + ahead.x, position.z + ahead.z) - height_at(position.x - ahead.x, position.z - ahead.z), 1.4)
	person.planted = ""
	if not is_on_floor() and _airborne > 0.06:
		person.air(delta, velocity.y / jump, _diving)
	elif stance == PRONE:
		person.crawl(delta, pace if _slide <= 0.0 else 0.0, -hill, -shot.pitch if aiming else 0.0)
	else:
		person.walk(delta, pace, way, 1.0 if stance == CROUCH else 0.0, hill, _squash)
	if is_on_floor() and person.planted:
		var side := 1.0 if person.planted == "l" else -1.0
		stepped.emit(position + Vector3(ahead.z, 0, -ahead.x) * 0.14 * side + ahead * minf(0.6, pace * 0.14), pace)

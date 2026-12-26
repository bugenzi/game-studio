class_name Person
extends Node3D
## A body with joints. Feet are put on the ground and the knees and ankles are solved from there, so nothing slides,
## also when the hips sway, drop and lean. Every other joint has a goal and moves towards it, which is what
## makes one stance flow into the next. The model needs the joints below: see art/figure.py.

const JOINTS := ["body", "head", "arm_l", "arm_r", "fore_l", "fore_r", "leg_l", "leg_r", "shin_l", "shin_r", "foot_l", "foot_r"]
const HIP := 0.95
const THIGH := 0.42
const SHIN := 0.45  # knee to ankle
const ANKLE := 0.08  # ankle to sole

var ground := Callable()  # (x, z) -> height of the ground
var phase := randf()
var stride := 1.0  # below 1 for small steps, like in a long skirt
var hold := {}  # joints that something else is in charge of right now, like the arm with the gun
var drive := Vector2.ZERO  # how hard you speed up: x sideways, y forward. The body leans into it.
var tired := 0.0  # 0 is calm, 1 is out of breath
var carry := 0.0  # 1 when the right hand has something heavy in it
var jolt := 0.0  # a blow from the front, like a gun going off
var dip := 0.0  # how deep the last step sank, for the camera
var haste := 1.0  # above 1 the held joints move faster, for a strike
var planted := ""  # the foot that touched the ground in this frame
var _joints := {}
var _rest := {}
var _now := {}
var _goal := {}
var _feet := {}  # where a foot has to be: place of the ankle and how the foot is tipped
var _rig := Node3D.new()
var _bag: Node3D
var _bag_at := Vector3.ZERO
var _bag_way := Vector3.ZERO
var _bag_rest := Vector3.ZERO
var _hip := HIP
var _hip_goal := HIP
var _turn := Vector3.ZERO  # the hips: tipped forward, turned, dropped to one side
var _turn_goal := Vector3.ZERO
var _shift := 0.0
var _shift_goal := 0.0


func _init(model_name: String) -> void:
	add_child(_rig)
	var model := Psx.model(model_name)
	_rig.add_child(model)
	for joint: String in JOINTS:
		var node: Node3D = model.find_child(joint, true, false)
		if node:
			_joints[joint] = node
			_rest[joint] = node.basis
			_now[joint] = Vector3.ZERO
			_goal[joint] = Vector3.ZERO
	_bag = model.find_child("bag", true, false)
	if _bag:
		_bag_rest = _bag.position


## Only the shadow stays, for when you look through its eyes.
func ghost(on: bool) -> void:
	for node: Node in find_children("*", "GeometryInstance3D", true, false):
		(node as GeometryInstance3D).cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_SHADOWS_ONLY if on else GeometryInstance3D.SHADOW_CASTING_SETTING_ON


func hand() -> Node3D:
	return _joints["fore_r"]


## Angles in radians: x swings forward (minus) or back (plus), y turns, z lifts sideways.
func aim(joint: String, x: float, y := 0.0, z := 0.0) -> void:
	_goal[joint] = Vector3(x, y, z)
	if joint.begins_with("leg"):
		_feet.erase(joint.right(1))
		_goal["foot_" + joint.right(1)] = Vector3(0.5, 0, 0)  # in the air the toes hang


## A blow that a joint takes at once and then recovers from.
func jerk(joint: String, by: Vector3) -> void:
	if _now.has(joint):
		_now[joint] += by


func _hips(height: float, forward := 0.0, yaw := 0.0, roll := 0.0, side := 0.0) -> void:
	_hip_goal = height
	_turn_goal = Vector3(forward, yaw, roll)
	_shift_goal = side


func _apply(delta: float, speed := 14.0) -> void:
	_hip = lerpf(_hip, _hip_goal, 1.0 - exp(-delta * speed * 1.3))
	_turn = _turn.lerp(_turn_goal, 1.0 - exp(-delta * speed * 0.9))
	_shift = lerpf(_shift, _shift_goal, 1.0 - exp(-delta * speed))
	jolt = lerpf(jolt, 0.0, 1.0 - exp(-delta * 9.0))
	_rig.basis = Basis(Vector3.RIGHT, _turn.x - jolt * 0.10) * Basis(Vector3.BACK, _turn.z) * Basis(Vector3.UP, _turn.y)
	_rig.position = Vector3(_shift, _hip, -jolt * 0.07) - _rig.basis * Vector3(0, HIP, 0)
	for side: String in _feet:
		_solve(side)
	var some := 1.0 - exp(-delta * speed)
	var held := 1.0 - exp(-delta * speed * haste)
	var most := 1.0 - exp(-delta * 42.0)
	for joint: String in _joints:
		var now: Vector3 = _now[joint]
		var to: Vector3 = hold.get(joint, _goal[joint])
		if joint == "body":
			if hold.has(joint):  # aim with the shoulders, whatever the hips do
				to -= _turn
			to.x -= jolt * 0.22
		elif joint == "head":
			to.x += jolt * 0.12
		var rate := most if joint.get_slice("_", 0) in ["leg", "shin", "foot"] else (held if hold.has(joint) else some)
		now = now.lerp(to, rate)
		_now[joint] = now
		(_joints[joint] as Node3D).basis = Basis(Vector3.UP, now.y) * Basis(Vector3.RIGHT, now.x) * Basis(Vector3.BACK, now.z) * (_rest[joint] as Basis)
	if _bag:
		_swing_bag(minf(delta, 0.033))


## The backpack is heavy and tied on loosely: it comes up late and comes down late.
func _swing_bag(delta: float) -> void:
	var at := Vector3(_shift + _turn.z * 0.4, _hip, _turn.x * 0.5)
	if _bag_at.distance_to(at) > 0.5:
		_bag_at = at
	_bag_way += ((at - _bag_at) * 190.0 - _bag_way * 13.0) * delta
	_bag_at += _bag_way * delta
	var late := (_bag_at - at).limit_length(0.05)
	_bag.position = _bag_rest + Vector3(late.x * 0.6, clampf(late.y, -0.03, 0.045), 0)
	_bag.rotation = Vector3(late.y * 3.2 - late.z * 2.0, 0, -late.x * 3.5)


## Puts one foot at (x sideways, y up, z forward) from the point on the ground under the hips.
## tip above 0 stands on the toes with the heel up, below 0 on the heel with the toes up.
func _foot(side: String, x: float, y: float, z: float, tip := 0.0) -> void:
	var ankle := Vector3(0, ANKLE * cos(tip), 0)
	if tip > 0.0:
		ankle += Vector3(0, 0.12 * sin(tip), 0.12 - 0.12 * cos(tip) + ANKLE * sin(tip))
	else:
		ankle += Vector3(0, -0.06 * sin(tip), ANKLE * sin(tip))
	_feet[side] = [Vector3((0.10 if side == "l" else -0.10) + x, y, z) + ankle, tip]


## Hip, knee and ankle for a foot that has to be somewhere, whatever the hips are doing.
func _solve(side: String) -> void:
	var leg: Node3D = _joints.get("leg_" + side)
	if not leg:
		return
	var to: Vector3 = _rig.transform.affine_inverse() * (_feet[side][0] as Vector3) - leg.position
	var far := clampf(to.length(), 0.30, THIGH + SHIN - 0.003)
	to = to.normalized() * far
	var knee := acos(clampf((far * far - THIGH * THIGH - SHIN * SHIN) / (2.0 * THIGH * SHIN), -1.0, 1.0))
	var down := THIGH + SHIN * cos(knee)
	var out := asin(clampf(to.x / down, -0.7, 0.7))
	var swing := wrapf(atan2(to.z, to.y) - atan2(-SHIN * sin(knee), -down * cos(out)), -PI, PI)
	_goal["leg_" + side] = Vector3(swing, 0, out)
	_goal["shin_" + side] = Vector3(knee, 0, 0)
	_goal["foot_" + side] = Vector3(clampf(float(_feet[side][1]) - swing - knee - _turn.x, -0.75, 1.0), -_turn.y, -out - _turn.z)


func _ground_under(x: float, z: float) -> float:
	if not ground.is_valid():
		return 0.0
	var at := global_transform * Vector3(x, 0, z)
	return clampf(float(ground.call(at.x, at.z)) - global_position.y, -0.35, 0.35)


## Both feet for this moment of the step. way is where we go, seen from the body: x right, y forward.
## The left foot lands at phase 0 and the right one at 0.5.
func _step(delta: float, speed: float, way: Vector2, low: float, lift: float) -> float:
	var part := clampf(speed / 5.8, 0.0, 1.0)
	var length := lerpf(0.95, 3.4, pow(part, 1.15)) * (0.72 if low > 0.2 else 1.0) * stride
	var duty := lerpf(0.62, 0.30, part)
	var before := phase
	phase = fposmod(phase + speed / length * delta, 1.0)
	planted = ""
	if speed > 0.3:
		planted = "l" if phase < before else ("r" if before < 0.5 and phase >= 0.5 else "")
	var reach := length * duty * 0.5
	var under := lerpf(0.0, 0.30, part) * reach  # the faster you go, the more a foot lands under you
	var going := smoothstep(0.05, 0.6, speed)
	for foot: Array in [["l", 0.0, 0.10], ["r", 0.5, -0.10]]:
		var side: String = foot[0]
		var t := fposmod(phase + float(foot[1]), 1.0)
		var along := 0.0
		var up := 0.0
		var tip := 0.0
		if t < duty:  # on the ground: heel first, flat, then off the toes
			var u := t / duty
			along = lerpf(reach, -reach, u) - under
			tip = -0.32 * (1.0 - smoothstep(0.0, 0.18, u)) + lerpf(0.55, 0.8, part) * smoothstep(0.55, 1.0, u)
		else:  # in the air: the heel comes up behind, the knee goes first, the toes lift before the landing
			var u := (t - duty) / (1.0 - duty)
			along = lerpf(-reach, reach, u * u * (3.0 - 2.0 * u)) - under
			up = sin(pow(u, 0.75) * PI) * lift * lerpf(0.6, 1.9, part)
			tip = lerpf(lerpf(0.55, 0.8, part), -0.32, smoothstep(0.0, 0.85, u))
		var still := (0.09 if side == "l" else -0.07) * (2.6 if low > 0.2 else 1.0)
		var x := along * way.x * 0.8 * going - float(foot[2]) * 0.35 * part  # at speed the feet land under you
		var z := lerpf(still, along * way.y, going)
		_foot(side, x, up * going + _ground_under(x + float(foot[2]), z), z, tip * going * clampf(absf(way.y) * 1.4, 0.3, 1.0) * (1.0 if way.y > -0.3 else -0.6))
	return part


## Standing, walking, running. low is 0 upright and 1 in a crouch, slope is the hill ahead.
func walk(delta: float, speed: float, way := Vector2(0, 1), low := 0.0, slope := 0.0, squash := 0.0) -> void:
	var part := _step(delta, speed, way, low, 0.13)
	var going := smoothstep(0.1, 1.2, speed)
	var now := Time.get_ticks_msec() * 0.001
	var fore := cos(phase * TAU)  # 1 when the left foot is in front
	var over := sin((phase - 0.02) * TAU)  # 1 when you stand on the left foot
	# Walking you rise over the standing leg. Running you sink into it.
	var late := lerpf(0.0, 0.17, smoothstep(0.25, 0.6, part))
	var sink := cos((phase - late) * TAU * 2.0)
	dip = sink * lerpf(0.024, 0.045, part) * going
	var breath := sin(now * lerpf(1.9, 5.2, tired)) * lerpf(0.016, 0.055, tired) * (1.0 - going * 0.6)
	var idle := sin(now * 0.62) * (1.0 - going)
	var lean := 0.04 + part * 0.29 + low * 0.62 + slope * 0.35 + squash * 0.5 + drive.y * 0.16
	var yaw := -fore * lerpf(0.10, 0.17, part) * going
	var roll := over * lerpf(0.075, 0.05, part) * going + idle * 0.022
	_hips(HIP - 0.026 - 0.085 * part - dip - low * 0.36 - squash * 0.34 - absf(drive.y) * 0.03,
		drive.y * 0.10 + part * 0.05, yaw, roll - drive.x * 0.16, over * lerpf(0.042, 0.022, part) * going + idle * 0.025)
	# The shoulders go against the hips, and the top of the body hangs over the foot you stand on.
	var twist := fore * lerpf(0.13, 0.26, part) * going
	aim("body", lean + breath + sink * lerpf(0.02, 0.055, part) * going, twist - yaw, -roll * 1.5 - over * 0.03 * going)
	aim("head", -lean * 0.80 - drive.y * 0.08 - breath * 0.6 - cos((phase - late - 0.07) * TAU * 2.0) * 0.04 * going, -twist * 0.75, roll * 0.5 + over * 0.02 * going)
	# Arms swing from the shoulder against the legs, and the forearms follow a moment later.
	var swing := lerpf(0.34, 0.78, part) * going
	var behind := cos((phase - 0.06) * TAU)
	var after := cos((phase - 0.15) * TAU)
	var bend := lerpf(0.16, 1.15, smoothstep(0.15, 0.85, part)) + low * 0.6 + tired * 0.1
	var heavy := 1.0 - carry * 0.45
	aim("arm_l", 0.05 + behind * swing - low * 0.45 - part * 0.06, 0.0, 0.07 + part * 0.07 + over * 0.03)
	aim("arm_r", 0.05 - behind * swing * heavy - low * 0.45 - carry * 0.10, 0.0, -0.07 - part * 0.07 + over * 0.03)
	aim("fore_l", -bend + after * 0.30 * going * (0.6 + part * 0.6))
	aim("fore_r", -bend - carry * 0.22 - after * 0.30 * going * (0.6 + part * 0.6) * heavy)
	_apply(delta)


## On your belly. speed drags you forward, tilt is the slope under you.
func crawl(delta: float, speed: float, tilt := 0.0, look := 0.0) -> void:
	phase = fposmod(phase + speed * 0.75 * delta, 1.0)
	var beat := sin(phase * TAU)
	_hips(0.13, PI * 0.5 + tilt, 0.0, beat * 0.05, beat * 0.03)
	aim("body", -0.13, 0.0, beat * 0.07)
	aim("head", -0.62 + look, beat * 0.10)
	aim("arm_l", -2.15 - beat * 0.38, 0.0, 0.38)
	aim("arm_r", -2.15 + beat * 0.38, 0.0, -0.38)
	aim("fore_l", -0.95 + beat * 0.25)
	aim("fore_r", -0.95 - beat * 0.25)
	aim("leg_l", 0.05, 0.0, 0.17 + maxf(0.0, beat) * 0.38)
	aim("leg_r", 0.05, 0.0, -0.17 - maxf(0.0, -beat) * 0.38)
	aim("shin_l", 0.12 + maxf(0.0, beat) * 0.55)
	aim("shin_r", 0.12 + maxf(0.0, -beat) * 0.55)
	_apply(delta, 9.0)


## In the air. rising is 1 on the way up and -1 on the way down.
func air(delta: float, rising: float, dive := false) -> void:
	if dive:
		_hips(0.6, 1.25)
		aim("body", -0.1)
		aim("head", -0.7)
		aim("arm_l", -2.6, 0.0, 0.25)
		aim("arm_r", -2.6, 0.0, -0.25)
		aim("fore_l", -0.2)
		aim("fore_r", -0.2)
		aim("leg_l", 0.15, 0.0, 0.1)
		aim("leg_r", 0.3, 0.0, -0.1)
		aim("shin_l", 0.3)
		aim("shin_r", 0.6)
		_apply(delta, 13.0)
		return
	_hips(HIP)
	var up := clampf(rising, -1.0, 1.0)
	aim("body", 0.16 - up * 0.08)
	aim("head", -0.12 + (0.2 if up < 0.0 else 0.0))
	aim("arm_l", -0.5 - up * 0.6, 0.0, 0.55 - up * 0.2)
	aim("arm_r", 0.2 - up * 0.3, 0.0, -0.65 + up * 0.2)
	aim("fore_l", -0.9)
	aim("fore_r", -0.8)
	_foot("l", 0.0, 0.34 + up * 0.10, 0.26)
	_foot("r", 0.0, 0.16 + up * 0.12, -0.24)
	_apply(delta, 11.0)


## Hands on the edge and up. t goes from 0 to 1.
func climb(delta: float, t: float) -> void:
	_hips(HIP - 0.25 * sin(t * PI), 0.25 * sin(t * PI))
	var push := smoothstep(0.25, 0.8, t)
	aim("body", 0.35 * sin(t * PI))
	aim("head", -0.3)
	aim("arm_l", lerpf(-2.7, -0.1, push), 0.0, 0.12)
	aim("arm_r", lerpf(-2.7, -0.1, push), 0.0, -0.12)
	aim("fore_l", lerpf(-0.3, -0.5, push))
	aim("fore_r", lerpf(-0.3, -0.5, push))
	_foot("l", 0.0, 0.5 * sin(t * PI), 0.25)
	_foot("r", 0.0, 0.15 * sin(t * PI), -0.1)
	_apply(delta, 16.0)


## Walking like someone who only copies a person: the arms hang still and nothing bobs. For whoever should
## feel wrong. yaw is where the head looks, grab lifts the hands.
func glide(delta: float, speed: float, yaw: float, grab := 0.0, tilt := 0.0) -> void:
	_step(delta, speed, Vector2(0, 1), 0.0, 0.05)
	_hips(HIP - 0.05 - clampf(speed / 5.0, 0.0, 1.0) * 0.09)
	aim("arm_l", -1.25 * grab, 0.0, 0.03)
	aim("arm_r", -1.25 * grab, 0.0, -0.03)
	aim("fore_l", -0.35 * grab)
	aim("fore_r", -0.35 * grab)
	aim("body", 0.02 + speed * 0.012)
	aim("head", 0.02, yaw, tilt)
	_apply(delta, 8.0)


## Knees first, then the whole body, lying where it fell.
func fall(delta: float, t: float, back := true) -> void:
	var down := smoothstep(0.15, 1.0, t)
	_hips(lerpf(HIP - 0.35 * smoothstep(0.0, 0.4, t), 0.17, down), (-PI if back else PI) * 0.5 * down)
	aim("body", 0.25 * sin(t * PI), 0.25 * down)
	aim("head", 0.3 * (1.0 - down), 0.5 * down)
	aim("arm_l", -0.4 * down, 0.0, 0.9 * down)
	aim("arm_r", 0.2 * down, 0.0, -1.2 * down)
	aim("fore_l", -0.5 * down)
	aim("fore_r", -0.2 * down)
	aim("leg_l", -0.75 * sin(t * PI) - 0.2 * down, 0.0, 0.12)
	aim("leg_r", -0.4 * sin(t * PI), 0.0, -0.16)
	aim("shin_l", 1.1 * sin(t * PI) + 0.5 * down)
	aim("shin_r", 0.9 * sin(t * PI) + 0.1 * down)
	_apply(delta, 12.0)


## On a chair. seat is its height.
func sit(delta: float, seat: float) -> void:
	_hips(seat)
	var breath := sin(Time.get_ticks_msec() * 0.0016) * 0.02
	aim("body", 0.16 + breath)
	aim("head", 0.10 - breath)
	aim("arm_l", -0.55, 0.0, 0.06)
	aim("arm_r", -0.55, 0.0, -0.06)
	aim("fore_l", -0.75)
	aim("fore_r", -0.75)
	_foot("l", 0.05, 0.0, 0.42)
	_foot("r", -0.05, 0.0, 0.36)
	_apply(delta, 20.0)

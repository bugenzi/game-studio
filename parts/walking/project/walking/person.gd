class_name Person
extends Node3D
## A body with joints. Feet are put on the ground and the knees and ankles are solved from there, so nothing slides,
## also when the hips sway, drop and lean. Every other joint has a goal and moves towards it, which is what
## makes one stance flow into the next. The model needs the joints below: see art/figure.py.

const JOINTS := ["body", "head", "arm_l", "arm_r", "fore_l", "fore_r", "leg_l", "leg_r", "shin_l", "shin_r", "foot_l", "foot_r"]

var gait := {}  # how it walks: one of the files in gaits/, see `take`
var hip := 0.95  # these five are measured on the model
var thigh := 0.42
var shin := 0.45  # knee to ankle
var ankle := 0.08  # ankle to sole
var apart := 0.10  # half the distance between the legs
var size := 1.0  # against a person whose hips are 0.95 m high. The gaits are written for that person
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
var _hip := hip
var _hip_goal := hip
var _turn := Vector3.ZERO  # the hips: tipped forward, turned, dropped to one side
var _turn_goal := Vector3.ZERO
var _shift := 0.0
var _shift_goal := 0.0
var _bob := 0.0  # up and down with every step, on top of the height of the hips
var _low := 0.0
var _pace := 0.0  # double steps in a second
var _steady := false  # walking: the legs are led by the feet
var _sure := 0.0  # 1 when they have been for a moment, and then they follow without delay


func _init(model: Node3D, way_to_walk := "person") -> void:
	take(way_to_walk)
	add_child(_rig)
	_rig.add_child(model)
	for joint: String in JOINTS:
		var node: Node3D = model.find_child(joint, true, false)
		if node:
			_joints[joint] = node
			_rest[joint] = node.basis
			_now[joint] = Vector3.ZERO
			_goal[joint] = Vector3.ZERO
	if _joints.has("foot_l"):
		hip = (_joints["leg_l"] as Node3D).position.y
		thigh = -(_joints["shin_l"] as Node3D).position.y
		shin = -(_joints["foot_l"] as Node3D).position.y
		ankle = hip - thigh - shin
		apart = absf((_joints["leg_l"] as Node3D).position.x)
		size = hip / 0.95
	_hip = hip
	_bag = model.find_child("bag", true, false)
	if _bag:
		_bag_rest = _bag.position


## Changes how it walks, also while it walks: a wound, a heavy load, old age. A gait is a file in gaits/ and may be
## `like` another one, with only the numbers that differ.
func take(way_to_walk: String) -> void:
	gait = _read(way_to_walk)


static func _read(file: String) -> Dictionary:
	var found: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://walking/gaits/%s.json" % file))
	return _read(found["like"]).merged(found, true) if found.has("like") else found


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
	_bob = 0.0


func _apply(delta: float, speed := 14.0) -> void:
	_hip = lerpf(_hip, _hip_goal, 1.0 - exp(-delta * speed * 1.3))
	_turn = _turn.lerp(_turn_goal, 1.0 - exp(-delta * speed * 0.9))
	_shift = lerpf(_shift, _shift_goal, 1.0 - exp(-delta * speed))
	jolt = lerpf(jolt, 0.0, 1.0 - exp(-delta * 9.0))
	_rig.basis = Basis(Vector3.RIGHT, _turn.x - jolt * 0.10) * Basis(Vector3.BACK, _turn.z) * Basis(Vector3.UP, _turn.y)
	_rig.position = Vector3(_shift, _hip + _bob, -jolt * 0.07) - _rig.basis * Vector3(0, hip, 0)
	for side: String in _feet:
		_solve(side)
	var some := 1.0 - exp(-delta * speed)
	var held := 1.0 - exp(-delta * speed * haste)
	# A leg that lags behind its foot stands in front of the body, so walking legs may not lag.
	_sure = move_toward(_sure, 1.0, delta * 5.0) if _steady else 0.0
	_steady = false
	var most := lerpf(1.0 - exp(-delta * 42.0), 1.0, _sure)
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
	var at := Vector3(_shift + _turn.z * 0.4, _hip + _bob, _turn.x * 0.5)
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
	var at := _ankle(tip)
	_feet[side] = [Vector3((apart if side == "l" else -apart) + x, y + at.y, z + at.x), tip]


## Hip, knee and ankle for a foot that has to be somewhere, whatever the hips are doing.
func _solve(side: String) -> void:
	var leg: Node3D = _joints.get("leg_" + side)
	if not leg:
		return
	var to: Vector3 = _rig.transform.affine_inverse() * (_feet[side][0] as Vector3) - leg.position
	var far := clampf(to.length(), 0.30 * size, thigh + shin - 0.003)
	to = to.normalized() * far
	var knee := acos(clampf((far * far - thigh * thigh - shin * shin) / (2.0 * thigh * shin), -1.0, 1.0))
	var down := thigh + shin * cos(knee)
	var out := asin(clampf(to.x / down, -0.7, 0.7))
	var swing := wrapf(atan2(to.z, to.y) - atan2(-shin * sin(knee), -down * cos(out)), -PI, PI)
	_goal["leg_" + side] = Vector3(swing, 0, out)
	_goal["shin_" + side] = Vector3(knee, 0, 0)
	_goal["foot_" + side] = Vector3(clampf(float(_feet[side][1]) - swing - knee - _turn.x, -0.95, 1.0), -_turn.y, -out - _turn.z)


func _ground_under(x: float, z: float) -> float:
	if not ground.is_valid():
		return 0.0
	var at := global_transform * Vector3(x, 0, z)
	return clampf(float(ground.call(at.x, at.z)) - global_position.y, -0.35, 0.35)


## Both feet for this moment of the step. way is where we go, seen from the body: x right, y forward.
## The left foot lands at phase 0 and the right one at 0.5.
func _step(delta: float, speed: float, way: Vector2, low: float) -> void:
	var pace := speed / size
	var short := lerpf(1.0, 0.72, low) * lerpf(1.0, 0.62, clampf(absf(way.x) - way.y * 0.5, 0.0, 1.0)) * stride  # shorter steps sideways and back
	var length := _key("length", pace) * short * size
	var duty := _key("on_ground", pace)
	var front := _key("lands_ahead", pace) * short * size
	var back := length * duty - front
	var run := clampf((pace - 1.6) / 2.2, 0.0, 1.0)
	var fast := clampf((pace - 3.8) / 2.3, 0.0, 1.0)
	var before := phase
	_pace = speed / length
	phase = fposmod(phase + _pace * delta, 1.0)
	planted = ""
	if speed > 0.3:
		planted = "l" if phase < before else ("r" if before < 0.5 and phase >= 0.5 else "")
	_steady = true
	var going := smoothstep(0.05, 0.6, speed)
	var ahead := clampf(way.y * 1.4, 0.0, 1.0)
	var heel := _slide("heel", run)
	var leaves: float = gait["toe_off"]
	var kick: float = gait["kick"]
	var tilt := going * clampf(absf(way.y) * 1.4, 0.3, 1.0) * (1.0 if way.y > -0.3 else -0.6)
	var first := _swing(0.0, run, fast)
	var landing := _swing(1.0, run, fast)
	for side: String in ["l", "r"]:
		var out := 1.0 if side == "l" else -1.0
		var t := fposmod(phase + (0.0 if side == "l" else 0.5), 1.0)
		var at := Vector2.ZERO  # where the flat sole would be: along the way we go, above the ground
		var tip := 0.0
		if t < duty:  # on the ground it moves back exactly as fast as we go forward
			var u := t / duty
			tip = heel * (1.0 - smoothstep(0.0, 0.18, u)) + leaves * pow(maxf(0.0, u - 0.5) * 2.0, lerpf(2.4, 1.5, run))
			at.x = lerpf(front, -back, u)
		else:  # in the air: the heel comes up behind, the knee pulls through, the foot reaches and comes back to land
			var u := (t - duty) / (1.0 - duty)
			var foot := _swing(u, run, fast)
			var late := u * u * (3.0 - 2.0 * u)  # it starts and ends exactly where the foot on the ground does
			tip = foot.z + (leaves - first.z) * (1.0 - late) + (heel - landing.z) * late
			at = Vector2(foot.x, foot.y) * size - _ankle(tip)
			at += (Vector2(-back, 0.0) - Vector2(first.x, first.y) * size + _ankle(leaves)) * (1.0 - late)
			at += (Vector2(front, 0.0) - Vector2(landing.x, landing.y) * size + _ankle(heel)) * late
			at.y = maxf(0.0, at.y) * lerpf(minf(kick, 0.45), kick, ahead)
		tip *= tilt
		var still := out * 0.08 * size * lerpf(1.0, 2.4, low)
		var x := at.x * way.x * going - out * _slide("to_the_middle", run) * size * ahead * going  # the feet land closer to the middle
		var z := lerpf(still, at.x * way.y + still * absf(way.x), going)
		_foot(side, x, at.y * going + _ground_under(x + out * apart, z), z, tip)


## The ankle, seen from where the sole would be flat. tip above 0 stands on the toes, below 0 on the heel.
func _ankle(tip: float) -> Vector2:
	var ball := 0.12 * size
	if tip > 0.0:
		return Vector2(ball - ball * cos(tip) + ankle * sin(tip), ankle * cos(tip) + ball * sin(tip))
	return Vector2(ankle * sin(tip), ankle * cos(tip) - ball * 0.5 * sin(tip))


## A foot on its way forward: the ankle forward of the hips, its height, and how the foot is tipped.
func _swing(u: float, run: float, fast: float) -> Vector3:
	var keys: Array = gait["swing"]
	var last := keys.size() - 1
	var i := 0
	while i < last - 1 and u > keys[i + 1][0]:
		i += 1
	var a: Array = keys[i]
	var b: Array = keys[i + 1]
	var pre: Array = keys[maxi(0, i - 1)]
	var post: Array = keys[mini(last, i + 2)]
	var span: float = b[0] - a[0]
	var gaits: Array[Vector3] = []
	for n: int in [1, 4, 7]:
		var at := Vector3.ZERO
		for k in 3:
			at[k] = cubic_interpolate_in_time(a[n + k], b[n + k], pre[n + k], post[n + k], (u - a[0]) / span, span, pre[0] - a[0], post[0] - a[0])
		gaits.append(at)
	return gaits[0].lerp(gaits[1], run).lerp(gaits[2], fast)


## The value of a gait for this speed, from its list of [speed, value].
func _key(what: String, speed: float) -> float:
	var keys: Array = gait[what]
	for i in range(1, keys.size()):
		if speed <= keys[i][0]:
			return lerpf(keys[i - 1][1], keys[i][1], clampf(inverse_lerp(keys[i - 1][0], keys[i][0], speed), 0.0, 1.0))
	return keys[-1][1]


## The value of a gait between its [slow, fast].
func _slide(what: String, fast: float) -> float:
	return lerpf(gait[what][0], gait[what][1], fast)


## Standing, walking, running. low is 0 upright and 1 in a crouch, slope is the hill ahead.
func walk(delta: float, speed: float, way := Vector2(0, 1), low := 0.0, slope := 0.0, squash := 0.0) -> void:
	_low = lerpf(_low, low, 1.0 - exp(-delta * 11.0))
	low = _low
	_step(delta, speed, way, low)
	var part := clampf(speed / size / 6.0, 0.0, 1.0)
	var run := smoothstep(1.7, 3.2, speed / size)
	var going := smoothstep(0.1, 1.2, speed)
	var now := Time.get_ticks_msec() * 0.001
	var beat := phase + _pace * 0.07  # the joints above the hips arrive a moment late, so they start a moment early
	var fore := cos(beat * TAU)  # 1 when the left foot is in front
	var over := sin((beat - 0.02) * TAU)  # 1 when you stand on the left foot
	# Walking you rise over the standing leg. Running you sink into it.
	var late := lerpf(0.03, _key("on_ground", speed / size) * 0.5, run)
	var sink := cos((phase - late) * TAU * 2.0)
	dip = sink * _slide("bob", run) * size * going
	var breath := sin(now * lerpf(1.9, 5.2, tired)) * lerpf(0.016, 0.055, tired) * (1.0 - going * 0.6)
	var idle := sin(now * 0.62) * (1.0 - going)
	var lean := _slide("lean", part) + low * 0.62 + slope * 0.35 + squash * 0.5 + drive.y * 0.16
	var yaw := -fore * _slide("hips_turn", part) * going
	var roll := over * _slide("hips_tilt", part) * going + idle * 0.022
	_hips(hip - (0.006 + (_slide("bob", run) * 0.85 + part * run * 0.026) * going + low * 0.36 + squash * 0.34) * size - absf(drive.y) * 0.03 * size,
		drive.y * 0.10 + part * 0.05, yaw, roll - drive.x * 0.16, over * _slide("sway", part) * size * going + idle * 0.025)
	_bob = -dip
	# The shoulders go against the hips, and the top of the body hangs over the foot you stand on.
	var twist := fore * _slide("shoulders_turn", part) * going
	var nod := cos((beat - late) * TAU * 2.0)
	aim("body", lean + breath + nod * lerpf(0.015, 0.04, part) * going, twist - yaw, -roll * 1.5 - over * 0.03 * going)
	aim("head", -lean * 0.80 - drive.y * 0.08 - breath * 0.6 - nod * 0.03 * going, -twist * 0.75, roll * 0.5 + over * 0.02 * going)
	# Arms swing from the shoulder against the legs, and the forearms follow a moment later.
	var swing := _slide("arms_swing", part) * going
	var after := cos((beat - 0.08) * TAU)
	var bend := _slide("elbows_bend", smoothstep(1.4, 3.6, speed / size)) + low * 0.6 + tired * 0.1
	var heavy := 1.0 - carry * 0.45
	var rest := 0.05 - low * 0.45 + run * 0.16  # running, the elbows go further back than forward
	aim("arm_l", rest + fore * swing, 0.0, 0.07 + part * 0.07 + over * 0.03)
	aim("arm_r", rest - fore * swing * heavy - carry * 0.10, 0.0, -0.07 - part * 0.07 + over * 0.03)
	aim("fore_l", -bend + after * 0.26 * going)
	aim("fore_r", -bend - carry * 0.22 - after * 0.26 * going * heavy)
	_apply(delta)


## On your belly. speed drags you forward, tilt is the slope under you.
func crawl(delta: float, speed: float, tilt := 0.0, look := 0.0) -> void:
	phase = fposmod(phase + speed * 0.75 * delta, 1.0)
	var beat := sin(phase * TAU)
	_hips(0.13 * size, PI * 0.5 + tilt, 0.0, beat * 0.05, beat * 0.03 * size)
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
		_hips(0.6 * size, 1.25)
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
	_hips(hip)
	var up := clampf(rising, -1.0, 1.0)
	aim("body", 0.16 - up * 0.08)
	aim("head", -0.12 + (0.2 if up < 0.0 else 0.0))
	aim("arm_l", -0.5 - up * 0.6, 0.0, 0.55 - up * 0.2)
	aim("arm_r", 0.2 - up * 0.3, 0.0, -0.65 + up * 0.2)
	aim("fore_l", -0.9)
	aim("fore_r", -0.8)
	_foot("l", 0.0, (0.34 + up * 0.10) * size, 0.26 * size)
	_foot("r", 0.0, (0.16 + up * 0.12) * size, -0.24 * size)
	_apply(delta, 11.0)


## Hands on the edge and up. t goes from 0 to 1.
func climb(delta: float, t: float) -> void:
	_hips(hip - 0.25 * size * sin(t * PI), 0.25 * sin(t * PI))
	var push := smoothstep(0.25, 0.8, t)
	aim("body", 0.35 * sin(t * PI))
	aim("head", -0.3)
	aim("arm_l", lerpf(-2.7, -0.1, push), 0.0, 0.12)
	aim("arm_r", lerpf(-2.7, -0.1, push), 0.0, -0.12)
	aim("fore_l", lerpf(-0.3, -0.5, push))
	aim("fore_r", lerpf(-0.3, -0.5, push))
	_foot("l", 0.0, 0.5 * size * sin(t * PI), 0.25 * size)
	_foot("r", 0.0, 0.15 * size * sin(t * PI), -0.1 * size)
	_apply(delta, 16.0)


## Knees first, then the whole body, lying where it fell.
func fall(delta: float, t: float, back := true) -> void:
	var down := smoothstep(0.15, 1.0, t)
	_hips(lerpf(hip - 0.35 * size * smoothstep(0.0, 0.4, t), 0.17 * size, down), (-PI if back else PI) * 0.5 * down)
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
	_foot("l", 0.05 * size, 0.0, 0.42 * size)
	_foot("r", -0.05 * size, 0.0, 0.36 * size)
	_apply(delta, 20.0)

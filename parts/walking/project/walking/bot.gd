extends RefCounted
## Test players for the walking. `moves` tries every stance, jumping and climbing. `poses` takes a picture of every
## movement from the side: `bin/studio shots <game> walking/poses`.

const POSES := ["stand", "walk", "run", "sprint", "crouch", "crawl", "jump", "fall", "dive", "climb", "down", "sit"]
# The healthy person at every pace: speed, direction (x right, y forward), and 1 for a crouch. Every other file in
# gaits/ is tried at the speeds it names in "try".
const PACES := [
	[1.4, Vector2(0, 1), 0.0], [2.4, Vector2(0, 1), 0.0], [3.8, Vector2(0, 1), 0.0], [6.1, Vector2(0, 1), 0.0],
	[1.9, Vector2(0, 1), 1.0], [1.7, Vector2(0, -1), 0.0], [1.7, Vector2(1, 0), 0.0],
]

var _step := 0
var _paces := []
var _line: Array[Person] = []
var _since := 0.0
var _top := -100.0
var _notes := {}
var _actor: Person


func tick(room: Node3D, bot_name: String, _time: float) -> void:
	_since += 1.0 / 60.0
	match bot_name:
		"moves":
			_moves(room)
		"poses":
			_poses(room)
		"gait":
			_gait(room)


func _next() -> void:
	for action: String in ["move_up", "sprint", "aim", "crouch", "prone", "jump"]:
		Studio.press(action, false)
	_step += 1
	_since = 0.0
	_top = -100.0


func _moves(room: Node3D) -> void:
	var player: Walker = room.player
	var pace := player.speed()
	var above: float = player.position.y
	_top = maxf(_top, above)
	match _step:
		0:
			_next()
		1:
			Studio.press("move_up", true)
			if _since > 1.6 and _is("run", pace, 3.0, 4.6):
				_next()
		2:
			Studio.press("move_up", true)
			Studio.press("sprint", true)
			if _since > 1.6 and _is("sprint", pace, 4.8, 7.5):
				_step += 1
				_since = 0.0
				_top = -100.0
		3:  # a dive out of a sprint has to end flat on the ground
			Studio.press("prone", _since < 0.1)
			Studio.press("sprint", _since < 0.1)
			Studio.press("move_up", _since < 0.1)
			if _since > 1.6 and _is("dive", _top, 0.12, 1.0) and _stands(player, Walker.PRONE):
				_next()
		4:
			Studio.press("move_up", true)
			if _since > 1.6 and _is("crawl", pace, 0.4, 1.2) and _stands(player, Walker.PRONE):
				_next()
		5:
			Studio.press("jump", _since < 0.1)
			Studio.press("move_up", _since > 0.2)
			if _since > 1.4 and _is("crouch", pace, 1.0, 2.6) and _stands(player, Walker.CROUCH):
				_next()
		6:
			Studio.press("jump", _since < 0.1)
			if _since > 1.5 and _is("jump", _top, 0.6, 1.2) and _stands(player, Walker.STAND):
				_next()
				player.position = Vector3(room.BOX.x, 0.1, room.BOX.z + 3.0)
				player.velocity = Vector3.ZERO
				room.shot.yaw = 0.0
		7:
			Studio.press("move_up", true)
			Studio.press("jump", _since > 0.6 and fmod(_since, 0.5) < 0.2)
			if above > 0.7 and player.is_on_floor():
				_next()
			elif _since > 5.0:
				_fail("climb")
		8:  # down again on the other side. No foot may be far under the ground on the way.
			Studio.press("move_up", true)
			for shin: String in ["shin_l", "shin_r"]:
				var foot: Vector3 = (player.person.find_child(shin, true, false) as Node3D).global_transform * Vector3(0, -0.53, 0)
				if above < 0.05:
					_notes["foot under ground"] = snappedf(maxf(float(_notes.get("foot under ground", 0.0)), -foot.y), 0.01)
			if _since > 4.0 and above < 0.2 and _is("foot under ground", float(_notes["foot under ground"]), 0.0, 0.22):
				_next()
				Studio.finish("moves work", _notes)
			elif _since > 8.0:
				_fail("stuck on the box")


func _is(what: String, value: float, low: float, high: float) -> bool:
	_notes[what] = snappedf(value, 0.01)
	if value < low or value > high:
		_fail("%s is %.2f" % [what, value])
		return false
	return true


func _stands(player: Walker, stance: int) -> bool:
	if player.stance != stance or not player.is_on_floor():
		_fail("wrong stance in step %d" % _step)
		return false
	return true


func _fail(what: String) -> void:
	_next()
	Studio.finish("failed: " + what, _notes)


func _poses(room: Node3D) -> void:
	var frame := _step % 60
	@warning_ignore("integer_division")
	var index := _step / 60
	if index >= POSES.size():
		Studio.finish("posed")
		return
	var pose: String = POSES[index]
	var at := Vector3(0, 0, -6)
	if frame == 0:
		room.set_process(false)
		room.set_physics_process(false)
		room.player.visible = false
		_actor = Person.new(room.figure())
		_actor.position = at
		_actor.rotation.y = PI
		room.add_child(_actor)
		var low := pose in ["crawl", "dive", "down"]
		room.shot.cut(at + Vector3(3.6, 0.9 if low else 1.2, -1.2), at + Vector3(0, 0.45 if low else 0.85, 0), 36.0)
	var d := 1.0 / 60.0
	var t := frame / 60.0
	match pose:
		"stand": _actor.walk(d, 0.0)
		"walk": _actor.walk(d, 1.7)
		"run": _actor.walk(d, 3.4)
		"sprint": _actor.walk(d, 5.5)
		"crouch": _actor.walk(d, 1.6, Vector2(0, 1), 1.0)
		"crawl": _actor.crawl(d, 0.7)
		"jump": _actor.air(d, 1.0)
		"fall": _actor.air(d, -1.0)
		"dive": _actor.air(d, 0.5, true)
		"climb": _actor.climb(d, t)
		"down": _actor.fall(d, t, false)
		"sit": _actor.sit(d, 0.5)
	if frame == 44:
		Studio.picture("%02d-%s" % [index + 1, pose])
	if frame == 59:
		_actor.queue_free()
	_step += 1


## One stride at each pace from the side, as eight pictures next to each other. Then it measures what an eye calls odd:
## a foot that lands too far ahead of the hips, a foot that slides, a joint that jumps.
func _gait(room: Node3D) -> void:
	@warning_ignore("integer_division")
	var row := _step / 30
	var frame := _step % 30
	_step += 1
	if _paces.is_empty():
		for pace: Array in PACES:
			_paces.append(["person"] + pace)
		for file in DirAccess.get_files_at("res://walking/gaits"):
			var gait := file.get_basename()
			if gait != "person":
				for speed: float in Person._read(gait).get("try", [1.4]):
					_paces.append([gait, speed, Vector2(0, 1), 0.0])
	if row >= _paces.size():
		var odd: Array = _notes.values().filter(func(n: Dictionary) -> bool: return n["lands ahead"] > 0.37 or n["slides"] > 0.03 or n["jumps"] > 0.45)
		Studio.finish("legs under the body" if odd.is_empty() else "legs look odd", _notes)
		return
	var gait: String = _paces[row][0]
	var speed: float = _paces[row][1]
	var way: Vector2 = _paces[row][2]
	var low: float = _paces[row][3]
	if frame == 0:
		room.set_process(false)
		room.set_physics_process(false)
		room.player.visible = false
		room.shot.cut(Vector3(24.0, 0.95, -6.0), Vector3(0, 0.95, -6.0), 17.0)
		for i in 9:  # the ninth is behind the camera, to be measured
			var actor := Person.new(room.figure(), gait)
			actor.position = Vector3(0, 0, -11.6 + i * 1.6) if i < 8 else Vector3(40, 0, 0)
			room.add_child(actor)
			_line.append(actor)
			var steps := 0
			while steps < 90 or fposmod(actor.phase - i / 8.0, 1.0) > 0.08:
				actor.walk(1.0 / 60.0, speed, way, low)
				steps += 1
		_notes["%s %.1f %s%s" % [gait, speed, way, " low" if low else ""]] = _measure(_line[8], speed, way, low)
	elif frame == 12:
		Studio.picture("%02d-%s-%.1f" % [row + 1, gait, speed])
	elif frame == 28:
		for actor: Person in _line:
			actor.queue_free()
		_line.clear()


func _measure(actor: Person, speed: float, way: Vector2, low: float) -> Dictionary:
	var foot := actor.find_child("foot_l", true, false) as Node3D
	var shin := actor.find_child("shin_l", true, false) as Node3D
	var ahead := 0.0
	var slides := 0.0
	var jumps := 0.0
	var was := shin.basis.y
	var start := Vector3.INF
	var gone := 0.0
	for i in 240:
		actor.walk(1.0 / 60.0, speed, way, low)
		gone += speed / 60.0
		jumps = maxf(jumps, shin.basis.y.angle_to(was))
		was = shin.basis.y
		if actor.phase < 0.06:
			ahead = maxf(ahead, (foot.global_position - actor.global_position).z)
		# The ball of the foot stays on one spot from the moment it is flat until it leaves.
		var ball := foot.global_transform * Vector3(0, -actor.ankle, 0.12 * actor.size) + Vector3(way.x, 0, way.y) * gone
		var on := actor.phase / actor._key("on_ground", speed / actor.size)
		if on > 0.2 and on < (0.95 if way.y > 0.0 else 0.5):  # going back or sideways it leaves with the heel
			start = ball if start == Vector3.INF else start
			slides = maxf(slides, Vector2(ball.x - start.x, ball.z - start.z).length())
		else:
			start = Vector3.INF
	return {"lands ahead": snappedf(ahead, 0.01), "slides": snappedf(slides, 0.001), "jumps": snappedf(jumps, 0.01)}

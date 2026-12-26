extends RefCounted
## Plays the game for `bin/studio check`, through the same keys and the same camera a person uses.
## win reaches the light. idle does nothing and loses. moves tries every stance, jumping and climbing.
## tour and poses only take pictures: tour shows the game the way you see it, poses shows every movement
## from the side. A new game needs its own win, one that must lose, and one for every rule. Keep moves,
## tour and poses.

const TOUR := [["1-title", 1.5, []], ["2-stand", 1.5, []], ["3-run", 2.0, ["move_up"]], ["4-sprint", 1.5, ["move_up", "sprint"]], ["5-crouch", 1.5, ["move_up"], "crouch"], ["6-crawl", 2.0, ["move_up"], "prone"], ["7-aim", 1.5, ["aim"], "stand"], ["8-own-eyes", 1.5, ["move_up"], "eyes"], ["9-the-light", 1.0, [], "light"]]
const POSES := ["stand", "walk", "run", "sprint", "crouch", "crawl", "jump", "fall", "dive", "climb", "glide", "down", "sit"]

var _step := 0
var _since := 0.0
var _top := -100.0
var _notes := {}
var _actor: Person


func tick(game: Node, bot_name: String, time: float) -> void:
	_since += 1.0 / 60.0
	if bot_name == "poses":
		return _poses(game)
	if game.state == game.TITLE and not (bot_name == "tour" and _step == 0):
		return _keep("jump", time > 1.0 and fmod(time, 0.4) < 0.2)
	match bot_name:
		"win":
			_keep("jump", false)
			_walk_to(game, Field.LAMP)
		"moves":
			_moves(game)
		"tour":
			_tour(game)


func _keep(action: String, on: bool) -> void:
	if on != Input.is_action_pressed(action):
		if on:
			Input.action_press(action)
		else:
			Input.action_release(action)


func _next() -> void:
	for action: String in ["move_up", "sprint", "aim", "crouch", "prone", "jump"]:
		_keep(action, false)
	_step += 1
	_since = 0.0
	_top = -100.0


## Turns the camera towards a place and walks there.
func _walk_to(game: Node, spot: Vector2) -> void:
	var way := spot - Vector2(game.player.position.x, game.player.position.z)
	var off := wrapf(game.shot.yaw - atan2(-way.x, -way.y), -PI, PI)
	game.shot.look(clampf(off, -0.06, 0.06), 0.0)
	_keep("move_up", absf(off) < 0.5)


func _moves(game: Node) -> void:
	var player: Walker = game.player
	var pace := player.speed()
	var above: float = player.position.y - game.field.height(player.position.x, player.position.z)
	_top = maxf(_top, above)
	match _step:
		0:
			_next()
		1:
			_keep("move_up", true)
			if _since > 1.6 and _is("run", pace, 3.0, 4.6):
				_next()
		2:
			_keep("move_up", true)
			_keep("sprint", true)
			if _since > 1.6 and _is("sprint", pace, 4.8, 7.5):
				_step += 1
				_since = 0.0
				_top = -100.0
		3:  # a dive out of a sprint has to end flat on the ground
			_keep("prone", _since < 0.1)
			_keep("sprint", _since < 0.1)
			_keep("move_up", _since < 0.1)
			if _since > 1.6 and _is("dive", _top, 0.12, 1.0) and _stands(player, Walker.PRONE):
				_next()
		4:
			_keep("move_up", true)
			if _since > 1.6 and _is("crawl", pace, 0.4, 1.2) and _stands(player, Walker.PRONE):
				_next()
		5:
			_keep("jump", _since < 0.1)
			_keep("move_up", _since > 0.2)
			if _since > 1.4 and _is("crouch", pace, 1.0, 2.6) and _stands(player, Walker.CROUCH):
				_next()
		6:
			_keep("jump", _since < 0.1)
			if _since > 1.5 and _is("jump", _top, 0.6, 1.2) and _stands(player, Walker.STAND):
				_next()
				var at := (Field.CRATES[0] as Vector2) + Vector2(0, 3.0)
				player.position = Vector3(at.x, game.field.height(at.x, at.y) + 0.1, at.y)
				player.velocity = Vector3.ZERO
				game.shot.yaw = 0.0
		7:
			_keep("move_up", true)
			_keep("jump", _since > 0.6 and fmod(_since, 0.5) < 0.2)
			if above > 0.7 and player.is_on_floor():
				_next()
			elif _since > 5.0:
				_fail("climb")
		8:  # down again on the other side. No foot may be far under the ground on the way.
			_keep("move_up", true)
			for shin: String in ["shin_l", "shin_r"]:
				var foot: Vector3 = (player.person.find_child(shin, true, false) as Node3D).global_transform * Vector3(0, -0.53, 0)
				if above < 0.05:
					_notes["foot under ground"] = snappedf(maxf(float(_notes.get("foot under ground", 0.0)), game.field.height(foot.x, foot.z) - foot.y), 0.01)
			if _since > 4.0 and above < 0.2 and _is("foot under ground", float(_notes["foot under ground"]), 0.0, 0.22):
				_next()
				Studio.finish("moves work", _notes)
			elif _since > 8.0:
				_fail("stuck on the crate")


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


func _tour(game: Node) -> void:
	if _step >= TOUR.size():
		Studio.finish("toured")
		return
	var part: Array = TOUR[_step]
	if not _notes.has(part[0]):
		_notes[part[0]] = true
		match part[3] if part.size() > 3 else "":
			"crouch":
				game.player.go(Walker.CROUCH)
			"prone":
				game.player.go(Walker.PRONE)
			"stand":
				game.player.go(Walker.STAND)
			"eyes":
				game.shot.first = true
				game.player.person.ghost(true)
			"light":
				game.shot.first = false
				game.player.person.ghost(false)
				game.player.position = Vector3(1, game.field.height(1, -54) + 0.05, -54)
				game.shot.start(game.player.position)
	for action: String in ["move_up", "sprint", "aim"]:
		_keep(action, action in part[2])
	if _since > float(part[1]):
		Studio.picture(part[0])
		_step += 1
		_since = 0.0


func _poses(game: Node) -> void:
	var frame := _step % 60
	@warning_ignore("integer_division")
	var index := _step / 60
	if index >= POSES.size():
		Studio.finish("posed")
		return
	var pose: String = POSES[index]
	var at := Vector3(0, game.field.height(0, -6), -6)
	if frame == 0:
		game.set_process(false)
		game.set_physics_process(false)
		game.hud.visible = false
		game.player.visible = false
		_actor = Person.new("figure")
		_actor.ground = game.field.height
		_actor.position = at
		_actor.rotation.y = PI
		game.add_child(_actor)
		var low := pose in ["crawl", "dive", "down"]
		game.shot.cut(at + Vector3(3.6, 0.9 if low else 1.2, -1.2), at + Vector3(0, 0.45 if low else 0.85, 0), 36.0)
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
		"glide": _actor.glide(d, 1.6, 0.6)
		"down": _actor.fall(d, t, false)
		"sit": _actor.sit(d, 0.5)
	if frame == 44:
		Studio.picture("%02d-%s" % [index + 1, pose])
	if frame == 59:
		_actor.queue_free()
	_step += 1

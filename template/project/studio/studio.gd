extends Node
## What lets the studio test a game without a person. The game calls `Studio.finish("won")` or
## `Studio.finish("lost")` when it ends. `bin/studio check` starts it with `-- --bot=<name>`:
## the bot.gd next to the scene then plays through the normal input actions, and the result is printed as JSON.
## A part has its own test room, `res://<part>/try.tscn`, with its own bot.gd next to it.
## `bin/studio shots` adds `--shots=<folder>`: pictures and the frame rate are taken on the way.

const KEYS := {
	"move_left": [KEY_A, KEY_LEFT], "move_right": [KEY_D, KEY_RIGHT], "move_up": [KEY_W, KEY_UP],
	"move_down": [KEY_S, KEY_DOWN], "action": [KEY_SPACE, KEY_ENTER],
}
const PAD := {
	"move_left": [JOY_AXIS_LEFT_X, -1.0], "move_right": [JOY_AXIS_LEFT_X, 1.0],
	"move_up": [JOY_AXIS_LEFT_Y, -1.0], "move_down": [JOY_AXIS_LEFT_Y, 1.0],
}

var bot_name := ""
var shots_dir := ""
var max_seconds := 240.0
var listening := false  # `bin/studio heard` wants to know what was played
var shot_times := PackedFloat32Array()
var _bot: RefCounted
var _time := 0.0
var _frames := 0
var _slowest := 0.0
var _slowest_at := 0.0
var _real_start := 0
var _done := false
var _seed := 7


func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	for action: String in KEYS:
		InputMap.add_action(action, 0.3)
		for key: Key in KEYS[action]:
			var event := InputEventKey.new()
			event.physical_keycode = key
			InputMap.action_add_event(action, event)
	for action: String in PAD:
		var motion := InputEventJoypadMotion.new()
		motion.axis = PAD[action][0]
		motion.axis_value = PAD[action][1]
		InputMap.action_add_event(action, motion)
	var button := InputEventJoypadButton.new()
	button.button_index = JOY_BUTTON_A
	InputMap.action_add_event("action", button)
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--bot="):
			bot_name = arg.trim_prefix("--bot=")
		elif arg.begins_with("--shots="):
			shots_dir = arg.trim_prefix("--shots=")
		elif arg.begins_with("--max-seconds="):
			max_seconds = arg.trim_prefix("--max-seconds=").to_float()
		elif arg.begins_with("--shot-times="):
			for part in arg.trim_prefix("--shot-times=").split(","):
				shot_times.append(part.to_float())
		elif arg == "--heard":
			listening = true
		elif arg.begins_with("--seed="):
			_seed = arg.trim_prefix("--seed=").to_int()
	if bot_name:
		seed(_seed)
		_real_start = Time.get_ticks_usec()


func is_bot() -> bool:
	return bot_name != ""


## How long the test player has been playing, in game time.
func time() -> float:
	return _time


## For bots: holds an action down, or lets it go.
func press(action: String, on: bool) -> void:
	if on != Input.is_action_pressed(action):
		if on:
			Input.action_press(action)
		else:
			Input.action_release(action)


func finish(outcome: String, stats := {}) -> void:
	if not is_bot() or _done:
		return
	_done = true
	if shots_dir:
		await get_tree().create_timer(0.6).timeout
		await _shot("end")
	var real := (Time.get_ticks_usec() - _real_start) / 1000000.0
	if listening:
		print("STUDIO heard " + JSON.stringify(Sounds.heard))
	print("STUDIO " + JSON.stringify({
		"bot": bot_name, "outcome": outcome, "seconds": snappedf(_time, 0.1), "stats": stats,
		"fps": snappedf(_frames / maxf(real, 0.001), 0.1), "slowest_ms": snappedf(_slowest * 1000.0, 0.1),
		"slowest_at": snappedf(_slowest_at, 0.1),
	}))
	await _silence()
	get_tree().quit()


## A sound that is still playing when the game closes is reported as an error, so stop them all first.
func _silence() -> void:
	get_tree().paused = true  # and nobody starts a new one
	for player: Node in get_tree().root.find_children("*", "AudioStreamPlayer", true, false):
		(player as AudioStreamPlayer).stop()
		(player as AudioStreamPlayer).stream = null
	for i in 8:
		await get_tree().process_frame
		OS.delay_msec(60)  # the sound thread lets go in real time, not game time


func _physics_process(delta: float) -> void:
	if not is_bot() or _done:
		return
	var scene := get_tree().current_scene
	if not _bot:
		_bot = load(scene.scene_file_path.get_base_dir().path_join("bot.gd")).new()
	_time += delta
	_bot.call("tick", scene, bot_name, _time)
	if _time > max_seconds:
		finish("timeout")


func _process(delta: float) -> void:
	if not is_bot() or _done:
		return
	_frames += 1
	if _frames > 30:
		if delta > _slowest:
			_slowest = delta
			_slowest_at = _time
	if shots_dir and shot_times.size() and _time >= shot_times[0]:
		var at := shot_times[0]
		shot_times.remove_at(0)
		_shot("%ds" % int(at))


## For a bot that knows when something is worth a picture.
func picture(label: String) -> void:
	if shots_dir:
		_shot(label)


func _shot(label: String) -> void:
	await RenderingServer.frame_post_draw
	var image := get_viewport().get_texture().get_image()
	@warning_ignore("integer_division")
	var times := maxi(1, 1920 / image.get_width())  # a small picture gets bigger pixels, a large one stays as it is
	image.resize(image.get_width() * times, image.get_height() * times, Image.INTERPOLATE_NEAREST)
	image.save_png("%s-%s.png" % [shots_dir, label])

class_name Controls
extends RefCounted
## Every key, mouse and pad button of the game. Moving is WASD, looking is the mouse or the arrows.
## A game takes out what it does not need.

const MAP := {
	"look_left": [[KEY_LEFT], [], [], [JOY_AXIS_RIGHT_X, -1.0]],
	"look_right": [[KEY_RIGHT], [], [], [JOY_AXIS_RIGHT_X, 1.0]],
	"look_up": [[KEY_UP], [], [], [JOY_AXIS_RIGHT_Y, -1.0]],
	"look_down": [[KEY_DOWN], [], [], [JOY_AXIS_RIGHT_Y, 1.0]],
	"sprint": [[KEY_SHIFT], [], [JOY_BUTTON_LEFT_STICK], []],
	"jump": [[KEY_SPACE], [], [JOY_BUTTON_A], []],
	"crouch": [[KEY_C], [], [JOY_BUTTON_B], []],
	"prone": [[KEY_X], [], [JOY_BUTTON_RIGHT_SHOULDER], []],
	"use": [[KEY_F], [MOUSE_BUTTON_LEFT], [], [JOY_AXIS_TRIGGER_RIGHT, 1.0]],
	"aim": [[KEY_Q], [MOUSE_BUTTON_RIGHT], [], [JOY_AXIS_TRIGGER_LEFT, 1.0]],
	"view": [[KEY_V], [], [JOY_BUTTON_Y], []],
	"interact": [[KEY_E], [], [JOY_BUTTON_X], []],
}


static func bind() -> void:
	for action: String in ["move_left", "move_right", "move_up", "move_down"]:
		for event in InputMap.action_get_events(action):
			if event is InputEventKey and (event as InputEventKey).physical_keycode in [KEY_LEFT, KEY_RIGHT, KEY_UP, KEY_DOWN]:
				InputMap.action_erase_event(action, event)
	for action: String in MAP:
		if InputMap.has_action(action):
			continue
		InputMap.add_action(action, 0.2)
		for key: Key in MAP[action][0]:
			var event := InputEventKey.new()
			event.physical_keycode = key
			InputMap.action_add_event(action, event)
		for button: MouseButton in MAP[action][1]:
			var event := InputEventMouseButton.new()
			event.button_index = button
			InputMap.action_add_event(action, event)
		for button: JoyButton in MAP[action][2]:
			var event := InputEventJoypadButton.new()
			event.button_index = button
			InputMap.action_add_event(action, event)
		if MAP[action][3]:
			var event := InputEventJoypadMotion.new()
			event.axis = MAP[action][3][0]
			event.axis_value = MAP[action][3][1]
			InputMap.action_add_event(action, event)


## Which way to walk: x is right, y is towards the camera.
static func stick() -> Vector2:
	return Input.get_vector("move_left", "move_right", "move_up", "move_down", 0.2)

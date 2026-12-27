extends Node
## The empty game: a title and a start. Everything here is there to be replaced, except `state`, which the test
## players look at. When the real game ends, call `Studio.finish("won")` or `Studio.finish("lost")`.

enum { TITLE, PLAY }

var state := TITLE
var _words := Label.new()


func _ready() -> void:
	_words.set_anchors_preset(Control.PRESET_FULL_RECT)
	_words.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_words.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_words.add_theme_font_size_override("font_size", 48)
	_words.text = "%s\n\nPress Space" % ProjectSettings.get_setting("application/config/name")
	add_child(_words)


func _process(_delta: float) -> void:
	if state == TITLE and Input.is_action_just_pressed("action"):
		state = PLAY
		_words.text = "Nothing here yet"

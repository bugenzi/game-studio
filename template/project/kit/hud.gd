class_name Hud
extends CanvasLayer
## Words over the picture: a title, speech and a hint. It sits under the dither layer, so the letters get the
## same grain as the film. `wide` draws black bars for a scene that you only watch.

const GOLD := Color(0.93, 0.80, 0.50)
const PALE := Color(0.86, 0.84, 0.80)
const FONT := preload("res://fonts/STIXGeneralItalic.ttf")
const SIZE := Vector2(640, 360)

var title: Label
var speech: Label
var hint: Label
var wide := false
var _fade: ColorRect
var _flash: ColorRect
var _bars: Array[ColorRect] = []
var _bar := 0.0


func _init() -> void:
	layer = 0
	_flash = _cover(Color(0.6, 0.02, 0.02, 0.0))
	_fade = _cover(Color(0, 0, 0, 0))
	for i in 2:
		var bar := ColorRect.new()
		bar.color = Color.BLACK
		bar.size = Vector2(SIZE.x, 0)
		add_child(bar)
		_bars.append(bar)
	title = _text(44, 58, GOLD)
	speech = _text(250, 18, GOLD)
	speech.size.y = 62
	speech.vertical_alignment = VERTICAL_ALIGNMENT_BOTTOM
	hint = _text(327, 13, PALE)


func clear() -> void:
	for node: Label in [title, speech, hint]:
		node.text = ""


## 1 is black.
func fade(amount: float) -> void:
	_fade.color.a = amount


func flash(amount: float) -> void:
	_flash.color.a = amount


func _cover(color: Color) -> ColorRect:
	var rect := ColorRect.new()
	rect.color = color
	rect.set_anchors_preset(Control.PRESET_FULL_RECT)
	rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(rect)
	return rect


func _text(y: float, pixels: int, color: Color) -> Label:
	var node := Label.new()
	var look := LabelSettings.new()
	look.font = FONT
	look.font_size = pixels
	look.font_color = color
	look.outline_size = 3 if pixels < 30 else 6
	look.outline_color = Color(0.03, 0.025, 0.02, 0.95)
	look.line_spacing = -0.62 * pixels
	node.label_settings = look
	node.position = Vector2(0, y)
	node.size = Vector2(SIZE.x, 20)
	node.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	node.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(node)
	return node


func _process(delta: float) -> void:
	_bar = move_toward(_bar, 40.0 if wide else 0.0, delta * 60.0)
	_bars[0].size.y = roundf(_bar)
	_bars[1].size.y = roundf(_bar)
	_bars[1].position.y = SIZE.y - roundf(_bar)

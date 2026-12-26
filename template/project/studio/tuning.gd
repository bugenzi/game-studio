extends Node
## The board's sliders. `Tuning.value("player_speed", 5.0)` gives the current value. In the browser
## the game asks the board every second, so a slider changes a running game.

signal changed

var _values := {}
var _http: HTTPRequest
var _url := ""


func _ready() -> void:
	var file := FileAccess.open("res://tuning.json", FileAccess.READ)
	if file:
		_take(file.get_as_text())
	if not OS.has_feature("web"):
		return
	var path: String = str(JavaScriptBridge.eval("location.pathname"))
	var parts := path.split("/", false)
	if parts.size() < 2 or parts[0] != "play":
		return
	_url = "%s/api/games/%s/tuning" % [str(JavaScriptBridge.eval("location.origin")), parts[1]]
	_http = HTTPRequest.new()
	add_child(_http)
	_http.request_completed.connect(func(_result: int, code: int, _headers: PackedStringArray, body: PackedByteArray) -> void:
		if code == 200:
			_take(body.get_string_from_utf8()))
	var timer := Timer.new()
	timer.wait_time = 1.0
	timer.autostart = true
	timer.timeout.connect(func() -> void:
		if _http.get_http_client_status() == HTTPClient.STATUS_DISCONNECTED:
			_http.request(_url))
	add_child(timer)


func value(key: String, fallback: float) -> float:
	return float(_values.get(key, fallback))


func _take(text: String) -> void:
	var parsed: Variant = JSON.parse_string(text)
	if parsed is Dictionary and parsed != _values:
		_values = parsed
		changed.emit()

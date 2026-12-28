class_name Sounds
extends Node
## Plays what is in res://sounds. A sound that has not been made yet is silent and breaks nothing.

## What a test player heard: the second, the sound, how loud, and whether it runs on. For `bin/studio heard`.
static var heard: Array[Array] = []

var _loops := {}


func play(sound: String, volume := 0.0, wobble := 0.05) -> void:
	_note(sound, volume, false)
	var stream := _stream(sound)
	if not stream or volume < -45.0:
		return
	var node := _player(stream, volume)
	node.pitch_scale = randf_range(1.0 - wobble, 1.0 + wobble)
	node.finished.connect(node.queue_free)
	node.play()


## One of step1, step2, step3, so that the same sound is never heard twice in a row.
func any(sound: String, many: int, volume := 0.0, wobble := 0.08) -> void:
	play("%s%d" % [sound, randi_range(1, many)], volume, wobble)


## Music and wind run all the time and only get louder or quieter. -80 is off.
func loop(sound: String, volume: float) -> void:
	_note(sound, volume, true)
	if not _loops.has(sound):
		var stream := _stream(sound)
		_loops[sound] = _player(stream, volume)
		if stream:
			(_loops[sound] as AudioStreamPlayer).play()
	(_loops[sound] as AudioStreamPlayer).volume_db = volume


func _note(sound: String, volume: float, runs_on: bool) -> void:
	if not Studio.listening:
		return
	if runs_on:  # a loop is set again and again, only a change is worth a line
		for i in range(heard.size() - 1, -1, -1):
			if heard[i][3] and heard[i][1] == sound:
				if absf(heard[i][2] - volume) < 0.5:
					return
				break
	heard.append([snappedf(Studio.time(), 0.01), sound, snappedf(volume, 0.1), runs_on])


func _player(stream: AudioStream, volume: float) -> AudioStreamPlayer:
	var node := AudioStreamPlayer.new()
	node.stream = stream
	node.volume_db = volume
	add_child(node)
	return node


func _stream(sound: String) -> AudioStream:
	var path := "res://sounds/%s.wav" % sound
	return load(path) as AudioStream if ResourceLoader.exists(path) else null

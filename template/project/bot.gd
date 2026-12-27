extends RefCounted
## The test players, for `bin/studio check` and `bin/studio shots`. They press the same keys a person does.
## A real game needs one that wins each way there is to win, one that must lose, one for every rule, and `tour`,
## which takes a picture of everything worth seeing with `Studio.picture("name")`.


func tick(game: Node, bot_name: String, time: float) -> void:
	match bot_name:
		"start":
			Studio.press("action", time > 0.5)
			if game.state == game.PLAY and time > 1.0:
				Studio.finish("started")

# Walking

Someone you see, with legs: standing, crouching, crawling, running, sprinting, jumping, climbing, diving and falling, with
weight, a camera and footsteps. For any game with a person in it, whatever it looks like. A game about a car, a ball or a
card table does not need it.

`bin/studio add <game> walking` copies it into the game. From then on it belongs to that game: change anything.

| File in `project/walking/` | What |
|------|------|
| `gaits/*.json` | How someone walks. One file for each way of walking |
| `person.gd` | The body. `Person.new(model, "heavy")` for anyone in the game |
| `walker.gd` | The one you play: speed, jumping, climbing, breath. `Walker.new(model, "person")` |
| `shot.gd` | The camera. The frames at the top are distance, height, side and field of view |
| `controls.gd` | Keys, mouse and gamepad. Take out what the game does not use |
| `try.tscn`, `try.gd` | A bare room to try it in, and the example of how a game uses all this |
| `../../art/figure.py` | A person to start from. Change the body and the clothes, keep the names of the joints |

`Walker` knows nothing about the game. Set `ground`, `shot`, `slow`, `lungs`, `jump`, `gravity`, and answer the signals
`stepped`, `landed` and `did` with sounds and marks. The slider `player_speed` is its running speed.

## A way of walking for each character

Nobody in a game has to walk like `person`. Ask the designer how each character moves, and write it on the card
`characters`. Then make a file in `gaits/`: `like` names the file it starts from, and only the numbers that differ follow.

```json
{ "about": "An old man, careful on ice", "like": "person", "try": [0.8], "kick": 0.5, "lean": [0.2, 0.3], "arms_swing": [0.1, 0.3] }
```

| Number | What it does |
|--------|------|
| `length` | Metres for two steps, at each speed: `[[speed, metres], ...]`. Shorter means quicker little steps |
| `on_ground` | How much of the time a foot stands, at each speed. Above 0.5 is walking, below it both feet leave the ground |
| `lands_ahead` | How far in front of the hips a foot lands. Too much looks like the legs run ahead of the body |
| `heel`, `toe_off` | How the foot lands (below 0 on the heel) and how far it tips before it leaves |
| `kick` | How high the feet come up. 1 is a person, 0.3 shuffles |
| `to_the_middle` | How narrow the track is. Below 0 is wide-legged |
| `bob`, `sway` | Up and down, and from side to side |
| `hips_turn`, `hips_tilt`, `shoulders_turn` | How much the body turns with every step |
| `lean`, `arms_swing`, `elbows_bend` | Leaning forward, the arms |
| `swing` | The path of the foot through the air. Rarely needs a change |
| `try` | The speeds the test looks at |

Two numbers in a list are slow and fast. Lengths are for hips 0.95 m high and grow with the model, so a child and a giant
can use the same file. `person.take("limp")` changes it while the game runs: a wound, a heavy load, fear.

A limp needs a left and a right side that differ, and an animal needs four legs. The numbers can't do either: change
`person.gd` in the game, or animate the model in Blender and play that.

## Is it right?

`bin/studio shots <game> walking/gait 1` draws one stride of every way of walking from the side, eight moments next to each
other, into `.studio/shots`. **Look at every picture.** The same test measures what an eye calls odd: a foot that lands too
far ahead, slides or jumps. A creature that should look wrong may break those limits: change them in the game's `bot.gd`.

- The hips are over the foot that carries the weight. The legs are never both in front of the body.
- Running, the heel comes up behind, almost to the seat, and the knee leads the way back.
- Legs follow their feet without delay. Only arms, head and coat may be late.

## The camera

A small figure in a large place looks like cinema: horizon a little above the middle, empty space in front of the figure.
That is one choice. From above, from the side or through the eyes are others, and the card `controls` says which.

In a PS1 game, run `bin/studio sound <game>` once after adding this part, so that its footsteps get the same grit.

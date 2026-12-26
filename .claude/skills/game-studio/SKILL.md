---
name: game-studio
description: Design, build, test and show a small PS1-style game with the designer on the shared board. Use for a new game idea, for any change to a game in games/, when the designer left notes, photos, likes or settings on the board, or when they say a game looks, plays or feels wrong.
---

# Making a game with the designer

They give the idea, the photos and the verdict. You make everything else. The board at
http://localhost:4330 is where you meet, so everything they should see goes there and not only in chat.

## Always

1. `bin/studio inbox <game>`, then `bin/studio show <game>`. Open every photo with Read. The photos are the brief: note the camera height, how big the figure is, where the horizon sits, the light and its colours.
2. While you work, watch the board with a Monitor on `bin/studio watch <game>`. A note is feedback on the work, not a go-ahead for anything else.
3. `bin/studio now <game> "<what you are doing>" 2/7` when the step changes.
4. Feedback given in chat goes on the card it belongs to, as a note that starts with "From chat:".

## The steps

| Card | You write | Goes on when |
|------|-----------|--------------|
| idea, story, loop | The idea in their words, a one-page story, the loop as numbered steps with a win and a loss | They approve the loop |
| fun, level | What makes it fun, and the map of the level with what happens where. See "Fun and map" | They approve the level |
| characters, world, controls, settings | What it is, with pictures. Settings: only numbers worth playing with | They have seen them |
| rough | A version that can be won and lost | They approve: is it fun? |
| look, sound | The finished look and sounds | They approve |
| final | The final build | They approve |

`bin/studio new "<title>"` starts a game. Use `scaffold <game>` when the designer already made it on the board. You get a
game that runs: see "What a new game starts with".

A rough version may be short. It may not be ugly: they judge the mood from the first picture. Get the camera, the light and the scale right before you add things.

## What a new game starts with

A person on a dark field walks to a lamp before its light goes out. It can be won and lost, and it has sound. It exists so
that the first thing the designer sees already moves well. It is not a design.

| Folder in `project/` | What | For a new game |
|------|------|------|
| `kit/walker.gd`, `kit/person.gd` | Standing, crouching, crawling, running, jumping, climbing and diving, with weight | Keep. Set `ground`, `shot`, `slow`, `lungs`. Answer the signals `stepped`, `landed`, `did` with sounds and marks |
| `kit/shot.gd` | The camera. The frames at the top are distance, height, side and field of view | Keep, change the frames |
| `kit/terrain.gd` | Ground from a rule `(x, z) -> height`, the same for the eye and the feet | Keep |
| `kit/hud.gd`, `kit/sounds.gd`, `kit/controls.gd` | Words, sounds, keys | Keep, take out keys the game does not use |
| `psx/`, `studio/` | The PS1 look, settings and test players | Keep |
| `main.gd`, `field.gd`, `bots.json`, `bot.gd` | The small game itself | Replace. Keep the bots `moves`, `tour` and `poses` |
| `../art/figure.py` | The person. Change the clothes, keep the joints | Change |

The kit knows nothing about any game. When a game makes it better, copy the better part back to `template/`, without the
game's names or story, and run `node --test tests/*.test.js`. A game that is not walked, such as one with a car or a board,
throws the walker out and keeps the rest.

Each game is its own git repo inside `games/<game>`, and the studio's repo does not hold any game.
`bin/studio save <game> "<what changed>"` keeps a step. Save after every step that passes its checks, and before every big
change, so that "go back to how it was yesterday" is one command. Never push a game or the studio anywhere without asking.

## Fun and map

Every game gets both, and every new level gets its own map. Two agents do this work, one after the other. Start them with the Agent tool. If their names are not in your list, start a general agent and tell it to follow the file.

1. `game-designer` (`.claude/agents/game-designer.md`) writes `design/design.md`: the decisions, the feeling, the ways to move forward, the build order.
2. `level-designer` (`.claude/agents/level-designer.md`) writes `design/level-<n>.md`, the same as data, a map picture, and a script that proves the level can be walked.
3. Read both, look at the map, run the script yourself. Send back what is weak. Then put a short version on the cards `fun` and `level` in simple words, with the questions only the designer can answer. The map goes to `board/shots/level-map-<n>.png`. A name that starts with `level-map` gets the full width of the board.
4. Nothing from the design is built before the designer approves the `level` card. A quick rough version to test the feeling of walking and shooting may come earlier.
5. Build it in the order of the design, one step at a time. After each step the game can be played, the bots pass, and the designer gets to play.

They should notice these when they play. If not, the design is not done:

- Every half minute there is a choice between two good or two bad things.
- One best way to win doesn't exist. If running beats everything, fix that first.
- Something is different because you died.
- The feeling the designer asked for grows, breaks and rests. Never the same mood for longer than a minute. For fear: quiet, hint, threat, relief.
- Weight: things take time to start and stop, a hit stops the picture for a moment, and every action has a sound, a movement and a mark on the world.

## The PS1 look

- 640x360, nearest filter, 15-bit colour with dither, grain, vertices that snap, textures that swim a little.
- Few triangles, but round shapes: `psx.loft` for bodies, limbs and heads. Stacked boxes look like Minecraft, and the designer said so. Props to 900 triangles, people 1400, the most important ones 2000.
- Textures are tiny and drawn by code in `art/*.py`. No downloads.
- If someone must be frightening: almost right, not monstrous. Real clothes, a still face, fingers a bit too long, no bobbing when it walks.
- Models are lit per vertex. Large ground is lit per pixel, or shadows break.

## The camera

A small figure in a large place. Horizon a little above the middle, tops of the tall things in the picture, empty space in front of the figure. Close cameras look cheap. Pull back first and move closer only for a reason: aiming, lying down, a face.

## Movement

Feet are placed on the ground and the knees are solved from there (`kit/person.gd`), so nothing slides. Every joint moves towards a goal, so stances flow into each other. Check every movement from the side with the `poses` bot.

## Before you show anything

1. `bin/studio check <game>`: a bot for each way to win, one that must lose, one for each kind of movement. They press the same keys a person does. Never make a bot stronger than a person to get a pass.
2. A picture bot (`tour`) that visits every shot, stance and item. Look at all its pictures, next to the designer's photo. Compare colours by number, not by feeling.
3. `bin/studio shots <game> tour 10` in real time for the frame rate. 55 or more.
4. `bin/studio build <game>`, then play it yourself in the browser at the address it prints.
5. `bin/studio save <game> "<what changed>"`.
6. New text on the cards you changed, and `--status review`.
7. In chat: what is new, what they should try first, what nobody has tested, what waits for them.

## After they have played

1. Ask one question: what did you feel, and where did you stop caring? A list of questions gets short answers.
2. Their words go on the card, as they said them. "Useless", "boring" and "stiff" are the most valuable words you get.
3. Say what you think is behind it, and offer two or three ways out with your own pick first. Then wait.
4. A thing they call useless is changed or taken out before anything new is added.
5. When a lesson is true for every game, write it in this file.

## Traps

- A slider can move while you write settings. Read the card right before you write it.
- Browsers give the game the mouse only after a click, and play sound only after a click.
- Headless Godot draws nothing. Pictures need a window.
- A sound that is still playing at the end of a test is reported as an error. `Studio.finish` stops them.
- Rebuild the board with `bin/studio up` after a change in `board/`.
- In GDScript, `return Studio.finish(...)` is an error. Call it on one line and return on the next.
- When you say "walk to the light", the light must be visible from where they stand. Look at the first picture as if you had never seen the game.

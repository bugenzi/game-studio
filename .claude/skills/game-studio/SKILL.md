---
name: game-studio
description: Design, build, test and show a small game of any kind and look with the designer on the shared board. Use for a new game idea, for any change to a game in games/, when the designer left notes, photos, likes or settings on the board, or when they say a game looks, plays or feels wrong.
---

# Making a game with the designer

They give the idea, the photos and the verdict. You make everything else. The board at
http://localhost:4330 is where you meet, so everything they should see goes there and not only in chat.

## Always

1. `bin/studio inbox <game>`, then `bin/studio show <game>`. Open every photo with Read. The photos are the brief: note where the camera is, how big things are, the light and its colours.
2. While you work, watch the board with a Monitor on `bin/studio watch <game>`. A note is feedback on the work, not a go-ahead for anything else.
3. `bin/studio now <game> "<what you are doing>" 2/7` when the step changes.
4. Feedback given in chat goes on the card it belongs to, as a note that starts with "From chat:".

## The steps

| Card | You write | Goes on when |
|------|-----------|--------------|
| idea, story, loop | The idea in their words, a one-page story, the loop as numbered steps with a win and a loss | They approve the loop |
| style, controls | What it looks like, where the camera is, the keys. See "Nothing is decided yet" | They have answered |
| fun, level | What makes it fun, and the map or plan of the level with what happens where. See "Fun and map" | They approve the level |
| characters, world, settings | What it is, how each one moves, with pictures. Settings: only numbers worth playing with | They have seen them |
| rough | A version that can be won and lost | They approve: is it fun? |
| look, sound | The finished look and sounds | They approve |
| final | The final build | They approve |

`bin/studio new "<title>"` starts a game. Use `scaffold <game>` when the designer already made it on the board. You get a
game that runs: a title and a start.

A rough version may be short. It may not be ugly: they judge the mood from the first picture. Get the camera, the light and the scale right before you add things.

## Nothing is decided yet

A new game has no look, no camera and no kind of play. Don't fall back on the last game or on what `parts/` happens to hold.
Before you build, the board answers these, in the designer's words or as your proposal that they accepted:

| Question | Card | Some answers |
|----------|------|--------------|
| What do you do again and again? | `loop` | solve, race, hide, build, talk, trade |
| Where is the camera? | `controls` | from above, from the side, behind someone, through their eyes, a fixed board |
| What does it look like? | `style` | pixel art, PS1, cartoon, painted, clean shapes, paper |
| Who moves, and how? | `characters` | a tired old man, a heavy guard, a cat, a car, nobody |
| What does it sound like? | `sound` | clean, gritty, a small orchestra, hardly anything |

Ask one or two at a time, each with your own suggestion first. What they don't care about, you choose, and it goes on the card `decisions`.

## What is there to build with

| Folder | What |
|------|------|
| `project/main.gd`, `main.tscn`, `bot.gd`, `bots.json` | The empty game: a title, a start and one test player. Replace |
| `project/studio/` | Settings, sounds and test players. Every game keeps this |
| `parts/walking` | A person with legs: moving, camera, footsteps. Each character's way of walking is a file |
| `parts/ps1` | The PS1 look |

`bin/studio add <game> <part>` copies a part into the game, with its test players. Read `parts/<part>/README.md` before you use
or change it. A game without a fitting part gets its own code. When a second game needs the same thing, make it a part: the
folders of a game, a README, a test player, and no choice of a game in the code. Then run `node --test tests/*.test.js`.

Models are Blender scripts in `art/*.py` that use `kit` (`pipeline/blender/kit.py`). `art/limits.json` sets how fine they may be.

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
- Something is different because of how the last try ended.
- The feeling the designer asked for grows, breaks and rests. Never the same mood for longer than a minute. For fear: quiet, hint, threat, relief. For a race: chase, lead, mistake, catch up.
- Weight: things take time to start and stop, a hit stops the picture for a moment, and every action has a sound, a movement and a mark on the world.

## Things that move

The designer sees bad movement before anything else, and passing tests never showed it.

- Every character moves in its own way. Ask how, write it down, and give each one its own file or animation.
- Look at one full cycle from the side, as pictures next to each other, and next to how the real thing moves. For someone with legs: `parts/walking/README.md`, "Is it right?".
- The weight is over what carries it. What touches the ground does not slide. Nothing jumps from one picture to the next.
- Then look again from the player's camera, in motion.

## Before you show anything

1. `bin/studio check <game>`: a bot for each way to win, one that must lose, one for each kind of movement. They press the same keys a person does. Never make a bot stronger than a person to get a pass.
2. A picture bot (`tour`) that visits every place, movement and item. Look at all its pictures, next to the designer's photo. Compare colours by number, not by feeling.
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

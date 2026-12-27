# Game studio

A small factory for making games with Claude. You are the game designer: you bring ideas and photos, play the
builds and decide. Claude does the rest: story, code, 3D models, levels, music, sound effects and testing.

You meet on a board at <http://localhost:4330>. It looks like a Miro board: cards for the story, the characters,
the world and the settings, your photos, sticky notes, pictures from the game, and the game itself, playable.

The studio can make any number of games. They share the tools and the starter, and nothing else.

## Start

On a new Mac, follow [docs/setup.md](docs/setup.md) once. After that:

```bash
bin/studio up
```

Then open <http://localhost:4330>, open Claude Code in this folder and say what you want to make. For example:

> New game: you are the last lighthouse keeper, and something comes up the stairs. It should feel lonely.

## What a new game starts with

Almost nothing, on purpose: a title, a start button, and the tools to test it. No look, no camera and no kind of play. It can
become a puzzle, a racing game or a story, flat or 3D. You decide that on the board, on the cards "Gameplay loop",
"Controls and camera" and "The look".

What many games need lies ready in `parts`, and Claude adds it only when your game wants it:

| Part | What |
|------|------|
| `walking` | A person who walks, runs, crouches, crawls, climbs and dives, with a camera and footsteps. How each character walks is its own small file, so an old man, a guard and a monster can all move differently |
| `ps1` | The look of a PlayStation 1 game |

A game gets its own copy of a part and can change everything in it.

## The steps

Idea → story, look and **loop** → **fun and map** → characters, world, controls → **rough version: is it fun?** →
**look and sound** → **final version**. Claude never goes past a step in bold without your approval.

For "fun and map" two extra agents work for you. The game designer decides what makes the game deep, what you feel and how
you move forward. The level designer draws the map or the plan: places, ways through, rounds, what waits where. You get both
on the board, with a picture, before anything is built.

## What you do on the board

| You | What happens |
|-----|--------------|
| Write a note on a card | It is saved on the card. If Claude is working and watching, it sees the note within a second. If not, it reads your notes first thing next time. |
| Press **Ask for changes** | The same, and the card is marked as Claude's turn. |
| Press **Approve** | The step is done. Only you can do this. If Claude changes an approved card later, it goes back to you. |
| Like or reject a picture or a sound | Claude keeps it, or makes it again. |
| Move a slider | The game uses your number. Claude cannot change a number you set. |
| Add a photo or a sticky note | Claude looks at it before it goes on. |

A note does not start Claude by itself. Claude has to be open.

## Going back

Every game has its own history. Claude saves it after each step that works, so you can say "go back to how it was before the
bridge". It is saved on this Mac only. Nothing is uploaded unless you ask for it.

## What runs where

- The board runs in Docker, on this Mac only. It can only see the `games` folder.
- Blender makes the 3D models, Godot is the game engine, and two sound models make the sound. All three run
  directly on the Mac, because they need its graphics chip.

`bin/studio doctor` tells you if anything is missing. `bin/studio` alone lists every command.

## Music and sound effects

Claude writes in words what a sound should be, and two free AI models on your Mac make it. Nothing is sent anywhere, and there
is no account and no price for each sound.

| | Model | Licence | Time |
|---|-------|---------|------|
| Sound effects | [MOSS-SoundEffect](https://huggingface.co/appautomaton/openmoss-sound-effect-mlx) | Apache 2.0 | 2 to 5 seconds each |
| Music | [ACE-Step 1.5](https://github.com/ace-step/ACE-Step-1.5) | MIT | About as long as the piece plays |

They are not in this repo, because they are 17 GB. [docs/setup.md](docs/setup.md) says how to get them. Without them everything
else works, and the part `walking` brings its own footsteps, but Claude can't make a new sound.

Claude cannot hear. It measures each sound and looks at it as a picture, so your "Good" or "No" on the board decides.

## Folders

| Folder | What |
|--------|------|
| `template` | What every new game starts with |
| `parts` | What a game can add: a way to move, a look |
| `.claude` | How Claude works here: the steps, the sound guide, the two design agents |
| `board`, `pipeline`, `tests` | The studio itself |
| `games/<game>` | One game, in its own git repo. This repo does not contain them |
| `games/<game>/board` | Everything you see on the board: cards, notes, photos, pictures, sounds |
| `games/<game>/design` | The game design and the maps |
| `games/<game>/art` | The 3D models, as Blender scripts |
| `games/<game>/sound` | The descriptions the sounds are made from |
| `games/<game>/project` | The Godot project |

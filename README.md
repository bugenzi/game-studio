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

Not an empty screen. In the first minute there is a person who walks, runs, crouches, crawls, climbs and dives, a camera,
night light, footsteps, wind, a start screen, a way to win and a way to lose, and test players who prove it. From there
Claude replaces the field and the lamp with your idea.

## The steps

Idea → story and **loop** → **fun and map** → characters, world, controls → **rough version: is it fun?** →
**look and sound** → **final version**. Claude never goes past a step in bold without your approval.

For "fun and map" two extra agents work for you. The game designer decides what makes the game deep, what you feel and how
you move forward. The level designer draws the map: terrain, ways through, what waits where. You get both on the board, with
a picture of the map, before anything is built.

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
lamps". It is saved on this Mac only. Nothing is uploaded unless you ask for it.

## What runs where

- The board runs in Docker, on this Mac only. It can only see the `games` folder.
- Blender makes the 3D models, Godot is the game engine, and two sound models make the sound. All three run
  directly on the Mac, because they need its graphics chip.

`bin/studio doctor` tells you if anything is missing. `bin/studio` alone lists every command.

## Folders

| Folder | What |
|--------|------|
| `template` | What every new game starts with |
| `.claude` | How Claude works here: the steps, the sound guide, the two design agents |
| `board`, `pipeline`, `tests` | The studio itself |
| `games/<game>` | One game, in its own git repo. This repo does not contain them |
| `games/<game>/board` | Everything you see on the board: cards, notes, photos, pictures, sounds |
| `games/<game>/design` | The game design and the maps |
| `games/<game>/art` | The 3D models, as Blender scripts |
| `games/<game>/sound` | The descriptions the sounds are made from |
| `games/<game>/project` | The Godot project |

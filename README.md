# Game Studio: you design, Claude builds

Make a game without writing code. You bring the idea, photos and your taste, play the builds and decide. Claude does the rest:
story, code, 3D models, levels, music, sound effects and testing.

You meet on a board in your browser, a bit like a Miro board. Everything about the game is there, and you can play it there too.
Any style and any kind of game: nothing is chosen until you choose it.

![The board: a card with an Approve button and pictures of the game, each with a Good and a No button](docs/pictures/board.jpg)

## See what comes out

Most of these pictures are from one small horror game that was made here and is still in the works. Its designer wanted it dark
and like a PlayStation 1 game. Yours can look and play completely differently. The game itself is not in this repo.

**The game**

![Six scenes: walking off into the snow, a table in a dark hall, strangers coming after you, crossing the light of a lamp, running, sneaking](docs/pictures/game.jpg)

**The level**, planned as a map before anything is built. The level designer agent draws it, with the ways through and the places
where it gets tense:

![A map of the level with four ways through, the heights and how tense each place is](docs/pictures/map.jpg)

**The 3D models**, made in Blender:

![A person with a backpack in mid-step, an old man, a man in a coat walking, bread, a car, a kiosk, a tram and a tree](docs/pictures/models.jpg)

**The movement**. Each way of walking is a small file, so every character can have its own. This is the plain figure that a new
game can start with, without the PlayStation look:

![The same figure walks and runs in three ways: a healthy person, someone heavy, someone stiff](docs/pictures/walks.gif)

**The sound**. Claude writes what it should sound like, and an AI model on your Mac makes it. Click the picture for a film of 33
seconds with a door, a step, a lamp, a shot and music:

[![The words the music was made from, and a picture of how it sounds](docs/pictures/sound.jpg)](docs/pictures/sound.mp4)

**You decide**. Move a slider and the running game changes. Press "Good" or "No" on every picture and every sound:

<img src="docs/pictures/decide.png" width="640" alt="Sliders for speed, distance and numbers, and a list of sounds with Good and No buttons">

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

Idea → story, look and **loop** → a first thing to try → **fun and map** → characters, world, controls →
**rough version: is it fun?** → **look and sound** → **final version**. Claude never goes past a step in bold without your approval.

**Say it the way you talk.** Half a sentence, three ideas at once, "like that one game but sad". Claude keeps your words and writes under them, on one page, how it
understood you: what you do every few seconds, how you lose, what it takes from the games you named, and what it only guessed.

**The first thing to try** is one empty room with the one thing you do in this game. If that isn't nice to do, no map will save it.

**Three agents work for you.**

| Agent | What it does |
|-------|--------------|
| Game designer | Finds what the game is about: one thing you do, few rules, and bets that can turn out wrong |
| Level designer | Plans how the places hang together, proves that nobody can get stuck, then draws the map |
| Critic | Knows nothing about who made it or why. Looks at a design, a level, the sound or a playable version and says where a player will stop. Its strongest objection comes to you with the work |

## How Claude checks its own work

You decide whether it is fun. Nothing here can do that for you. These find what is broken before you waste an evening on it:

| Command | What it finds |
|---------|---------------|
| `bin/studio runs` | Test players play the game many times, with a thing and without it. Does it change anything? Does a lazy way win? It says how big a difference has to be before it isn't luck |
| `bin/studio world` | Every order in which a player can find things. Can the game be finished, can anybody get stuck, is there a choice at all? |
| `bin/studio heard` | A whole run as sound. Which warning goes under in the music, what do you hear fifty times a minute? |

For hard games, runs like in a roguelike, and worlds that fold back on themselves there is a guide, `.claude/skills/hard-games`, with what we found in studies, in talks by
people who make such games, and in places that have nothing to do with games. It says for each thing how sure it is.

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
| `.claude` | How Claude works here: the steps, the guides for ideas, sound and hard games, the three agents |
| `board`, `pipeline`, `tests` | The studio itself |
| `games/<game>` | One game, in its own git repo. This repo does not contain them |
| `games/<game>/board` | Everything you see on the board: cards, notes, photos, pictures, sounds |
| `games/<game>/design` | The game design and the maps |
| `games/<game>/art` | The 3D models, as Blender scripts |
| `games/<game>/sound` | The descriptions the sounds are made from |
| `games/<game>/project` | The Godot project |

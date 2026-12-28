---
name: game-sound
description: Plan, make, judge and redo the music and sound effects of a studio game with the two sound models on this Mac. Use when a game needs sounds, when a player should hear a danger and doesn't, when the designer says "No" to a sound on the board or says something sounds bad, or when a sound must be added, changed, looped, or made louder or quieter.
---

# Sounds for a studio game

Every sound is one entry in `games/<game>/sound/sounds.json`: a description in plain words and a few settings. `bin/studio sound <game>` makes what changed, finishes it, checks it, and puts it in the game (`project/sounds`) and on the board (`board/sounds`). Never put a sound file there by hand.

You cannot hear. You can measure, look at pictures, and ask a machine what it hears. None of that says whether a sound is good. Only the designer decides that, on the board. Say plainly what nobody has listened to yet, and never approve the card or mark a sound yourself.

## First the plan, then the sounds

Before the first sound is made, write on the card `sound` what the player hears and why. One page:

1. **What they must hear.** Everything they act on: a danger that comes, something that has seen them, a thing that is ready or empty. Each gets
   `tells` in its entry, with what it says in plain words: `"tells": "it has seen you"`. If you can't write down what the player does
   differently after hearing it, it is mood, not a message. Most sounds are mood, and that is fine.
2. **Who makes room.** When a message comes, something else steps back: the music, the wind. Louder is not the answer. A message has its own
   pitch, one that nothing else in that moment has. Two messages never sound alike.
3. **How the music moves.** Two or three states (calm, hunted, after a death) and what switches them. It doesn't start again after every death: the player who
   dies twenty times hears the first ten seconds twenty times. Let it run on, or let it lose something each time.
4. **Where it is quiet.** Silence is planned like a sound. It is loudest right after something, and right before.
5. **What they will hear a hundred times**: steps, hits, the death. These get the most variants and the most care.

Nothing important is told by sound alone. Whoever plays without sound sees it too, at the same moment.

## The loop

1. Write or change the entry.
2. `bin/studio sound <game> <name> --takes 6` makes seeds 1 to 6 of it, without touching the game, and draws them in `.studio/sound/look/<name>-takes.png`. Several names in one call load the model only once.
3. Look at the picture. Pick the seeds that look like the sound (see below) and write them in the entry.
4. `bin/studio sound <game>`. It must end without ✗. Takes you already tried cost nothing. A second run says "nothing changed".
5. `bin/studio heard <game> <test player>`: does it work in a run? See "Proof".
6. Tell the designer which sounds are new.

## Proof

`bin/studio heard <game> <test player>` plays one run and puts together what a player heard, as measurements and as one long sound in
`.studio/heard`. Do it for the test player that lives longest and for one that dies.

- ✗ was played and doesn't exist: the game asks for a sound nobody made.
- ○ hard to hear: a message goes under. Let what is named there step back, or give the message another pitch. More volume comes last.
- ○ the very same file many times a minute: more variants, or play it less often.
- ○ nothing new to hear: is this silence meant, or was it forgotten?
- ○ never heard in this run: find the test player that hears it. If there is none, nobody has tested it.

Then start the agent `game-critic` for the part `sound`. What is left needs a person: give the designer the long sound and three moments with their second,
and ask what happened there, before they see it. If they can tell with closed eyes, the sound works.

## An entry

```json
"step": { "kind": "effect", "seconds": 1.2, "variants": 6, "seed": [1, 2, 5, 6, 8, 9], "one": true, "lead": 0.12, "longest": 0.5, "volume": -22, "text": "one single footstep of a heavy boot pressing into deep fresh snow, soft crunch and creak, close up, quiet" }
```

`"format"` at the top of the file is the sound of the whole game: `clean`, or `ps1` with half the sample rate and grit. The designer's look decides it.

- `text`: what a microphone would hear. See below.
- `tells`: what the player knows after hearing it. Only for messages, see the plan. Changing it makes nothing new.
- `kind`: `effect` or `music`. `seconds`: how long a take the model makes.
- `variants`: 6 makes `step1` to `step6`. `seed`: a number, or one per variant. Changing one seed redoes only that file.
- `volume`: how loud it sounds, in dB. A gunshot is -10, a footstep -22, wind and quiet music -26. The game code turns sounds down further, so do not go below -26 here.
- `one`: the take holds the event several times, keep only the clearest one. `lead`: its loudest moment comes at most this many seconds in (0.15 if left out), so that it is on time with the picture. `longest`: cut after this many seconds, with a fade.
- `loop`: true for music, wind, breathing. `overlap`: seconds of the end laid over the start (3 if left out).
- `speed`: 0.8 plays slower and lower, 1.2 faster and higher. 0.6 gives a light hit weight.
- `under`: the name of another sound to lay under this one. It rises at the loudest moment and settles. For a story in one sound, such as a lamp that ticks and then hums: the models make one thing at a time, never both in order.
- `echo`: this many seconds of echo from tall buildings around an open place, made by the command. The models cannot do it: their gunshots are gone after half a second.
- `bpm`, `key`: music only. Ask for "A minor" when it must be sad: the model plays that one reliably. With long descriptions in C minor, not one of ten takes had the sad third note.

## Words that work

- One event, its material, its distance, its place: "an empty tin can is kicked and skitters away over ice, hollow metal rattle, outdoors in a silent night".
- Name the thing that makes the sound, not the feeling. "Scary sound" gives film clichés.
- For music: the instruments, the room, how sparse it is, what the harmony does ("minor, never resolves"). Keep it under 200 characters: a long one drowns out the key. Tempo and key go in `bpm` and `key`.
- When the designer names a film, a game or a track, take the mood from it and describe that with instruments and rooms. Never put the name, the composer or a melody from it in a description. Put the designer's own sentence on the sound card, so that everyone judges against the same words.

## Reading the picture

Above: loudness over time. Below: pitch over time, bright is loud.

- Step in snow: a soft swell of noise, 0.2 to 0.5 s, no single sharp spike. A spike alone is a tap on a hard floor.
- Hit, click, shot: starts at full loudness at once. A heavy one is bright at the top (the crack) and at the bottom (the boom). With only the bottom, laptop speakers play almost nothing of it.
- Voice: stacked bright lines that bend. Breath: a cloud without lines.
- Metal: thin straight lines that ring on.
- Drone: level bands without upright edges. Upright edges in even steps are a beat.
- The same shape twice in a one-shot: set `one`, or take another seed.

## What the models cannot do

Both run on this Mac, without the internet, one after the other: each needs 5 to 10 GB of memory. An effect takes 2 to 5 seconds, a piece of music about as long as it plays. Everything they need is in `tools/audio` (not in git). Do not download other models, or use paid services or accounts, without asking the user.

- They do not count. "One single gunshot" gives three. Take the best one with `one`, or try more seeds.
- One strong word takes over. "Empty pistol" gave gunshots instead of a click, "frightened man breathing" gave cries. Describe the metal or the air, and leave out the word that brings the wrong thing.
- The length is a wish. Ask for a little more than you need and cut with `longest`.
- Speech is not possible. Wordless voices are, and often come out too high: `speed` 0.8 to 0.9 makes them older and heavier.
- The effects model hardly knows musical tones. For a chord or one piano note use `music` with `longest`. Music takes are at least 10 seconds.
- Music often ends early and dies out. The command cuts the dying part of a loop and lays the end over the start, so a loop comes out shorter than `seconds`. Ask for 10 seconds more.

## When the command says ✗

- "almost silent": the take is empty. Another seed.
- "clipped", "ends with a click", "the loop point clicks": a fault in `pipeline/audio/finish.js`, or `overlap` is too short. Never loosen the check.
- "s of nothing in the middle": a loop with a hole in it. Another seed.
- "sounds major": it asked for minor and got the hopeful third note. Shorter words, "A minor", or another seed.
- "dB too quiet": one spike and nothing else. Another seed, or a lower `volume`.

If the designer hears nothing at all, look at the game first: `Sounds.play()` skips a sound whose file is missing, and a build only holds the sounds that existed when it was made.

## After a "No" on the board

1. `bin/studio show <game>` lists what was rejected, with the designer's notes. Their words come first.
2. Find out which kind of wrong it is. If there is no note and it could be more than one, ask one short question on the card (`bin/studio card <game> sound --note "..."`).
   - Wrong sound, but the description is right: try 6 to 10 more seeds.
   - Wrong idea: rewrite the description. Three failed rounds of seeds mean the words are wrong, not the seeds.
   - Too loud, quiet, long, high, light: only the setting. Do not make a new take.
   - "Sounds cheap": say what is close, what is far and what room it is in, before you touch anything else.
3. Leave every sound with a "Yes" alone: do not change its entry, not even its loudness.
4. Run the command, then say on the card what is new and that nobody has heard it.

## A machine ear

`listen.py` lets the music model write down what it hears. It takes about 20 seconds a piece. Take it as a hint, not a verdict: it hears "hopeful" or "drums" where you see only lines, which is a good reason to measure or to make another take. It is no use for effects:

```bash
cd tools/audio/ace && echo '["/full/path/music-cellar.wav"]' > /tmp/listen.json && HF_HUB_OFFLINE=1 .venv/bin/python -I ../../../pipeline/audio/listen.py "$PWD/.." /tmp/listen.json
```

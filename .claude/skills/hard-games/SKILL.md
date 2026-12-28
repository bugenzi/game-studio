---
name: hard-games
description: Craft and proof for games that are hard and that people come back to - roguelikes, Souls-likes, Metroidvanias, worlds that fold back into themselves, bosses, runs, "one more try". Use when the designer's brief asks for any of this, when a game is too easy, unfair or a grind, or when nobody wants a second try.
---

# Hard, and they come back

This is a choice, like everything in `parts/`: use it only when the brief asks for it.

People don't love difficulty. They love to notice that they have become better at something that looked impossible, in a place
they have come to know. Everything here serves that.

| Read this | For |
|-----------|-----|
| `worlds.md` | places that hang together, shortcuts, new ways to move |
| `runs.md` | runs that differ, choices between finds, what stays after death |
| `strange.md` | ideas from outside of games, when the design looks like every other one |
| `sources.md` | where all this comes from, how sure it is, and what is wrong although everybody says it |

Numbers with a * are our own guesses. A game may change them, with a reason.

## What to build, and how to prove it

1. **Every death has an answer.** The player can say "I died because I…" and knows what to do instead. People who blamed
   themselves liked a game more than those who blamed the game.
   *Prove it*: the run counts `by`, what killed you. For each one, name the sign, the time to answer it (300 ms* or more) and the
   answer. No sign, no time or no answer is a bug, not a difficulty.
2. **Nobody gets through clean the first time.** In a small study, people who won without a single setback rated the game
   about as low as people who never finished it. *Prove it*: `hits` in the winning runs of the best test player. Mostly zero means too easy.
3. **It is close.** The last fight stays open until the end. People enjoy a narrow win more than a wide one, and want that one again.
   *Prove it*: what was left when the winner won? Under a third* in most runs. Never fake it: no hidden health, no rigged last hit.
4. **It looks impossible and can be learned.** One sign, learned, makes it half as hard. Then the next one.
   *Prove it*: a test player that knows the sign wins far more often than one that doesn't. If the two end the same, there is
   nothing to learn here.
5. **You see that you got better.** After a death show one true thing: further than ever, one phase more. Ten tries without a new best*,
   and there is another way to go, or the world gives a hint.
6. **The next try starts at once.** Two seconds* from death to moving. Ten* back to what killed you, with nothing to repeat on the way.
   The walk back is the complaint you hear from people who love such games.
7. **Strict with the head, kind to the hands.** Accept a button that comes 100 ms* too early or too late. A jump just after the edge still
   counts. Fix controls and camera before you touch a single enemy. *Prove it*: a test player that presses 80 ms early and one
   that presses 80 ms late both get through.
8. **A new situation before a bigger number.** Two known things together are harder and better than one with more health. Don't
   make it hard with a clock: in the one large test we know, short time limits drove away the most people.
9. **Safe and boring costs something.** If waiting, farming or running past wins, people will do it, hate it, and blame the game.
   *Prove it*: write the lazy test player first. It has to lose, or win late.
10. **Dying changes the world a little.** Something is where you fell, someone says something else, a door stands open. Not a bigger number.
11. **The first quarter hour climbs in small steps.** Early jumps in difficulty go together with quitting, later ones don't.

## Come back, not can't leave

The designer says "addictive". That means they want to play again, and afterwards are glad they did. So never: a near miss that wasn't one,
a win that is celebrated and left you worse off, something you lose because you stopped, a streak, a waiting time, a reward for
opening the game. It works without them: quitting costs nothing already earned, there is a place to stop every quarter of an hour*,
and the game opens again in the middle of something, ready within five seconds*.

Ask the designer the day after, not only right after: did you think of it? Do you want to, or do you feel you have to?

## What a test player can't tell

It can say that a thing matters, that one place is harder than another, and that a lazy way wins. It can't say how many people would win,
and nothing it does says whether it is fun. Always run a clumsy one next to the good one. Where both do equally well, the game isn't
asking for skill.

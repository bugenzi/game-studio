# Worlds that fold back into themselves

People don't carry a floor plan in their head. They carry names that hang together: "from the water wheel down to the bones, and that
door goes home". They walk through impossible buildings without noticing, as long as the names hold. So a world is made of names and
the ways between them, and only then of walls.

More connections are not better. Every loop makes a place harder to find your way in. Spend them where they buy something.

## Every loop has a job

Draw loops, not a tree. Write down for each one which job it has. If it has none, take it out.

| Job | What happens |
|-----|--------------|
| Two prices | Both arms lead on. One is short and dangerous, one long and dark. Someone would pick each |
| The door you saw first | You see the lock, walk the long arm, and come back with what opens it |
| The way home | The long arm ends behind a door that you have only known from the other side |
| The promise | From one arm you see something that only the other one reaches |
| The round | Something walks the loop, and you have to be on the other arm |

## The shortcut

It is the best moment such a world has, and nobody has measured why. It needs all of this:

1. You saw the shut side early, and tried it.
2. The way round was long enough to forget it, and hard enough to be glad.
3. It opens from the far side, and what you see first through it is something you can name.
4. It saves at least half of the way, for the rest of the game.

## New ways to move

- A thing that opens one door is a key. A thing that changes how you move makes every old place new. Prefer the second.
- It opens something close by at once, so that you learn what it does, and at least two things you have already seen elsewhere.
- Don't count on anyone remembering a shut door. Give it something you can name, and put it where people pass again.

## Home

One place everything leads back to. It changes when you come back. No jumping from place to place until the world has been learned: with
it, coming back stops feeling like coming home.

## Finding your way

- The main way runs straight on. Secrets leave it at a sharp angle.
- Where ways meet stands something with a name. Three ways are good, four are the most* outside of home.
- Nobody looks up. If it is above them, something has to pull the eye there: a ladder, a light, a bird.
- Show a part of the goal, never all of it. Coming closer shows more. A hill does that, a flat wall doesn't.
- If people get lost, change the place. Signs don't repair a bad plan.

## world.json

Written before there is a map. `bin/studio world <game>` walks through every order in which a player can find things.

```json
{ "start": "shrine", "goal": "bell", "most_walk": 30,
  "places": [
    { "id": "shrine", "mark": "the red shrine", "safe": true, "sees": ["bell"] },
    { "id": "market", "mark": "the hanging fish", "has": ["hook"] },
    { "id": "crypt", "mark": "the bones", "test": true },
    { "id": "bell", "mark": "the bell" } ],
  "ways": [
    { "from": "shrine", "to": "market", "seconds": 35 },
    { "from": "market", "to": "crypt", "seconds": 20, "needs": ["hook"] },
    { "from": "crypt", "to": "shrine", "seconds": 8, "opens": "crypt" },
    { "from": "crypt", "to": "bell", "seconds": 15 } ] }
```

- `mark` what a player would call it. `has` what you find or learn there. `sees` what you can see from there, however far. `safe` where you
  start again after a death. `test` something here will beat you several times.
- `seconds` on foot, without a fight. `needs` what you must have or be able to do. `oneway` a drop. `opens` a shortcut, shut until you
  have stood at this end.
- Knowledge is a key too: "how the bell is rung" can stand in `has` and `needs`.

✗ is broken: it can't be finished, or somebody gets stuck. ○ is a question that you answer. It can't see whether a loop has a job, whether two
arms differ in price, or whether the shortcut feels like coming home.

## The order to build it

One loop with one shortcut, in grey boxes, at real walking speed. Walk it ten times. When opening the shortcut still feels like something the
tenth time, build the next loop.

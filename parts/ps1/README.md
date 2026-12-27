# The PS1 look

640x360 without smoothing, 15-bit colour with dither, grain, corners that snap, textures that swim a little. Only for a game
whose designer chose this look.

`bin/studio add <game> ps1` puts in the shaders (`project/psx`), the settings of the project, the limits for models
(`art/limits.json`) and the sound format. `Psx.model("tree")` loads a model with the look on it.

- Few triangles, but round shapes: `kit.loft` for bodies, limbs and heads. Stacked boxes look like another famous game. Props to
  900 triangles, people 1400, the most important ones 2000.
- Textures are tiny and drawn by code in `art/*.py`.
- Models are lit per vertex. Large ground is lit per pixel, or shadows break.
- If someone must be frightening: almost right, not monstrous. Real clothes, a still face, fingers a bit too long.
- The game had sounds before? Run `bin/studio sound <game>`, and they get the grit too.

# ruff: noqa: F821  (psx is given by the runner)
"""The three things that stand in the starter. Throw them out when the game has its own."""
iron = psx.material("iron", (0.14, 0.15, 0.16), contrast=0.3, texel=60)
wood = psx.material("wood", (0.34, 0.24, 0.15), "planks", texel=26)
stone = psx.material("stone", (0.33, 0.32, 0.30), contrast=0.22, texel=20)
glow = psx.material("glow", (1.0, 0.78, 0.42), glow=3.0, texel=60)

root = psx.empty("lamppost")
psx.lathe("pole", [(0.16, 0.0), (0.14, 0.35), (0.07, 0.45), (0.055, 4.6)], 8, iron, parent=root)
psx.loft("arm", [(0, 0.02, 4.5, 0.035, 0.035), (0, -0.30, 4.78, 0.032, 0.032), (0, -0.80, 4.80, 0.030, 0.030)], iron, sides=5, follow=True, parent=root)
psx.lathe("shade", [(0.28, 0.0), (0.08, 0.17), (0.0, 0.20)], 10, iron, at=(0, -0.80, 4.60), parent=root)
psx.lathe("glass", [(0.0, -0.10), (0.11, -0.05), (0.10, 0.03)], 8, glow, at=(0, -0.80, 4.60), parent=root)
psx.export("lamppost", root, board=None)

root = psx.empty("crate")
psx.box("box", (1.30, 1.30, 1.00), wood, pivot="bottom", parent=root)
for x in (-0.60, 0.60):
    for y in (-0.60, 0.60):
        psx.box("corner", (0.14, 0.14, 1.04), iron, pivot="bottom", at=(x, y, 0), parent=root)
psx.export("crate", root, board=None)

root = psx.empty("rock")
rock = psx.loft("rock", [(0, 0, -0.25, 0.95, 0.75), (0.05, 0, 0.20, 0.90, 0.72), (0.02, 0.05, 0.60, 0.62, 0.50), (-0.06, 0.02, 0.85, 0.28, 0.22)], stone, sides=9, parent=root)
psx.jitter(rock, 0.09)
psx.export("rock", root, board=None)

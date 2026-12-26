# ruff: noqa: F821  (psx is given by the runner)
"""The figure every new game starts with. Change the clothes, keep the joints: kit/person.gd swings them.

Joints: body, head, arm_l/r with fore_l/r, leg_l/r with shin_l/r and foot_l/r. The hips are 0.95 m high, the
thigh is 0.42 and the shin 0.45. A model with other lengths needs other numbers at the top of kit/person.gd.
"""
coat = psx.material("coat", (0.20, 0.22, 0.26), contrast=0.16, texel=40)
trousers = psx.material("trousers", (0.13, 0.12, 0.12), contrast=0.14, texel=50)
boots = psx.material("boots", (0.16, 0.11, 0.08), contrast=0.2, texel=60)
skin = psx.material("skin", (0.62, 0.46, 0.38), contrast=0.08, texel=90)
hair = psx.material("hair", (0.12, 0.09, 0.07), contrast=0.35, texel=160)
scarf = psx.material("scarf", (0.52, 0.34, 0.13), contrast=0.25, texel=80)
DARK, SHADE = (0.07, 0.05, 0.05), (0.40, 0.27, 0.23)
face = psx.material("face", (0.62, 0.46, 0.38), size=64, contrast=0.06, marks=[
    ("soft", 0.31, 0.52, 0.24, 0.13, SHADE, 0.8), ("soft", 0.69, 0.52, 0.24, 0.13, SHADE, 0.8),
    ("oval", 0.32, 0.51, 0.13, 0.05, (0.80, 0.76, 0.70), 1), ("oval", 0.68, 0.51, 0.13, 0.05, (0.80, 0.76, 0.70), 1),
    ("oval", 0.32, 0.51, 0.05, 0.05, DARK, 1), ("oval", 0.68, 0.51, 0.05, 0.05, DARK, 1),
    ("oval", 0.32, 0.585, 0.20, 0.025, DARK, 0.8), ("oval", 0.68, 0.585, 0.20, 0.025, DARK, 0.8),
    ("oval", 0.5, 0.235, 0.26, 0.022, (0.30, 0.14, 0.13), 1)])


def person(name):
    root = psx.empty(name)
    body = psx.empty("body", (0, 0, 0.95), root)
    psx.loft("torso", [(0, 0, -0.04, 0.17, 0.13), (0, 0.005, 0.10, 0.165, 0.125), (0, 0.01, 0.26, 0.195, 0.145), (0, 0.015, 0.40, 0.215, 0.15), (0, 0.02, 0.50, 0.185, 0.125), (0, 0.01, 0.57, 0.08, 0.08)], coat, square=0.35, parent=body)
    psx.loft("hem", [(0, 0, 0.12, 0.172, 0.132), (0, 0, -0.06, 0.195, 0.16), (0, 0.01, -0.16, 0.20, 0.17)], coat, sides=10, square=0.2, parent=body)
    head = psx.empty("head", (0, -0.005, 0.57), body)
    for side, x in (("l", 1), ("r", -1)):
        arm = psx.empty(f"arm_{side}", (x * 0.205, 0.015, 0.455), body)
        arm.rotation_euler[1] = psx.math.radians(-x * 9)
        psx.loft(f"upper_{side}", [(-x * 0.03, 0, 0.05, 0.05, 0.06), (0, 0, 0.02, 0.078, 0.085), (0, 0, -0.10, 0.068, 0.074), (0, 0, -0.27, 0.056, 0.06)], coat, sides=6, parent=arm)
        fore = psx.empty(f"fore_{side}", (0, 0, -0.26), arm)
        fore.rotation_euler[0] = psx.math.radians(-14)
        psx.loft(f"sleeve_{side}", [(0, 0, 0.03, 0.054, 0.058), (0, 0, -0.10, 0.056, 0.06), (0, 0, -0.23, 0.058, 0.062)], coat, sides=6, parent=fore)
        psx.loft(f"hand_{side}", [(0, 0, -0.21, 0.024, 0.032), (0, 0, -0.27, 0.027, 0.044), (0, -0.005, -0.32, 0.022, 0.042), (0, -0.01, -0.355, 0.014, 0.036)], skin, sides=6, parent=fore)
        psx.loft(f"thumb_{side}", [(0, -0.03, -0.24, 0.013, 0.014), (-x * 0.012, -0.058, -0.285, 0.010, 0.011), (-x * 0.012, -0.062, -0.33, 0.006, 0.006)], skin, sides=4, follow=True, parent=fore)
        leg = psx.empty(f"leg_{side}", (x * 0.095, 0, 0.95), root)
        psx.loft(f"thigh_{side}", [(0, 0, 0.02, 0.085, 0.10), (0, 0, -0.18, 0.082, 0.09), (0, 0, -0.40, 0.062, 0.068)], trousers, sides=6, parent=leg)
        shin = psx.empty(f"shin_{side}", (0, 0, -0.42), leg)
        psx.loft(f"calf_{side}", [(0, 0, 0.05, 0.062, 0.068), (0, 0.01, -0.10, 0.064, 0.074), (0, 0.005, -0.28, 0.055, 0.06)], trousers, sides=6, parent=shin)
        psx.loft(f"boot_{side}", [(0, 0.005, -0.20, 0.068, 0.074), (0, 0.005, -0.34, 0.06, 0.066), (0, 0.0, -0.455, 0.056, 0.066)], boots, sides=8, parent=shin)
        foot = psx.empty(f"foot_{side}", (0, 0, -0.45), shin)
        psx.loft(f"heel_{side}", [(0, 0.0, 0.03, 0.055, 0.066), (0, 0.0, -0.02, 0.059, 0.078), (0, 0.0, -0.08, 0.062, 0.085)], boots, sides=8, parent=foot)
        psx.loft(f"toe_{side}", [(0, -0.02, -0.028, 0.058, 0.052), (0, -0.10, -0.038, 0.062, 0.042), (0, -0.165, -0.047, 0.05, 0.032), (0, -0.19, -0.055, 0.025, 0.02)], boots, sides=6, follow=True, parent=foot)
    return root, body, head


root, body, head = person("figure")
psx.loft("scarf", [(0, 0, 0.50, 0.115, 0.105), (0, -0.005, 0.55, 0.125, 0.115), (0, -0.005, 0.60, 0.09, 0.09)], scarf, parent=body)
psx.loft("neck", [(0, 0.012, -0.05, 0.05, 0.052), (0, 0.010, 0.05, 0.05, 0.055)], skin, sides=6, parent=head)
psx.loft("skull", [(0, -0.045, 0.0, 0.034, 0.038), (0, -0.018, 0.047, 0.060, 0.076), (0, -0.002, 0.102, 0.0725, 0.092), (0, 0.004, 0.156, 0.0755, 0.097), (0, 0.010, 0.222, 0.062, 0.080), (0, 0.016, 0.250, 0.012, 0.016)], face, sides=12, front=(0.17, 0.0, 0.25), parent=head)
psx.loft("nose", [(0, -0.094, 0.128, 0.007, 0.006), (0, -0.110, 0.092, 0.012, 0.012), (0, -0.098, 0.076, 0.010, 0.006)], skin, sides=5, parent=head)
psx.loft("hair", [(0, 0.034, 0.075, 0.066, 0.066), (0, 0.024, 0.150, 0.082, 0.090), (0, 0.010, 0.200, 0.081, 0.099), (0, 0.012, 0.240, 0.060, 0.076), (0, 0.016, 0.264, 0.012, 0.016)], hair, sides=10, parent=head)
psx.export("figure", root, board=None, max_triangles=1400)

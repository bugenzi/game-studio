"""Small kit for making models in Blender from code: rounded parts, simple textures, a picture for the board.

An art file builds parts, then calls `export("name", root)`. Parts keep their names and pivots, so
the game can swing `leg_l` or spin `wheel` in code.
Units are metres, +Z is up, and a character looks along -Y (which is +Z in Godot).
"""
import math
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

GAME = Path(sys.argv[sys.argv.index("--") + 1])
# A look can be stricter: run.py puts the values of <game>/art/limits.json over these.
LIMITS = {
    "triangles": 20000,  # in one model
    "texture": 1024,  # pixels, for a texture that repeats
    "face": 1024,  # pixels, for a painted one
    "shades": 256,  # of red, green and blue each
    "sharp": False,  # pixels with hard edges
}
_rng = np.random.default_rng(7)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def _shades(rgb):
    steps = LIMITS["shades"] - 1
    return np.round(np.clip(rgb, 0, 1) * steps) / steps


def texture(name, base, pattern="grain", contrast=0.12, size=32, second=None, amount=0.5):
    """A square texture. base and second are (r, g, b) from 0 to 1 as they look on screen."""
    if size > LIMITS["texture"]:
        raise ValueError(f"{name}: textures are at most {LIMITS['texture']} pixels")
    base = np.array(base, dtype=float)
    second = np.array(second if second is not None else base * 0.6, dtype=float)
    y, x = np.mgrid[0:size, 0:size]
    noise = _rng.random((size, size))
    blocks = np.kron(_rng.random((size // 4, size // 4)), np.ones((4, 4)))
    light = 1 + (noise - 0.5) * contrast + (blocks - 0.5) * contrast
    mask = np.zeros((size, size))
    if pattern == "bricks":
        row = y // 8
        mask = ((y % 8 == 0) | ((x + (row % 2) * 8) % 16 == 0)).astype(float)
    elif pattern == "planks":
        mask = (x % 8 == 0).astype(float)
        light += (np.kron(_rng.random((1, size // 8)), np.ones((size, 8))) - 0.5) * contrast * 2
    elif pattern == "stripes":
        mask = (y % size < size // 2).astype(float)
    elif pattern == "leaves":
        mask = (blocks * 0.6 + noise * 0.4 > 0.55).astype(float)
    elif pattern == "dusted":  # snow that settled, more of it towards the top
        mask = (noise * 0.7 + blocks * 0.3 < amount * (0.35 + 1.1 * y / size)).astype(float)
    elif pattern == "settled":  # snow lying in patches with a thin edge, for things close to the camera
        own = np.random.default_rng(sum(name.encode()))  # its own dice, so the textures after it stay the same
        cells = own.random((size // 4, size // 4))
        cells = np.pad(cells, ((0, 1), (0, 1)), mode="wrap")
        row, col, fy, fx = y // 4, x // 4, (y % 4) / 4, (x % 4) / 4
        field = (cells[row, col] * (1 - fx) + cells[row, col + 1] * fx) * (1 - fy) + (cells[row + 1, col] * (1 - fx) + cells[row + 1, col + 1] * fx) * fy
        deep = (amount * (0.45 + 1.0 * y / size) - field) * 5 + (own.random((size, size)) - 0.5) * 0.35
        mask = np.round(np.clip(deep + 0.5, 0, 1) * 3) / 3 * 0.8
    elif pattern == "floors":  # a concrete block: dark balconies, eight pixels to a floor
        gone = np.kron(_rng.random((size // 8, size // 8)) < 0.12, np.ones((8, 8)))
        mask = ((y % 8 > 3) & (x % 16 > 1) & (gone == 0)).astype(float)
    elif pattern == "stone":
        mask = (np.abs(blocks - np.roll(blocks, 1, 0)) + np.abs(blocks - np.roll(blocks, 1, 1)) > 0.75).astype(float)
    elif pattern != "grain":
        raise ValueError(f"{name}: unknown pattern {pattern}")
    rgb = (base * (1 - mask[..., None]) + second * mask[..., None]) * light[..., None]
    return _image(name, rgb)


def _image(name, rgb):
    size = rgb.shape[0]
    image = bpy.data.images.new(name, size, size)
    pixels = np.ones((size, size, 4), dtype=np.float32)
    pixels[..., :3] = _shades(rgb)
    image.pixels.foreach_set(pixels.ravel())
    image.pack()
    return image


def paint(name, base, marks, size=64, contrast=0.12):
    """A drawn texture, for faces. A mark is (shape, x, y, width, height, colour, strength) with
    x, y from 0 to 1 (0, 0 is bottom left). Shapes: oval (firm edge), soft (fades out, for the shadows
    that make a face look real), box, and spots (random)."""
    if size > LIMITS["face"]:
        raise ValueError(f"{name}: a painted texture is at most {LIMITS['face']} pixels")
    base = np.array(base, dtype=float)
    y, x = (np.mgrid[0:size, 0:size] + 0.5) / size
    rgb = np.ones((size, size, 3)) * base
    for shape, cx, cy, w, h, colour, strength in marks:
        dx, dy = (x - cx) / (w / 2), (y - cy) / (h / 2)
        if shape == "box":
            mask = ((abs(dx) <= 1) & (abs(dy) <= 1)).astype(float)
        elif shape == "soft":
            mask = np.exp(-1.6 * (dx**2 + dy**2))
        else:
            mask = np.clip((1 - dx**2 - dy**2) * 2.2, 0, 1)
        if shape == "spots":
            mask *= np.kron(_rng.random((size // 2, size // 2)), np.ones((2, 2))) > 0.5
        mask = (mask * strength)[..., None]
        rgb = rgb * (1 - mask) + np.array(colour, dtype=float) * mask
    rgb *= 1 + (_rng.random((size, size, 1)) - 0.5) * contrast
    return _image(name, rgb)


def material(name, base, pattern="grain", glow=0.0, texel=16, marks=None, **kwargs):
    """texel is how many texture pixels cover one metre. marks paints the texture instead (see paint)."""
    image = paint(name, base, marks, **kwargs) if marks else texture(name, base, pattern, **kwargs)
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    shader = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = image
    tex.interpolation = "Closest" if LIMITS["sharp"] else "Linear"
    links.new(tex.outputs["Color"], shader.inputs["Base Color"])
    shader.inputs["Roughness"].default_value = 1.0
    if glow:
        links.new(tex.outputs["Color"], shader.inputs["Emission Color"])
        shader.inputs["Emission Strength"].default_value = glow
    mat["metres"] = image.size[0] / texel
    return mat


def empty(name, at=(0, 0, 0), parent=None):
    node = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(node)
    node.location = at
    node.parent = parent
    return node


def mesh(name, vertices, faces, mat, at=(0, 0, 0), turn=(0, 0, 0), parent=None):
    """A flat-shaded part. `turn` is in degrees. The part's own origin is its pivot."""
    data = bpy.data.meshes.new(name)
    data.from_pydata([tuple(v) for v in vertices], [], faces)
    data.materials.append(mat)
    data.validate()
    data.update()
    uv = data.uv_layers.new(name="UV")
    metres = mat["metres"]
    for face in data.polygons:
        axis = max(range(3), key=lambda i: abs(face.normal[i]))
        for loop in face.loop_indices:
            p = data.vertices[data.loops[loop].vertex_index].co
            u, v = [(p.y, p.z), (p.x, p.z), (p.x, p.y)][axis]
            uv.data[loop].uv = (u / metres, v / metres)
    node = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(node)
    node.location = at
    node.rotation_euler = [math.radians(a) for a in turn]
    node.parent = parent
    return node


def box(name, size, mat, taper=1.0, pivot="center", **where):
    """taper scales the top. pivot: center, bottom or top."""
    x, y, z = (s / 2 for s in size)
    low = {"center": -z, "bottom": 0.0, "top": -2 * z}[pivot]
    v = [(sx * x * t, sy * y * t, h) for h, t in ((low, 1), (low + 2 * z, taper)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    return mesh(name, v, [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], mat, **where)


def lathe(name, profile, sides, mat, **where):
    """Turns a list of (radius, height), bottom to top, around Z. Radius 0 closes to a point."""
    v, rings = [], []
    for r, h in profile:
        if r <= 1e-6:
            rings.append([len(v)])
            v.append((0, 0, h))
        else:
            rings.append(list(range(len(v), len(v) + sides)))
            v += [(r * math.cos(2 * math.pi * (i + 0.5) / sides), r * math.sin(2 * math.pi * (i + 0.5) / sides), h) for i in range(sides)]
    faces = []
    for a, b in zip(rings, rings[1:]):
        for i in range(sides):
            j = (i + 1) % sides
            if len(a) == 1 and len(b) == 1:
                continue
            if len(a) == 1:
                faces.append((a[0], b[j], b[i]))
            elif len(b) == 1:
                faces.append((a[i], a[j], b[0]))
            else:
                faces.append((a[i], a[j], b[j], b[i]))
    if len(rings[0]) > 1:
        faces.append(tuple(reversed(rings[0])))
    if len(rings[-1]) > 1:
        faces.append(tuple(rings[-1]))
    return mesh(name, v, faces, mat, **where)


def loft(name, rings, mat, sides=8, square=0.0, follow=False, front=None, smooth=60, **where):
    """A rounded body part: rings of (x, y, z, half width, half depth) joined by skin. This is what makes
    limbs, torsos and heads look like a body and not like stacked blocks.
    square: 0 is an oval, 1 is a box. follow: rings turn with the path (arms, fingers, boots).
    front: (width, bottom, height) projects the texture from the front, for faces.
    smooth: edges flatter than this many degrees are shaded round."""
    centres = [Vector(r[:3]) for r in rings]
    v, seams = [], [0.0]
    power = 1 - 0.62 * square
    for i, ring in enumerate(rings):
        across, along = Vector((1, 0, 0)), Vector((0, 1, 0))
        if follow:
            way = (centres[min(i + 1, len(rings) - 1)] - centres[max(i - 1, 0)]).normalized()
            side = Vector((1, 0, 0)) if abs(way.x) < 0.9 else Vector((0, 1, 0))
            across = (side - way * side.dot(way)).normalized()
            along = way.cross(across)
        for k in range(sides):
            a = 2 * math.pi * (k + 0.5) / sides
            c, s = (math.copysign(abs(t) ** power, t) for t in (math.cos(a), math.sin(a)))
            v.append(centres[i] + across * (c * ring[3]) + along * (s * ring[4]))
        if i:
            seams.append(seams[-1] + max((centres[i] - centres[i - 1]).length, abs(ring[3] - rings[i - 1][3])))
    n = len(rings)
    faces = [(i * sides + k, i * sides + (k + 1) % sides, (i + 1) * sides + (k + 1) % sides, (i + 1) * sides + k) for i in range(n - 1) for k in range(sides)]
    faces += [tuple(range(sides)), tuple(range((n - 1) * sides, n * sides))]
    node = mesh(name, v, faces, mat, **where)
    data, metres = node.data, mat["metres"]
    around = max(1, round(2 * math.pi * max((r[3] + r[4]) / 2 for r in rings) / metres))
    uv = data.uv_layers["UV"].data
    for face in data.polygons:
        ids = [data.loops[loop].vertex_index for loop in face.loop_indices]
        for loop, index in zip(face.loop_indices, ids):
            p = data.vertices[index].co
            if front:
                uv[loop].uv = (0.5 + p.x / front[0], (p.z - front[1]) / front[2])
            elif len(ids) == 4 and len({i // sides for i in ids}) == 2:
                k = index % sides
                uv[loop].uv = ((sides if k == 0 and any(i % sides == sides - 1 for i in ids) else k) / sides * around, seams[index // sides] / metres)
    work = bmesh.new()
    work.from_mesh(data)
    bmesh.ops.remove_doubles(work, verts=work.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(work, faces=work.faces)
    work.to_mesh(data)
    work.free()
    data.shade_smooth()
    data.set_sharp_from_angle(angle=math.radians(smooth))
    return node


def sculpt(node, bumps):
    """Pushes the front of a head in or out. A bump is (x, z, width, height, metres): plus is out
    (nose, lips, brow), minus is in (eye sockets, cheeks)."""
    data = node.data
    front = min(v.co.y for v in data.vertices)
    for vertex in data.vertices:
        x, y, z = vertex.co
        facing = max(0.0, min(1.0, (y / front - 0.15) / 0.5)) if front else 0.0
        for bx, bz, w, h, out in bumps:
            vertex.co.y -= out * facing * math.exp(-1.6 * (((x - bx) / (w / 2)) ** 2 + ((z - bz) / (h / 2)) ** 2))
    data.update()
    return node


def jitter(node, amount):
    """Pushes vertices around a little, so rocks and trees don't look machine-made."""
    for vertex in node.data.vertices:
        vertex.co += Vector((_rng.random(3) - 0.5) * 2 * amount)
    return node


def _family(root):
    return [root, *root.children_recursive]


def export(name, root, board="characters", max_triangles=None, angle=35, closeup=None):
    """Writes project/models/<name>.glb and a picture for the board. board=None: no picture."""
    max_triangles = max_triangles or LIMITS["triangles"]
    bpy.context.view_layer.update()
    parts = [o for o in _family(root) if o.type == "MESH"]
    triangles = 0
    for part in parts:
        part.data.calc_loop_triangles()
        triangles += len(part.data.loop_triangles)
    if triangles > max_triangles:
        raise ValueError(f"{name}: {triangles} triangles, the limit is {max_triangles}")
    bpy.ops.object.select_all(action="DESELECT")
    for node in _family(root):
        node.select_set(True)
    out = GAME / "project" / "models" / f"{name}.glb"
    out.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(out), export_format="GLB", use_selection=True, export_apply=True, export_yup=True, export_animations=False)
    corners = [p.matrix_world @ Vector(c) for p in parts for c in p.bound_box]
    low = Vector(min(c[i] for c in corners) for i in range(3))
    high = Vector(max(c[i] for c in corners) for i in range(3))
    if board:
        _picture(GAME / "board" / "shots" / f"{board}-{name}.png", parts, low, high, angle)
    if board and closeup:  # a second picture, of one part such as the head
        near = [p for p in closeup.children_recursive if p.type == "MESH"]
        spots = [p.matrix_world @ Vector(c) for p in near for c in p.bound_box]
        _picture(GAME / "board" / "shots" / f"{board}-{name}-face.png", parts, Vector(min(c[i] for c in spots) for i in range(3)), Vector(max(c[i] for c in spots) for i in range(3)), 14, 0.08)
    size = high - low
    print(f"STUDIO model {name}: {triangles} triangles, {size.x:.1f} x {size.y:.1f} x {size.z:.1f} m")
    for node in _family(root):
        bpy.data.objects.remove(node, do_unlink=True)


def _same(one, other):
    pixels = []
    for path in (one, other):
        image = bpy.data.images.load(str(path), check_existing=False)
        pixels.append(tuple(image.size) + tuple(image.pixels[:]))
        bpy.data.images.remove(image)
    return pixels[0] == pixels[1]


def _picture(path, parts, low, high, angle, above=0.45):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    shading = scene.display.shading
    shading.light, shading.color_type = "STUDIO", "TEXTURE"
    shading.show_shadows = shading.show_cavity = False
    shading.show_specular_highlight = False
    scene.display.render_aa = "OFF" if LIMITS["sharp"] else "8"
    scene.render.film_transparent = False
    if scene.world is None:
        scene.world = bpy.data.worlds.new("World")
    scene.world.color = (0.02, 0.022, 0.035)
    scene.view_settings.view_transform = "Standard"
    scene.render.resolution_x, scene.render.resolution_y = (400, 300) if LIMITS["sharp"] else (800, 600)
    hidden = [o for o in scene.objects if o.type == "MESH" and o not in parts and not o.hide_render]
    for o in hidden:
        o.hide_render = True
    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    scene.collection.objects.link(camera)
    camera.data.lens = 50
    middle = (low + high) / 2
    far = max((high - low).length, 0.2) * 1.75
    direction = Vector((math.sin(math.radians(angle)), -math.cos(math.radians(angle)), above)).normalized()
    camera.matrix_world = Matrix.Translation(middle + direction * far) @ direction.to_track_quat("Z", "Y").to_matrix().to_4x4()
    scene.camera = camera
    path.parent.mkdir(parents=True, exist_ok=True)
    fresh = path.with_name(f".{path.stem}.new.png")
    scene.render.filepath = str(fresh)
    bpy.ops.render.render(write_still=True)
    if path.exists() and _same(path, fresh):
        fresh.unlink()  # the designer's like belongs to this file, so an unchanged picture keeps its date
    else:
        fresh.replace(path)
    bpy.data.objects.remove(camera, do_unlink=True)
    for o in hidden:
        o.hide_render = False

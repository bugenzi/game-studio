class_name Terrain
extends StaticBody3D
## Ground made from a rule: give it a function (x, z) -> height and the part of the world it covers. It makes
## the picture and the collision from the same grid, so `height` is exactly what the feet stand on.

var _from := Vector2.ZERO
var _cell := 2.0
var _cols := 0
var _rows := 0
var _heights := PackedFloat32Array()


func _init(shape: Callable, area: Rect2, material: Material, cell := 2.0) -> void:
	_from = area.position
	_cell = cell
	_cols = ceili(area.size.x / cell)
	_rows = ceili(area.size.y / cell)
	_heights.resize((_cols + 1) * (_rows + 1))
	var tool := SurfaceTool.new()
	tool.begin(Mesh.PRIMITIVE_TRIANGLES)
	for row in _rows + 1:
		for col in _cols + 1:
			var x := _from.x + col * cell
			var z := _from.y + row * cell
			var y: float = shape.call(x, z)
			_heights[row * (_cols + 1) + col] = y
			tool.add_vertex(Vector3(x, y, z))
	for row in _rows:
		for col in _cols:
			var a := row * (_cols + 1) + col
			var b := a + _cols + 1
			for i: int in [a, a + 1, b, a + 1, b + 1, b]:
				tool.add_index(i)
	tool.generate_normals()
	var picture := MeshInstance3D.new()
	picture.mesh = tool.commit()
	picture.material_override = material
	picture.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(picture)
	var solid := CollisionShape3D.new()
	solid.shape = picture.mesh.create_trimesh_shape()
	add_child(solid)


## The height under a point, on the same triangles that you see.
func height(x: float, z: float) -> float:
	var u := clampf((x - _from.x) / _cell, 0.0, _cols - 0.001)
	var v := clampf((z - _from.y) / _cell, 0.0, _rows - 0.001)
	var at := int(v) * (_cols + 1) + int(u)
	u -= int(u)
	v -= int(v)
	var near := _heights[at]
	var right := _heights[at + 1]
	var down := _heights[at + _cols + 1]
	if u + v <= 1.0:
		return near + u * (right - near) + v * (down - near)
	var far := _heights[at + _cols + 2]
	return far + (1.0 - u) * (down - far) + (1.0 - v) * (right - far)


## A walker can't pass this line. way points out of the world.
func edge(at: Vector3, way: Vector3) -> void:
	var plane := WorldBoundaryShape3D.new()
	plane.plane = Plane(-way, -at.dot(way))
	var side := CollisionShape3D.new()
	side.shape = plane
	add_child(side)

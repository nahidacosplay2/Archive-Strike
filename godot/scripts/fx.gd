class_name FX
extends RefCounted

## Лёгкие процедурныe эффекты мира: трассеры, вспышки попаданий, кольца взрывов.
## Всё строится кодом из примитивов, материалов хватает статичных кэшей по цвету.

static var _mat_cache := {}

static func mat(color: Color, emission_energy := 2.0) -> StandardMaterial3D:
	var key := str(color) + "|" + str(emission_energy)
	if _mat_cache.has(key):
		return _mat_cache[key]
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.albedo_color = color
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA if color.a < 0.99 else BaseMaterial3D.TRANSPARENCY_DISABLED
	_mat_cache[key] = m
	return m

static func tracer(parent: Node, a: Vector3, b: Vector3, color: Color, thick := 0.03, life := 0.09) -> void:
	var len := a.distance_to(b)
	if len < 0.05:
		return
	var mi := MeshInstance3D.new()
	var box := BoxMesh.new()
	box.size = Vector3(thick, thick, len)
	mi.mesh = box
	mi.material_override = mat(color, 3.0)
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(mi)
	mi.global_position = (a + b) * 0.5
	mi.look_at(b, Vector3.UP)
	var t := mi.create_tween()
	t.tween_interval(life)
	t.tween_callback(mi.queue_free)

static func burst(parent: Node, pos: Vector3, color: Color, radius := 0.5, life := 0.28) -> void:
	var mi := MeshInstance3D.new()
	var sph := SphereMesh.new()
	sph.radius = 0.5
	sph.height = 1.0
	sph.radial_segments = 16
	sph.rings = 8
	mi.mesh = sph
	mi.material_override = mat(color, 3.0)
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(mi)
	mi.global_position = pos
	mi.scale = Vector3.ONE * radius * 0.4
	var t := mi.create_tween()
	t.set_parallel(true)
	t.tween_property(mi, "scale", Vector3.ONE * radius, life)
	t.set_parallel(false)
	t.tween_callback(mi.queue_free)

static func ring(parent: Node, pos: Vector3, color: Color, radius := 2.0, life := 0.4) -> void:
	var mi := MeshInstance3D.new()
	var tor := TorusMesh.new()
	tor.inner_radius = 0.92
	tor.outer_radius = 1.0
	tor.rings = 40
	tor.ring_segments = 8
	mi.mesh = tor
	mi.material_override = mat(color, 3.0)
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(mi)
	mi.global_position = pos
	mi.rotation.x = PI * 0.5
	mi.scale = Vector3.ONE * 0.2
	var t := mi.create_tween()
	t.set_parallel(true)
	t.tween_property(mi, "scale", Vector3(radius, radius, radius), life)
	t.set_parallel(false)
	t.tween_callback(mi.queue_free)

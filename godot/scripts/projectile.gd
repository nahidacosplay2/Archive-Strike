class_name Projectile
extends Area3D

## Снаряд: сфера со свечением; опционально самонаведение, гравитация и AoE-взрыв.

var vel: Vector3 = Vector3.ZERO
var dmg: float = 20.0
var source: Node = null
var color: Color = Color.html("#ffb65c")
var radius: float = 0.14
var use_gravity: bool = false
var aoe: float = 0.0
var life: float = 6.0
var homing_target: Node3D = null
var homing_turn: float = 3.2
var spin_t: float = 0.0

func _ready() -> void:
	collision_layer = 0
	collision_mask = 1 | 2
	monitoring = true
	monitorable = false
	add_to_group("projectiles")
	var mi := MeshInstance3D.new()
	var sph := SphereMesh.new()
	sph.radius = radius
	sph.height = radius * 2.0
	sph.radial_segments = 14
	sph.rings = 8
	mi.mesh = sph
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.emission_enabled = true
	m.emission = color
	m.emission_energy_multiplier = 2.5
	mi.material_override = m
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(mi)
	var light := OmniLight3D.new()
	light.light_color = color
	light.light_energy = 1.2
	light.omni_range = 4.0
	light.shadow_enabled = false
	add_child(light)
	body_entered.connect(_on_body_entered)

func _physics_process(dt: float) -> void:
	life -= dt
	if life <= 0.0:
		queue_free()
		return
	if use_gravity:
		vel.y -= 20.0 * dt
	if homing_target != null and is_instance_valid(homing_target):
		var want: Vector3 = (homing_target.global_position + Vector3(0, 1.2, 0)) - global_position
		if want.length() > 0.01:
			var speed := vel.length()
			vel = vel.normalized().slerp(want.normalized(), clamp(homing_turn * dt, 0.0, 1.0)) * speed
	global_position += vel * dt
	spin_t += dt * 20.0

func _on_body_entered(body: Node3D) -> void:
	if body == source:
		return
	if body.is_in_group("fighters") and body.has_method("take_damage"):
		if aoe > 0.0:
			_explode(global_position)
		else:
			body.take_damage(dmg, source)
			FX.burst(get_tree().current_scene, global_position, color, 0.55)
	elif body.is_in_group("world"):
		if aoe > 0.0:
			_explode(global_position)
		else:
			FX.burst(get_tree().current_scene, global_position, color, 0.35)
			queue_free()
			return
	else:
		return
	queue_free()

func _explode(pos: Vector3) -> void:
	var scene := get_tree().current_scene
	FX.burst(scene, pos, color, aoe * 0.9, 0.4)
	FX.ring(scene, pos, color, aoe, 0.35)
	for f in get_tree().get_nodes_in_group("fighters"):
		if f == source or not is_instance_valid(f):
			continue
		var fd := f as Node3D
		if fd == null:
			continue
		var d := fd.global_position.distance_to(pos)
		if d <= aoe and f.has_method("take_damage"):
			var fall := 1.0 - 0.55 * (d / max(aoe, 0.01))
			f.take_damage(dmg * fall, source)
			if f.has_method("add_impulse"):
				var dir: Vector3 = (fd.global_position + Vector3(0, 1.0, 0) - pos)
				f.add_impulse(dir.normalized() * 9.0 + Vector3(0, 4.0, 0))

static func spawn(parent: Node, pos: Vector3, vel_in: Vector3, dmg_in: float, source_in: Node, color_in: Color, radius_in := 0.14, grav := false, aoe_in := 0.0, homing: Node3D = null) -> Projectile:
	var p := Projectile.new()
	p.vel = vel_in
	p.dmg = dmg_in
	p.source = source_in
	p.color = color_in
	p.radius = radius_in
	p.use_gravity = grav
	p.aoe = aoe_in
	p.homing_target = homing
	parent.add_child(p)
	p.global_position = pos
	return p

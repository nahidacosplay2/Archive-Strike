class_name Boss
extends Fighter

## Босс «секретного рейда»: гигантская Arisu (Armed) на паровой арене.
## Атаки: прицельный залп, радиальное кольцо (фаза II+), телеграф-луч (фаза III).

signal phase_changed(p: int)

var phase: int = 1
var boss_model_path: String = "res://models/Arisu (Battle).glb"
var hover_y: float = 3.4
var t: float = 0.0
var volley_t: float = 2.0
var radial_t: float = 6.0
var beam_state: int = 0          # 0 idle, 1 telegraph, 2 strike flash
var beam_t: float = 0.0
var beam_node: MeshInstance3D = null
var beam_lock_pos: Vector3 = Vector3.ZERO
var target: Fighter = null
var retarget_t: float = 0.0

func _ready() -> void:
	var scene := ML.load_scene(boss_model_path)
	collision_layer = base_collision_layer
	collision_mask = 0
	add_to_group("fighters")
	var cs := CollisionShape3D.new()
	var cap := CapsuleShape3D.new()
	cap.radius = 1.5
	cap.height = 4.8
	cs.shape = cap
	add_child(cs)
	if scene != null:
		model_wrap = ML.wrap_model(scene, 5.4)
		model_wrap.position.y = -2.7
		add_child(model_wrap)
		ML.play_idle(model_wrap)
	make_name_label(3.6, Color.html("#ff5d8f"), 96)
	# телеграф луча
	beam_node = MeshInstance3D.new()
	var cyl := CylinderMesh.new()
	cyl.top_radius = 1.5
	cyl.bottom_radius = 1.5
	cyl.height = 40.0
	cyl.radial_segments = 20
	beam_node.mesh = cyl
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.albedo_color = Color(1.0, 0.25, 0.4, 0.28)
	beam_node.material_override = m
	beam_node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	beam_node.visible = false
	add_child(beam_node)

func _physics_process(dt: float) -> void:
	tick_timers(dt)
	t += dt
	if not alive:
		return
	retarget_t -= dt
	if retarget_t <= 0.0:
		retarget_t = 0.5
		_pick_target()

	var anchor := Vector3.ZERO
	if target != null and is_instance_valid(target):
		anchor = target.global_position
	var ang := t * 0.22
	var desired := anchor + Vector3(cos(ang) * 12.5, hover_y + sin(t * 0.8) * 0.45, sin(ang) * 12.5)
	desired.y = max(desired.y, 2.6)
	global_position = global_position.lerp(desired, clamp(1.4 * dt, 0.0, 1.0))

	if target != null and is_instance_valid(target):
		var dir: Vector3 = target.global_position - global_position
		dir.y = 0.0
		if dir.length() > 0.1:
			rotation.y = lerp_angle(rotation.y, yaw_toward(dir.normalized()), clamp(3.0 * dt, 0.0, 1.0))

	_update_attacks(dt)

func _pick_target() -> void:
	var best: Fighter = null
	var best_d := 1e9
	for node in get_tree().get_nodes_in_group("fighters"):
		var f := node as Fighter
		if f == null or f == self or not f.alive or f.team == team:
			continue
		var d := global_position.distance_squared_to(f.global_position)
		if d < best_d:
			best_d = d
			best = f
	target = best

func _update_attacks(dt: float) -> void:
	if target == null or not is_instance_valid(target) or not target.alive:
		return
	var scene := get_tree().current_scene
	volley_t -= dt
	if volley_t <= 0.0:
		volley_t = randf_range(2.3, 3.1) * (1.0 if phase == 1 else 0.82)
		for i in 3:
			var from := global_position + Vector3(randf_range(-1.2, 1.2), randf_range(-0.6, 1.2), randf_range(-1.2, 1.2))
			var aim: Vector3 = (target.chest_pos() - from).normalized()
			aim += Vector3(randf_range(-0.03, 0.03), randf_range(-0.02, 0.02), randf_range(-0.03, 0.03))
			Projectile.spawn(scene, from, aim.normalized() * 30.0, 17.0, self, Color.html("#ff5d8f"), 0.2, false, 0.0)
	if phase >= 2:
		radial_t -= dt
		if radial_t <= 0.0:
			radial_t = randf_range(6.5, 8.5)
			for i in 14:
				var a := TAU * float(i) / 14.0 + randf_range(-0.05, 0.05)
				var dir := Vector3(cos(a), 0.12, sin(a)).normalized()
				Projectile.spawn(scene, global_position, dir * 16.0, 13.0, self, Color.html("#c9a7ff"), 0.18, false, 0.0)
	if phase >= 3:
		_update_beam(dt)

func _update_beam(dt: float) -> void:
	var scene := get_tree().current_scene
	if beam_state == 0:
		beam_t -= dt
		if beam_t <= 0.0:
			beam_state = 1
			beam_t = 1.0
			beam_lock_pos = target.global_position
			beam_node.visible = true
	elif beam_state == 1:
		beam_t -= dt
		if beam_t > 0.45:
			beam_lock_pos = target.global_position
		beam_node.global_position = Vector3(beam_lock_pos.x, 20.0, beam_lock_pos.z)
		if beam_t <= 0.0:
			beam_state = 0
			beam_t = randf_range(6.0, 9.0)
			beam_node.visible = false
			FX.burst(scene, Vector3(beam_lock_pos.x, 1.2, beam_lock_pos.z), Color.html("#ff5d8f"), 2.2, 0.45)
			FX.ring(scene, Vector3(beam_lock_pos.x, 0.4, beam_lock_pos.z), Color.html("#ff5d8f"), 2.0, 0.4)
			for node in get_tree().get_nodes_in_group("fighters"):
				var f := node as Fighter
				if f == null or f == self or not f.alive or f.team == team:
					continue
				var flat := Vector2(f.global_position.x - beam_lock_pos.x, f.global_position.z - beam_lock_pos.z)
				if flat.length() <= 1.7 and f.global_position.y < 7.0:
					f.take_damage(50.0, self)

func take_damage(amount: float, source: Node) -> void:
	super.take_damage(amount, source)
	if not alive or max_hp <= 0.0:
		return
	var frac := hp / max_hp
	var new_phase := 1
	if frac <= 0.33:
		new_phase = 3
	elif frac <= 0.66:
		new_phase = 2
	if new_phase != phase:
		phase = new_phase
		phase_changed.emit(phase)
		FX.ring(get_tree().current_scene, global_position + Vector3(0, -2.5, 0), Color.html("#ff5d8f"), 4.5, 0.6)
		if phase == 2:
			radial_t = min(radial_t, 2.5)
		if phase == 3:
			beam_t = min(beam_t, 2.0) if beam_state == 0 else beam_t

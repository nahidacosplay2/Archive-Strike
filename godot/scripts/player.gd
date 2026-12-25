class_name Player
extends Fighter

## Локальный игрок: вид от первого лица, распрыжка, оружие/способности/EX по data.gd.

var head: Node3D
var camera: Camera3D
var gun: Node3D
var muzzle: Node3D
var flash: OmniLight3D

var ammo: int = 0
var reloading: bool = false
var reload_t: float = 0.0
var fire_t: float = 0.0
var q_t: float = 0.0
var q_charges: int = 1
var nade_t: float = 0.0
var buff_t: float = 0.0          # overdrive (X Серiki)
var shake_t: float = 0.0
var recoil: float = 0.0
var bob_t: float = 0.0
var prev_jump: bool = false
var jumps_left: int = 1
var jet: float = 100.0
var turrets: Array = []
var hitmark_t: float = 0.0

const SENS := 0.0022
const GRAVITY := 22.0

func _ready() -> void:
	add_to_group("player")
	build_body("", 1.7, 0.35, 1.7)
	head = Node3D.new()
	head.position = Vector3(0, 1.55, 0)
	add_child(head)
	camera = Camera3D.new()
	camera.fov = 78.0
	camera.current = true
	head.add_child(camera)
	_build_gun()
	var w: Dictionary = char_data["weapon"]
	ammo = int(w["mag"])
	q_charges = 2 if String(char_data["q"]["kind"]) == "dash" and char_data["id"] == "shiroko" else 1
	jumps_left = 2 if char_data["id"] == "serika" else 1

func _build_gun() -> void:
	gun = Node3D.new()
	gun.position = Vector3(0.26, -0.24, -0.48)
	camera.add_child(gun)
	var accent: Color = char_data["accent"]
	var dark := StandardMaterial3D.new()
	dark.albedo_color = Color.html("#1b2432")
	dark.roughness = 0.45
	dark.metallic = 0.6
	var glow := StandardMaterial3D.new()
	glow.albedo_color = accent
	glow.emission_enabled = true
	glow.emission = accent
	glow.emission_energy_multiplier = 2.0
	var body := MeshInstance3D.new()
	var bb := BoxMesh.new()
	bb.size = Vector3(0.09, 0.14, 0.44)
	body.mesh = bb
	body.material_override = dark
	gun.add_child(body)
	var strip := MeshInstance3D.new()
	var sb := BoxMesh.new()
	sb.size = Vector3(0.095, 0.03, 0.3)
	strip.mesh = sb
	strip.material_override = glow
	strip.position = Vector3(0, 0.045, -0.03)
	gun.add_child(strip)
	var barrels := 2 if String(char_data["weapon"]["kind"]) == "beam" else 1
	for i in barrels:
		var off := 0.0 if barrels == 1 else (-0.035 if i == 0 else 0.035)
		var cyl := MeshInstance3D.new()
		var cm := CylinderMesh.new()
		cm.top_radius = 0.022
		cm.bottom_radius = 0.028
		cm.height = 0.34
		cm.radial_segments = 10
		cyl.mesh = cm
		cyl.material_override = dark
		cyl.rotation.x = PI * 0.5
		cyl.position = Vector3(off, 0.02, -0.36)
		gun.add_child(cyl)
	muzzle = Node3D.new()
	muzzle.position = Vector3(0, 0.02, -0.55)
	gun.add_child(muzzle)
	flash = OmniLight3D.new()
	flash.light_color = accent
	flash.light_energy = 0.0
	flash.omni_range = 7.0
	flash.shadow_enabled = false
	muzzle.add_child(flash)

func _unhandled_input(event: InputEvent) -> void:
	if not alive:
		return
	if event is InputEventMouseMotion and Input.get_mouse_mode() == Input.MOUSE_MODE_CAPTURED:
		rotate_y(-event.relative.x * SENS)
		head.rotate_x(-event.relative.y * SENS)
		head.rotation.x = clamp(head.rotation.x, -1.45, 1.45)
	elif event is InputEventKey and event.pressed and not event.echo:
		match event.physical_keycode:
			KEY_Q:
				use_q()
			KEY_X:
				use_x()
			KEY_E:
				throw_grenade()
			KEY_R:
				start_reload()

func _physics_process(dt: float) -> void:
	tick_timers(dt)
	if fire_t > 0.0: fire_t -= dt
	if q_t > 0.0:
		q_t -= dt
		if q_t <= 0.0:
			q_charges = 2 if char_data["id"] == "shiroko" else 1
	if nade_t > 0.0: nade_t -= dt
	if buff_t > 0.0: buff_t -= dt
	if hitmark_t > 0.0: hitmark_t -= dt
	if reloading:
		reload_t -= dt
		if reload_t <= 0.0:
			reloading = false
			ammo = int(char_data["weapon"]["mag"])
	if shake_t > 0.0: shake_t -= dt
	_update_turrets(dt)
	if not alive:
		return

	# --- движение ---
	var captured := Input.get_mouse_mode() == Input.MOUSE_MODE_CAPTURED
	var iz := 0.0
	var ix := 0.0
	if captured:
		if Input.is_physical_key_pressed(KEY_W): iz += 1.0
		if Input.is_physical_key_pressed(KEY_S): iz -= 1.0
		if Input.is_physical_key_pressed(KEY_D): ix += 1.0
		if Input.is_physical_key_pressed(KEY_A): ix -= 1.0
	var fwd := -global_transform.basis.z
	fwd.y = 0.0
	fwd = fwd.normalized()
	var right := global_transform.basis.x
	right.y = 0.0
	right = right.normalized()
	var wish := (fwd * iz + right * ix)
	if wish.length() > 0.01:
		wish = wish.normalized()
	var speed := move_speed()
	if speedbuff_t > 0.0:
		speed *= 1.2
	if captured and Input.is_physical_key_pressed(KEY_SHIFT):
		speed *= 1.3
	var jump_held := captured and Input.is_physical_key_pressed(KEY_SPACE)
	var jump_pressed := jump_held and not prev_jump
	prev_jump = jump_held

	var flying := false
	if is_on_floor():
		ground_move(dt, wish, speed, 65.0)
		jumps_left = 2 if char_data["id"] == "serika" else 1
		jet = min(100.0, jet + 65.0 * dt)
		if jump_pressed:
			velocity.y = float(char_data["jump"])
			jumps_left -= 1
	else:
		air_move(dt, wish, speed, 13.0)
		if bool(char_data.get("flight", false)) and jump_held and jet > 0.0:
			velocity.y = move_toward(velocity.y, 6.2, 46.0 * dt)
			jet = max(0.0, jet - 38.0 * dt)
			flying = true
		elif jump_pressed and jumps_left > 0:
			velocity.y = float(char_data["jump"]) * 0.95
			jumps_left -= 1
		if not flying:
			apply_gravity(dt, GRAVITY)
	if is_on_floor() and velocity.y < 0.0 and not flying:
		velocity.y = -0.5
	do_move(dt)

	# --- стрельба ---
	if captured and Input.is_mouse_button_pressed(MOUSE_BUTTON_LEFT) and fire_t <= 0.0 and not reloading:
		if ammo <= 0:
			start_reload()
		else:
			_try_fire()

func _process(dt: float) -> void:
	if camera == null:
		return
	var hv := Vector3(velocity.x, 0, velocity.z).length()
	if is_on_floor() and hv > 0.5:
		bob_t += dt * hv * 1.5
		gun.position.y = -0.24 + sin(bob_t) * 0.012
		gun.position.x = 0.26 + cos(bob_t * 0.5) * 0.006
	recoil = move_toward(recoil, 0.0, 7.0 * dt)
	gun.position.z = -0.48 + recoil * 0.07
	gun.rotation.x = recoil * 0.14
	flash.light_energy = move_toward(flash.light_energy, 0.0, 26.0 * dt)
	if shake_t > 0.0:
		camera.h_offset = randf_range(-0.03, 0.03) * shake_t * 4.0
		camera.v_offset = randf_range(-0.03, 0.03) * shake_t * 4.0
	else:
		camera.h_offset = 0.0
		camera.v_offset = 0.0

func _cam_dir() -> Vector3:
	return -camera.global_transform.basis.z

func _shoot_ray(from: Vector3, dir: Vector3, range_: float, mask := 0xFFFFFFFF) -> Dictionary:
	return raycast(from, from + dir * range_, mask)

func _damage_at(res: Dictionary, dmg: float, pierce := false) -> float:
	var dealt := 0.0
	if res.is_empty():
		return 0.0
	var col = res.get("collider")
	if col is Fighter and col != self and (col as Fighter).alive:
		var f := col as Fighter
		if f.team != team:
			f.take_damage(dmg, self)
			dealt += dmg
			hitmark_t = 0.14
			ex_meter = min(100.0, ex_meter + dmg * 0.3)
			hit_confirmed.emit()
	return dealt

func _try_fire() -> void:
	var w: Dictionary = char_data["weapon"]
	ammo -= 1
	fire_t = float(w["rof"]) * (0.55 if buff_t > 0.0 else 1.0)
	recoil = 1.0
	flash.light_energy = 2.4
	var accent: Color = char_data["accent"]
	var dmg := float(w["dmg"]) * (1.8 if buff_t > 0.0 else 1.0)
	var kind := String(w["kind"])
	var scene := get_tree().current_scene
	var from := camera.global_position
	var dir := _cam_dir()
	var spread := float(w["spread"])
	if kind == "proj":
		var jdir := (dir + camera.global_transform.basis.x * randf_range(-spread, spread) + camera.global_transform.basis.y * randf_range(-spread, spread)).normalized()
		Projectile.spawn(scene, muzzle.global_position, jdir * 55.0, dmg, self, accent, 0.13, false, float(w.get("aoe", 0.0)))
		return
	var end := from + dir * float(w["range"])
	var pierced := false
	for p in int(w.get("pellets", 1)):
		var off := Vector3.ZERO
		if spread > 0.0:
			off = (camera.global_transform.basis.x * randf_range(-spread, spread) + camera.global_transform.basis.y * randf_range(-spread, spread))
		var d := (dir + off).normalized()
		var res := _shoot_ray(from, d, float(w["range"]))
		var hitpos := end
		if not res.is_empty():
			hitpos = res["position"]
		if kind == "beam":
			FX.tracer(scene, muzzle.global_position, hitpos, Color.html("#bfefff"), 0.05, 0.12)
			_beam_pierce(from, d, float(w["range"]), dmg)
			pierced = true
		else:
			FX.tracer(scene, muzzle.global_position, hitpos, accent, 0.022, 0.07)
			_damage_at(res, dmg)
			var c = res.get("collider")
			if c is Fighter:
				FX.burst(scene, hitpos, accent, 0.4)
	if kind == "beam" and not pierced:
		pass
	if ammo <= 0:
		start_reload()

func _beam_pierce(from: Vector3, dir: Vector3, range_: float, dmg: float) -> void:
	for node in get_tree().get_nodes_in_group("fighters"):
		var f := node as Fighter
		if f == null or f == self or not f.alive or f.team == team:
			continue
		var rel: Vector3 = f.chest_pos() - from
		var t := rel.dot(dir)
		if t < 0.0 or t > range_:
			continue
		var perp: Vector3 = rel - dir * t
		if perp.length() < 0.85:
			f.take_damage(dmg, self)
			hitmark_t = 0.14
			ex_meter = min(100.0, ex_meter + dmg * 0.3)
			hit_confirmed.emit()

func start_reload() -> void:
	var w: Dictionary = char_data["weapon"]
	if reloading or ammo >= int(w["mag"]):
		return
	reloading = true
	reload_t = float(w["reload"])

func throw_grenade() -> void:
	if nade_t > 0.0 or not alive:
		return
	nade_t = 1.1
	var vel := _cam_dir() * 21.0 + Vector3(0, 3.5, 0)
	Projectile.spawn(get_tree().current_scene, muzzle.global_position, vel, 85.0, self, Color.html("#ffb65c"), 0.16, true, 4.4)

func _enemies_in_radius(center: Vector3, r: float) -> Array:
	var out: Array = []
	for node in get_tree().get_nodes_in_group("fighters"):
		var f := node as Fighter
		if f == null or f == self or not f.alive or f.team == team:
			continue
		if f.global_position.distance_to(center) <= r:
			out.append(f)
	return out

func use_q() -> void:
	if q_t > 0.0 or not alive or reloading:
		return
	var q: Dictionary = char_data["q"]
	var kind := String(q["kind"])
	var scene := get_tree().current_scene
	var fwd := -global_transform.basis.z
	fwd.y = 0.0
	fwd = fwd.normalized()
	match kind:
		"dash":
			if q_charges <= 0:
				return
			var up := 6.0 if char_data["id"] == "serika" else 1.6
			velocity += fwd * 19.0 + Vector3(0, up, 0)
			q_charges -= 1
			FX.burst(scene, global_position + Vector3(0, 1.2, 0), char_data["accent"], 0.9)
			if q_charges <= 0:
				q_t = float(q["cd"])
			return
		"shield":
			shield_hp = 140.0 if char_data["id"] == "hoshino" else 80.0
			shield_t = 5.0
			FX.ring(scene, global_position + Vector3(0, 0.3, 0), Color.html("#7ee0ff"), 1.6, 0.45)
		"heal":
			heal(70.0)
			FX.burst(scene, chest_pos(), Color.html("#8effa8"), 0.8)
		"ping":
			for e in _enemies_in_radius(global_position, 999.0):
				(e as Fighter).reveal(6.0)
			FX.ring(scene, global_position + Vector3(0, 1.0, 0), Color.html("#c9a7ff"), 3.0, 0.5)
		"turret":
			_spawn_turret()
		"jump":
			velocity.y = 13.5
			speedbuff_t = 3.0
			FX.ring(scene, global_position + Vector3(0, 0.2, 0), Color.html("#ffd76e"), 1.4, 0.4)
		"blink":
			var from := chest_pos()
			var to := from + fwd * 11.0
			var res := raycast(from, to, 1)
			var dest := to
			if not res.is_empty():
				dest = res["position"] - fwd * 1.2
			FX.burst(scene, from, Color.html("#b8c4ff"), 0.9)
			global_position = Vector3(dest.x, global_position.y, dest.z)
			FX.burst(scene, chest_pos(), Color.html("#b8c4ff"), 0.9)
	q_t = float(q["cd"])
	q_charges = 2 if char_data["id"] == "shiroko" else 1

func use_x() -> void:
	if ex_meter < 100.0 or not alive:
		return
	ex_meter = 0.0
	var x: Dictionary = char_data["x"]
	var kind := String(x["kind"])
	var scene := get_tree().current_scene
	var accent: Color = char_data["accent"]
	var from := camera.global_position
	var dir := _cam_dir()
	match kind:
		"mega_beam":
			var res := _shoot_ray(from, dir, 160.0)
			var end := from + dir * 160.0
			if not res.is_empty():
				end = res["position"]
			FX.tracer(scene, muzzle.global_position, end, Color.WHITE, 0.13, 0.22)
			FX.burst(scene, end, accent, 1.4, 0.4)
			flash.light_energy = 3.0
			_beam_pierce(from, dir, 160.0, float(x["dmg"]))
		"volley":
			var foes := _enemies_in_radius(global_position, 90.0)
			foes.sort_custom(func(a, b): return global_position.distance_squared_to((a as Node3D).global_position) < global_position.distance_squared_to((b as Node3D).global_position))
			for i in 6:
				var tgt: Node3D = null
				if foes.size() > 0:
					tgt = foes[i % foes.size()]
				var d := dir
				if tgt != null:
					d = ((tgt as Fighter).chest_pos() - muzzle.global_position).normalized()
					d = (d + Vector3(randf_range(-0.06, 0.06), randf_range(-0.04, 0.08), randf_range(-0.06, 0.06))).normalized()
				Projectile.spawn(scene, muzzle.global_position + Vector3(randf_range(-0.3, 0.3), randf_range(0.0, 0.3), 0), d * 52.0, float(x["dmg"]), self, accent, 0.15, false, 1.6, tgt)
		"nova":
			FX.ring(scene, global_position + Vector3(0, 1.0, 0), Color.html("#ffb65c"), 5.0, 0.5)
			for e in _enemies_in_radius(global_position, 6.0):
				var f := e as Fighter
				f.take_damage(float(x["dmg"]), self)
				var away: Vector3 = f.global_position - global_position
				away.y = 0.0
				f.add_impulse(away.normalized() * 13.0 + Vector3(0, 5.0, 0))
		"emp":
			FX.ring(scene, global_position + Vector3(0, 1.2, 0), Color.html("#7ee0ff"), 9.0, 0.6)
			for e in _enemies_in_radius(global_position, 13.0):
				var f := e as Fighter
				f.shield_hp = 0.0
				f.slow_t = 3.0
		"rain":
			var res := _shoot_ray(from, dir, 70.0)
			var center := from + dir * 35.0
			if not res.is_empty():
				center = res["position"]
			center.y = max(center.y, 0.0)
			for i in 12:
				var pos := center + Vector3(randf_range(-4.5, 4.5), 17.0 + randf_range(0.0, 4.0), randf_range(-4.5, 4.5))
				Projectile.spawn(scene, pos, Vector3(randf_range(-2.0, 2.0), -40.0, randf_range(-2.0, 2.0)), float(x["dmg"]), self, Color.html("#ffd76e"), 0.14, false, 2.6)
		"overdrive":
			buff_t = 8.0
			FX.burst(scene, chest_pos(), Color.html("#a8ffb0"), 1.2)

func _spawn_turret() -> void:
	var scene := get_tree().current_scene
	var root := Node3D.new()
	root.position = global_position + Vector3(0, 1.0, 0)
	var dark := StandardMaterial3D.new()
	dark.albedo_color = Color.html("#22314a")
	dark.roughness = 0.4
	dark.metallic = 0.6
	var glowm := StandardMaterial3D.new()
	glowm.albedo_color = Color.html("#7ee0ff")
	glowm.emission_enabled = true
	glowm.emission = Color.html("#7ee0ff")
	glowm.emission_energy_multiplier = 2.0
	var b1 := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = Vector3(0.4, 0.5, 0.4)
	b1.mesh = bm
	b1.material_override = dark
	root.add_child(b1)
	var b2 := MeshInstance3D.new()
	var bm2 := BoxMesh.new()
	bm2.size = Vector3(0.5, 0.12, 0.7)
	b2.mesh = bm2
	b2.material_override = glowm
	b2.position = Vector3(0, 0.3, 0)
	root.add_child(b2)
	root.set_meta("team", team)
	scene.add_child(root)
	root.global_position = global_position + Vector3(0, 1.0, 0) + (-global_transform.basis.z) * 1.2
	turrets.append({"node": root, "life": 18.0, "fire": 0.3})
	FX.burst(scene, root.global_position + Vector3(0, 0.4, 0), Color.html("#7ee0ff"), 1.0)

func _update_turrets(dt: float) -> void:
	var keep: Array = []
	for t in turrets:
		var node: Node3D = t["node"]
		if not is_instance_valid(node):
			continue
		t["life"] -= dt
		t["fire"] -= dt
		if t["life"] <= 0.0:
			FX.burst(get_tree().current_scene, node.global_position + Vector3(0, 0.3, 0), Color.html("#7ee0ff"), 0.8)
			node.queue_free()
			continue
		if t["fire"] <= 0.0:
			t["fire"] = 0.8
			var best: Fighter = null
			var best_d := 27.0
			for e in _enemies_in_radius(node.global_position, 27.0):
				var f := e as Fighter
				var d := f.global_position.distance_to(node.global_position)
				if d < best_d:
					var r: Dictionary = raycast(node.global_position + Vector3(0, 0.4, 0), f.chest_pos())
					if r.is_empty() or r.get("collider") == f:
						best = f
						best_d = d
			if best != null:
				var from := node.global_position + Vector3(0, 0.4, 0)
				var res: Dictionary = raycast(from, best.chest_pos() + Vector3(0, 0.8, 0))
				var hitpos: Vector3 = best.chest_pos()
				if not res.is_empty():
					hitpos = res["position"]
					if res.get("collider") == best:
						best.take_damage(12.0, self)
						ex_meter = min(100.0, ex_meter + 3.0)
				FX.tracer(get_tree().current_scene, from, hitpos, Color.html("#7ee0ff"), 0.03, 0.08)
		keep.append(t)
	turrets = keep

func take_damage(amount: float, source: Node) -> void:
	super.take_damage(amount, source)
	if alive:
		shake_t = 0.3

func reset_for_respawn() -> void:
	ammo = int(char_data["weapon"]["mag"])
	reloading = false
	fire_t = 0.0
	q_t = 0.0
	q_charges = 2 if char_data["id"] == "shiroko" else 1
	buff_t = 0.0
	jet = 100.0
	head.rotation = Vector3.ZERO
	camera.h_offset = 0.0
	camera.v_offset = 0.0

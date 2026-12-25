class_name Bot
extends Fighter

## Бот: преследует врага, стрейфится, прыгает, стреляет очередями.
## passive=true — неподвижная мишень для тренировки.

var passive: bool = false
var arena_half: float = 24.0
var target: Fighter = null

var retarget_t: float = 0.0
var los: bool = false
var los_t: float = 0.0
var strafe_sign: float = 1.0
var strafe_t: float = 0.0
var shoot_t: float = 0.0
var burst_left: int = 0
var burst_pause_t: float = 0.0
var jump_t: float = 0.0
var wander_target: Vector3 = Vector3.ZERO
var has_wander: bool = false
var anim_t: float = 0.0

const GRAVITY := 22.0

func _ready() -> void:
	var model_path := "res://models/" + String(char_data["model"])
	build_body(model_path, 1.7, 0.35, 1.7)
	var col := Color.html("#ff8fb3") if team != 0 else Color.html("#7fe3ff")
	if team == -1:
		col = Color.html("#ff8fb3")
	make_name_label(2.05, col)

func _physics_process(dt: float) -> void:
	tick_timers(dt)
	if not alive:
		return
	_update_label()
	retarget_t -= dt
	if retarget_t <= 0.0:
		retarget_t = 0.4
		_pick_target()
	los_t -= dt
	if los_t <= 0.0:
		los_t = 0.15
		_update_los()

	apply_gravity(dt, GRAVITY)
	if passive:
		ground_move(dt, Vector3.ZERO, 0.0, 60.0)
		do_move(dt)
		return

	var wish := Vector3.ZERO
	var speed := move_speed() * 0.94
	if target != null and is_instance_valid(target) and target.alive:
		var to: Vector3 = target.global_position - global_position
		to.y = 0.0
		var dist := to.length()
		var dir := to.normalized() if dist > 0.01 else Vector3.ZERO
		var fwd_amt := 0.0
		if dist > 16.0:
			fwd_amt = 1.0
		elif dist < 8.0:
			fwd_amt = -0.45
		strafe_t -= dt
		if strafe_t <= 0.0:
			strafe_t = randf_range(1.1, 2.4)
			strafe_sign = -strafe_sign if randf() < 0.7 else strafe_sign
		var perp := Vector3(-dir.z, 0, dir.x) * strafe_sign
		wish = dir * fwd_amt + perp * 0.75
		if wish.length() > 0.01:
			wish = wish.normalized()
		# прыжок: цель выше или случайно в стрейфе
		jump_t -= dt
		if is_on_floor() and jump_t <= 0.0:
			if target.global_position.y > global_position.y + 1.6:
				velocity.y = float(char_data["jump"]) * 0.95
				jump_t = 0.8
			elif randf() < 0.25:
				velocity.y = float(char_data["jump"]) * 0.7
				jump_t = randf_range(1.2, 2.6)
	else:
		if not has_wander or Vector2(global_position.x - wander_target.x, global_position.z - wander_target.z).length() < 2.0:
			wander_target = Vector3(randf_range(-arena_half + 3.0, arena_half - 3.0), 0, randf_range(-arena_half + 3.0, arena_half - 3.0))
			has_wander = true
		var wd: Vector3 = wander_target - global_position
		wd.y = 0.0
		wish = wd.normalized() if wd.length() > 0.01 else Vector3.ZERO

	if is_on_floor():
		ground_move(dt, wish, speed, 45.0)
	else:
		air_move(dt, wish, speed, 10.0)
	do_move(dt)

	# лицо по движению/цели
	var face_dir := wish
	if target != null and los:
		face_dir = target.global_position - global_position
		face_dir.y = 0.0
	if face_dir.length() > 0.05:
		rotation.y = lerp_angle(rotation.y, yaw_toward(face_dir.normalized()), clamp(10.0 * dt, 0.0, 1.0))

	# модель: лёгкое покачивание при беге
	if model_wrap != null:
		var hv := Vector3(velocity.x, 0, velocity.z).length()
		anim_t += dt * (2.0 + hv * 1.6)
		model_wrap.position.y = abs(sin(anim_t)) * 0.05 * min(hv, 1.0)

	_update_shooting(dt)

func _update_label() -> void:
	if name_label == null:
		return
	if reveal_t > 0.0:
		name_label.no_depth_test = true
		name_label.modulate = Color.html("#ff4d6d")
	else:
		name_label.no_depth_test = false
		name_label.modulate = Color.html("#7fe3ff") if team == 0 else Color.html("#ff8fb3")

func _pick_target() -> void:
	var best: Fighter = null
	var best_d := 1e9
	for node in get_tree().get_nodes_in_group("fighters"):
		var f := node as Fighter
		if f == null or f == self or not f.alive:
			continue
		if not is_enemy(f):
			continue
		var d := global_position.distance_squared_to(f.global_position)
		if d < best_d:
			best_d = d
			best = f
	target = best

func _update_los() -> void:
	los = false
	if target == null or not is_instance_valid(target) or not target.alive:
		return
	var res: Dictionary = raycast(chest_pos(), target.chest_pos())
	los = res.is_empty() or res.get("collider") == target

func _update_shooting(dt: float) -> void:
	if target == null or not is_instance_valid(target) or not target.alive or not los:
		burst_left = 0
		return
	var w: Dictionary = char_data["weapon"]
	var dist := global_position.distance_to(target.global_position)
	if dist > float(w["range"]):
		return
	if burst_pause_t > 0.0:
		burst_pause_t -= dt
		return
	if burst_left <= 0:
		burst_left = randi_range(3, 6)
		shoot_t = 0.0
	shoot_t -= dt
	if shoot_t <= 0.0:
		shoot_t = max(float(w["rof"]), 0.16)
		burst_left -= 1
		_fire_once(dist)
		if burst_left <= 0:
			burst_pause_t = randf_range(0.7, 1.4) / max(Data.difficulty, 0.3)

func _fire_once(dist: float) -> void:
	var w: Dictionary = char_data["weapon"]
	var kind := String(w["kind"])
	var from := chest_pos()
	var accent: Color = char_data["accent"]
	var scene := get_tree().current_scene
	var dmg := float(w["dmg"]) * Data.difficulty
	if kind == "proj":
		var aim: Vector3 = target.chest_pos() - from
		aim = aim.normalized()
		Projectile.spawn(scene, from, (aim + Vector3(randf_range(-0.03, 0.03), randf_range(-0.02, 0.02), randf_range(-0.03, 0.03))).normalized() * 42.0, dmg, self, accent, 0.14, false, float(w.get("aoe", 0.0)))
		return
	var spread_amt := float(w["spread"]) * dist * 2.4 / max(Data.difficulty, 0.3)
	for p in int(w.get("pellets", 1)):
		var aim_point: Vector3 = target.chest_pos() + Vector3(randf_range(-spread_amt, spread_amt), randf_range(-spread_amt, spread_amt) * 0.7, randf_range(-spread_amt, spread_amt))
		var dir := (aim_point - from).normalized()
		var res: Dictionary = raycast(from, from + dir * float(w["range"]))
		var hitpos := from + dir * float(w["range"])
		if not res.is_empty():
			hitpos = res["position"]
			var col = res.get("collider")
			if col is Fighter and col != self and (col as Fighter).team != team and (col as Fighter).alive:
				(col as Fighter).take_damage(dmg, self)
				FX.burst(scene, hitpos, accent, 0.4)
		FX.tracer(scene, from + dir * 0.6, hitpos, accent, 0.022, 0.07)

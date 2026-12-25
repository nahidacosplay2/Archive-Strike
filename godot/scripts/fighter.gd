class_name Fighter
extends CharacterBody3D

## Общий боец: HP/щит, урон, импульсы, смерть/респавн, LOS-рейкасты.
## Наследники: Player (вид от первого лица), Bot (обычные противники), Boss.

signal died(attacker)
signal hp_changed
signal hit_confirmed

var char_data: Dictionary = {}
var team: int = 0
var display_name: String = "Боец"

var max_hp: float = 100.0
var hp: float = 100.0
var shield_hp: float = 0.0
var shield_t: float = 0.0
var alive: bool = true

var ex_meter: float = 0.0
var kb: Vector3 = Vector3.ZERO
var slow_t: float = 0.0
var reveal_t: float = 0.0
var speedbuff_t: float = 0.0
var dmg_taken_decay_t: float = 0.0

var model_wrap: Node3D = null
var name_label: Label3D = null
var base_collision_layer: int = 2

func setup(data: Dictionary, team_in: int, dname: String) -> void:
	char_data = data
	team = team_in
	display_name = dname
	max_hp = float(data.get("hp", 100.0))
	hp = max_hp

func build_body(model_path: String, target_h: float, capsule_r: float, capsule_h: float, model_y := 0.0) -> void:
	collision_layer = base_collision_layer
	collision_mask = 1 | 2
	floor_snap_length = 0.4
	add_to_group("fighters")
	var cs := CollisionShape3D.new()
	var cap := CapsuleShape3D.new()
	cap.radius = capsule_r
	cap.height = capsule_h
	cs.shape = cap
	cs.position = Vector3(0, capsule_h * 0.5 + model_y, 0)
	add_child(cs)
	if model_path != "":
		var scene := ML.load_scene(model_path)
		if scene != null:
			model_wrap = ML.wrap_model(scene, target_h)
			model_wrap.position.y = model_y
			add_child(model_wrap)
			ML.play_idle(model_wrap)

func make_name_label(y: float, color: Color, font_px := 64) -> void:
	name_label = Label3D.new()
	name_label.text = display_name
	name_label.font_size = font_px
	name_label.pixel_size = 0.0042
	name_label.position = Vector3(0, y, 0)
	name_label.modulate = color
	name_label.outline_size = 10
	name_label.outline_modulate = Color(0, 0, 0, 0.55)
	name_label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	name_label.no_depth_test = false
	add_child(name_label)

func tick_timers(dt: float) -> void:
	if shield_t > 0.0:
		shield_t -= dt
		if shield_t <= 0.0:
			shield_hp = 0.0
			hp_changed.emit()
	if slow_t > 0.0:
		slow_t -= dt
	if reveal_t > 0.0:
		reveal_t -= dt
	if speedbuff_t > 0.0:
		speedbuff_t -= dt

func apply_gravity(dt: float, gravity := 22.0) -> void:
	if is_on_floor():
		if velocity.y < 0.0:
			velocity.y = -0.5
	else:
		velocity.y -= gravity * dt
		if velocity.y < -40.0:
			velocity.y = -40.0

func ground_move(dt: float, wish: Vector3, speed: float, accel: float) -> void:
	var hv := Vector3(velocity.x, 0, velocity.z)
	var target := wish * speed
	hv = hv.move_toward(target, accel * dt)
	velocity.x = hv.x
	velocity.z = hv.z

func air_move(dt: float, wish: Vector3, speed: float, accel: float) -> void:
	var hv := Vector3(velocity.x, 0, velocity.z)
	var target := wish * speed
	hv = hv.move_toward(target, accel * dt)
	velocity.x = hv.x
	velocity.z = hv.z

func do_move(dt: float) -> void:
	if kb.length() > 0.01:
		velocity += kb
		kb = kb.move_toward(Vector3.ZERO, 50.0 * dt)
	move_and_slide()

func move_speed() -> float:
	var s := float(char_data.get("speed", 6.2))
	if slow_t > 0.0:
		s *= 0.55
	if speedbuff_t > 0.0:
		s *= 1.25
	return s

func is_enemy(other: Node) -> bool:
	if other == self:
		return false
	if other is Fighter:
		return (other as Fighter).team != team or team == -1
	return false

func take_damage(amount: float, source: Node) -> void:
	if not alive or amount <= 0.0:
		return
	var left := amount
	if shield_hp > 0.0:
		var absorbed: float = min(shield_hp, left)
		shield_hp -= absorbed
		left -= absorbed
	hp -= left
	ex_meter = min(100.0, ex_meter + amount * 0.16)
	hp_changed.emit()
	if hp <= 0.0:
		hp = 0.0
		die(source)

func heal(amount: float) -> void:
	if not alive:
		return
	hp = min(max_hp, hp + amount)
	hp_changed.emit()

func die(attacker: Node) -> void:
	if not alive:
		return
	alive = false
	collision_layer = 0
	if model_wrap != null:
		model_wrap.visible = false
	if name_label != null:
		name_label.visible = false
	died.emit(attacker)

func respawn(pos: Vector3, yaw: float) -> void:
	hp = max_hp
	shield_hp = 0.0
	shield_t = 0.0
	slow_t = 0.0
	reveal_t = 0.0
	speedbuff_t = 0.0
	kb = Vector3.ZERO
	velocity = Vector3.ZERO
	global_position = pos
	rotation = Vector3(0, yaw, 0)
	collision_layer = base_collision_layer
	alive = true
	if model_wrap != null:
		model_wrap.visible = true
	if name_label != null:
		name_label.visible = true
	hp_changed.emit()

func add_impulse(v: Vector3) -> void:
	kb += v

func reveal(t: float) -> void:
	reveal_t = t

func raycast(from: Vector3, to: Vector3, mask := 0xFFFFFFFF) -> Dictionary:
	var q := PhysicsRayQueryParameters3D.create(from, to, mask, [get_rid()])
	q.collide_with_bodies = true
	q.collide_with_areas = false
	return get_world_3d().direct_space_state.intersect_ray(q)

func chest_pos() -> Vector3:
	return global_position + Vector3(0, 1.3, 0)

func yaw_toward(dir: Vector3) -> float:
	return atan2(-dir.x, -dir.z)

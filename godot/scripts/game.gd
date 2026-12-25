extends Node3D

## Матч: строит арену по режиму (ffa/team/train/boss), спавнит бойцов, ведёт счёт и HUD.

var mode: String = "ffa"
var player: Player
var boss: Boss = null
var arena_half: float = 20.0
var spawn_points: Array = []
var spinners: Array = []

var scores: Dictionary = {}
var deaths: Dictionary = {}
var pending_respawns: Array = []
var time_left: float = -1.0
var match_over: bool = false
var paused: bool = false
var last_hp: float = 100.0
var boss_phase: int = 1

# HUD
var hp_bar: ProgressBar
var hp_fill: StyleBoxFlat
var hp_label: Label
var ex_bar: ProgressBar
var jet_bar: ProgressBar
var jet_row: HBoxContainer
var q_label: Label
var ammo_label: Label
var timer_label: Label
var hitmark: Label
var killfeed: VBoxContainer
var announce_lbl: Label
var death_lbl: Label
var boss_box: VBoxContainer
var boss_bar: ProgressBar
var boss_phase_lbl: Label
var vignette: ColorRect
var pause_panel: CenterContainer
var end_panel: CenterContainer
var end_title: Label
var end_text: Label

const NAMES := ["Sensei", "ArisuFan", "KarinCalc", "HoshinoSleep", "YuukaMath", "SerikaGO", "MikaTop", "ShirokoRun"]

func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	mode = Data.match_mode
	randomize()
	_build_env_and_lights()
	match mode:
		"boss":
			arena_half = 24.0
			_build_boss_arena()
			time_left = -1.0
		"team":
			arena_half = 27.0
			_build_academy()
			time_left = 300.0
		"train":
			arena_half = 19.0
			_build_duel()
			time_left = -1.0
		_:
			arena_half = 20.0
			_build_duel()
			time_left = 300.0
	_build_hud()
	_spawn_all()
	_announce(_mode_title(), Color.WHITE)
	Input.set_mouse_mode(Input.MOUSE_MODE_CAPTURED)

func _mode_title() -> String:
	match mode:
		"ffa":
			return "ДУЭЛЬ · БЕЛЫЙ ЗАЛ\nкаждый сам за себя — 15 фрагов"
		"team":
			return "АКАДЕМИЯ МИЛЛЕНИУМА\n3 на 3 — 20 фрагов команды"
		"train":
			return "ТРЕНИРОВКА\nмишени и боты — без лимита"
		"boss":
			return "СЕКРЕТНЫЙ РЕЙД\nTENDOU ARISU"
	return "АРЕНА"

# ---------------- окружение и арены ----------------

func _mat(color: Color, rough := 0.8, metal := 0.0, emission := Color(0, 0, 0), e_energy := 0.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.roughness = rough
	m.metallic = metal
	if e_energy > 0.0:
		m.emission_enabled = true
		m.emission = emission
		m.emission_energy_multiplier = e_energy
	return m

func _box(pos: Vector3, size: Vector3, mat: Material, collide := true) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = size
	mi.mesh = bm
	mi.material_override = mat
	mi.position = pos
	add_child(mi)
	if collide:
		var body := StaticBody3D.new()
		body.collision_layer = 1
		body.collision_mask = 0
		body.add_to_group("world")
		var cs := CollisionShape3D.new()
		var sh := BoxShape3D.new()
		sh.size = size
		cs.shape = sh
		body.add_child(cs)
		body.position = pos
		add_child(body)
	return mi

func _pad(pos: Vector3) -> void:
	var mi := MeshInstance3D.new()
	var cm := CylinderMesh.new()
	cm.top_radius = 1.6
	cm.bottom_radius = 1.8
	cm.height = 0.18
	cm.radial_segments = 28
	mi.mesh = cm
	mi.material_override = _mat(Color.html("#0b2c4d"), 0.4, 0.5, Color.html("#35d6ff"), 1.6)
	mi.position = pos + Vector3(0, 0.09, 0)
	add_child(mi)
	var area := Area3D.new()
	area.collision_layer = 0
	area.collision_mask = 2
	var cs := CollisionShape3D.new()
	var sh := CylinderShape3D.new()
	sh.radius = 1.7
	sh.height = 1.6
	cs.shape = sh
	area.add_child(cs)
	area.position = pos + Vector3(0, 0.8, 0)
	add_child(area)
	area.body_entered.connect(func(body: Node3D) -> void:
		if body is Fighter and (body as Fighter).alive:
			(body as CharacterBody3D).velocity.y = 13.5
			FX.burst(self, pos + Vector3(0, 0.5, 0), Color.html("#35d6ff"), 1.1, 0.3))

func _ring_points(half: float, count: int) -> void:
	spawn_points.clear()
	for i in count:
		var a := TAU * float(i) / float(count)
		spawn_points.append(Vector3(cos(a) * (half - 4.0), 0.3, sin(a) * (half - 4.0)))

func _build_duel() -> void:
	var floor_mat := _mat(Color.html("#c3cedf"), 0.85)
	_box(Vector3(0, -0.5, 0), Vector3(arena_half * 2 + 4, 1, arena_half * 2 + 4), floor_mat)
	var wall_mat := _mat(Color.html("#8fa3bf"), 0.7)
	var h := arena_half + 2.0
	_box(Vector3(0, 2.0, -h), Vector3(arena_half * 2 + 4, 4, 1), wall_mat)
	_box(Vector3(0, 2.0, h), Vector3(arena_half * 2 + 4, 4, 1), wall_mat)
	_box(Vector3(-h, 2.0, 0), Vector3(1, 4, arena_half * 2 + 4), wall_mat)
	_box(Vector3(h, 2.0, 0), Vector3(1, 4, arena_half * 2 + 4), wall_mat)
	var trim := _mat(Color.html("#dfe9f7"), 0.5, 0.2, Color.html("#57c8ff"), 0.8)
	_box(Vector3(0, 0.5, 0), Vector3(7, 1, 7), trim)
	var cover := _mat(Color.html("#a7b8d0"), 0.75)
	var spots := [
		[8, 8, 3, 2, 3], [-8, 8, 3, 2, 3], [8, -8, 3, 2, 3], [-8, -8, 3, 2, 3],
		[12, 0, 2, 3, 4], [-12, 0, 2, 3, 4], [0, 12, 4, 3, 2], [0, -12, 4, 3, 2],
		[5, -13, 4, 1.4, 2], [-5, 13, 4, 1.4, 2],
	]
	for s in spots:
		_box(Vector3(s[0], s[3] * 0.5, s[1]), Vector3(s[2], s[3], s[4]), cover)
	for sx in [-1, 1]:
		for sz in [-1, 1]:
			_box(Vector3(sx * (arena_half - 3), 3.5, sz * (arena_half - 3)), Vector3(2.4, 7, 2.4), cover)
	_pad(Vector3(11, 0, 11))
	_pad(Vector3(-11, 0, -11))
	_ring_points(arena_half, 8)

func _build_academy() -> void:
	var floor_mat := _mat(Color.html("#71809c"), 0.9)
	_box(Vector3(0, -0.5, 0), Vector3(arena_half * 2 + 4, 1, arena_half * 2 + 4), floor_mat)
	var wall_mat := _mat(Color.html("#54657f"), 0.85)
	var h := arena_half + 2.0
	_box(Vector3(0, 3.0, -h), Vector3(arena_half * 2 + 4, 6, 1.2), wall_mat)
	_box(Vector3(0, 3.0, h), Vector3(arena_half * 2 + 4, 6, 1.2), wall_mat)
	_box(Vector3(-h, 3.0, 0), Vector3(1.2, 6, arena_half * 2 + 4), wall_mat)
	_box(Vector3(h, 3.0, 0), Vector3(1.2, 6, arena_half * 2 + 4), wall_mat)
	var b1 := _mat(Color.html("#93a7c4"), 0.8)
	var b2 := _mat(Color.html("#7e93b5"), 0.8)
	_box(Vector3(-14, 3, -10), Vector3(10, 6, 8), b1)
	_box(Vector3(14, 2.5, -12), Vector3(12, 5, 7), b2)
	_box(Vector3(-13, 2, 12), Vector3(9, 4, 9), b2)
	_box(Vector3(15, 3.5, 11), Vector3(10, 7, 8), b1)
	_box(Vector3(0, 1.0, 0), Vector3(8, 2, 8), _mat(Color.html("#a9bcd8"), 0.7))
	_box(Vector3(0, 3.0, -14), Vector3(6, 6, 5), b1)
	_box(Vector3(0, 2.5, 14), Vector3(6, 5, 5), b2)
	var glow_strip := _mat(Color.html("#20344f"), 0.5, 0.3, CYAN_GLOW, 1.2)
	_box(Vector3(-14, 6.1, -10), Vector3(10.2, 0.25, 8.2), glow_strip, false)
	_box(Vector3(15, 7.1, 11), Vector3(10.2, 0.25, 8.2), glow_strip, false)
	_pad(Vector3(20, 0, 20))
	_pad(Vector3(-20, 0, -20))
	_pad(Vector3(20, 0, -20))
	_pad(Vector3(-20, 0, 20))
	_ring_points(arena_half, 10)

const CYAN_GLOW := Color(0.37, 0.88, 1.0)

func _build_boss_arena() -> void:
	var floor_mat := _mat(Color.html("#171126"), 0.45, 0.55)
	_box(Vector3(0, -0.5, 0), Vector3(arena_half * 2 + 4, 1, arena_half * 2 + 4), floor_mat)
	var wall_mat := _mat(Color.html("#241a3d"), 0.6, 0.3)
	var h := arena_half + 2.0
	_box(Vector3(0, 3.0, -h), Vector3(arena_half * 2 + 4, 6, 1.2), wall_mat)
	_box(Vector3(0, 3.0, h), Vector3(arena_half * 2 + 4, 6, 1.2), wall_mat)
	_box(Vector3(-h, 3.0, 0), Vector3(1.2, 6, arena_half * 2 + 4), wall_mat)
	_box(Vector3(h, 3.0, 0), Vector3(1.2, 6, arena_half * 2 + 4), wall_mat)
	# светящееся кольцо в центре
	var tor := MeshInstance3D.new()
	var tm := TorusMesh.new()
	tm.inner_radius = 7.8
	tm.outer_radius = 8.15
	tm.rings = 64
	tm.ring_segments = 8
	tor.mesh = tm
	tor.material_override = _mat(Color.html("#3b1d5e"), 0.4, 0.2, Color.html("#ff5d8f"), 1.8)
	tor.rotation.x = PI * 0.5
	tor.position.y = 0.06
	add_child(tor)
	# кристаллы-колонны
	var crys := _mat(Color.html("#2a1850"), 0.3, 0.4, Color.html("#c9a7ff"), 0.7)
	for sx in [-1, 1]:
		for sz in [-1, 1]:
			var col := MeshInstance3D.new()
			var cm := CylinderMesh.new()
			cm.top_radius = 0.15
			cm.bottom_radius = 1.1
			cm.height = 8.0
			cm.radial_segments = 4
			col.mesh = cm
			col.material_override = crys
			col.position = Vector3(sx * (arena_half - 3.5), 4.0, sz * (arena_half - 3.5))
			col.rotation.y = randf_range(0, TAU)
			add_child(col)
			_box(Vector3(sx * (arena_half - 3.5), 1.0, sz * (arena_half - 3.5)), Vector3(2.6, 2, 2.6), _mat(Color.html("#241a3d"), 0.6, 0.3))
	# портальная арка на дальней стене
	var portal := Node3D.new()
	portal.position = Vector3(0, 3.4, -arena_half + 1.5)
	add_child(portal)
	var pm := _mat(Color.html("#3b1d5e"), 0.4, 0.2, Color.html("#ff5d8f"), 2.0)
	var r1 := MeshInstance3D.new()
	var t1 := TorusMesh.new()
	t1.inner_radius = 3.1
	t1.outer_radius = 3.3
	t1.rings = 64
	t1.ring_segments = 10
	r1.mesh = t1
	r1.material_override = pm
	r1.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	portal.add_child(r1)
	spinners.append({"node": r1, "speed": 0.4})
	var r2 := MeshInstance3D.new()
	var t2 := TorusMesh.new()
	t2.inner_radius = 2.6
	t2.outer_radius = 2.7
	t2.rings = 64
	t2.ring_segments = 10
	r2.mesh = t2
	r2.material_override = _mat(Color.html("#123a5e"), 0.4, 0.2, Color.html("#5ee1ff"), 1.8)
	r2.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	portal.add_child(r2)
	spinners.append({"node": r2, "speed": -0.55})
	# укрытия
	var cover := _mat(Color.html("#2e2150"), 0.55, 0.35)
	for spec in [[8, 6, 4, 1.6, 3], [-8, 6, 4, 1.6, 3], [10, -8, 3, 2.4, 4], [-10, -8, 3, 2.4, 4], [0, 12, 5, 1.4, 2]]:
		_box(Vector3(spec[0], spec[3] * 0.5, spec[1]), Vector3(spec[2], spec[3], spec[4]), cover)
	_pad(Vector3(16, 0, 16))
	_pad(Vector3(-16, 0, -16))
	_ring_points(arena_half, 8)

func _build_env_and_lights() -> void:
	var we := WorldEnvironment.new()
	var env := Environment.new()
	var sky_mat := ProceduralSkyMaterial.new()
	if mode == "boss":
		sky_mat.sky_top_color = Color(0.02, 0.005, 0.06)
		sky_mat.sky_horizon_color = Color(0.16, 0.05, 0.26)
		sky_mat.ground_bottom_color = Color(0.01, 0.0, 0.02)
		sky_mat.ground_horizon_color = Color(0.1, 0.04, 0.16)
		env.fog_light_color = Color(0.16, 0.07, 0.26)
		env.fog_density = 0.012
		env.ambient_light_color = Color(0.4, 0.3, 0.55)
		env.ambient_light_energy = 0.45
	else:
		sky_mat.sky_top_color = Color(0.15, 0.4, 0.75)
		sky_mat.sky_horizon_color = Color(0.65, 0.82, 0.98)
		sky_mat.ground_bottom_color = Color(0.2, 0.25, 0.35)
		sky_mat.ground_horizon_color = Color(0.55, 0.68, 0.85)
		env.fog_light_color = Color(0.65, 0.78, 0.95)
		env.fog_density = 0.004
		env.ambient_light_color = Color(0.7, 0.8, 0.95)
		env.ambient_light_energy = 0.7
	var sky := Sky.new()
	sky.sky_material = sky_mat
	env.background_mode = Environment.BG_SKY
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.fog_enabled = true
	env.fog_sky_affect = 0.4
	env.glow_enabled = true
	env.glow_intensity = 0.45
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	we.environment = env
	add_child(we)
	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-52, -35, 0)
	sun.light_energy = 0.9 if mode == "boss" else 1.35
	sun.light_color = Color.html("#ffb3c9") if mode == "boss" else Color.html("#fff2d8")
	sun.shadow_enabled = true
	add_child(sun)
	if mode == "boss":
		var pl := OmniLight3D.new()
		pl.position = Vector3(0, 6, -arena_half + 6)
		pl.light_color = Color.html("#ff5d8f")
		pl.light_energy = 1.6
		pl.omni_range = 26.0
		add_child(pl)

# ---------------- спавн ----------------

func _spawn_pos(i: int) -> Vector3:
	return spawn_points[i % spawn_points.size()]

func _yaw_to_center(pos: Vector3) -> float:
	var d: Vector3 = Vector3(0, 0, 0) - pos
	d.y = 0.0
	return atan2(-d.x, -d.z)

func _spawn_all() -> void:
	var pdata: Dictionary = Data.char_by_id(Data.char_id)
	player = Player.new()
	player.setup(pdata, 0, Data.player_name)
	add_child(player)
	var ppos := _spawn_pos(0)
	player.global_position = ppos
	player.rotation.y = _yaw_to_center(ppos)
	player.died.connect(_on_fighter_died.bind(player))
	player.hp_changed.connect(_on_player_hp_changed)
	last_hp = player.hp
	scores[player.display_name] = 0
	deaths[player.display_name] = 0

	var used_names: Array = []
	match mode:
		"ffa":
			for i in 5:
				var bd: Dictionary = Data.random_char_except(pdata["id"])
				var b := _make_bot(bd, 11 + i, _free_name(used_names), false, _spawn_pos(i + 1))
		"team":
			for i in 2:
				var bd: Dictionary = Data.random_char_except(pdata["id"])
				_make_bot(bd, 0, _free_name(used_names), false, _spawn_pos(i + 2))
			for i in 3:
				var bd2: Dictionary = Data.CHARS[randi() % Data.CHARS.size()]
				_make_bot(bd2, 1, _free_name(used_names), false, _spawn_pos(i + 5))
		"train":
			for i in 3:
				var bd: Dictionary = Data.random_char_except(pdata["id"])
				var b := _make_bot(bd, 21 + i, _free_name(used_names), true, Vector3(-6.0 + i * 6.0, 0.3, -10.0))
			for i in 2:
				var bd2: Dictionary = Data.random_char_except(pdata["id"])
				_make_bot(bd2, 25 + i, _free_name(used_names), false, _spawn_pos(i + 3))
		"boss":
			for i in 2:
				var bd: Dictionary = Data.random_char_except(pdata["id"])
				_make_bot(bd, 0, _free_name(used_names), false, _spawn_pos(i + 1))
			boss = Boss.new()
			var bdata := {"id": "boss", "hp": 9000.0, "speed": 0.0, "jump": 0.0, "accent": Color.html("#ff5d8f"), "weapon": {}, "q": {}, "x": {}}
			boss.setup(bdata, 99, "TENDOU ARISU")
			add_child(boss)
			boss.global_position = Vector3(0, 3.4, -8)
			boss.died.connect(_on_fighter_died.bind(boss))
			boss.phase_changed.connect(_on_boss_phase)
			scores[boss.display_name] = 0
			deaths[boss.display_name] = 0
			boss_box.visible = true

func _free_name(used: Array) -> String:
	for n in NAMES:
		if not used.has(n):
			used.append(n)
			return n
	return "Bot%d" % used.size()

func _make_bot(data: Dictionary, team: int, dname: String, passive: bool, pos: Vector3) -> Bot:
	var b := Bot.new()
	b.setup(data, team, dname)
	b.passive = passive
	b.arena_half = arena_half
	add_child(b)
	b.global_position = pos
	b.rotation.y = _yaw_to_center(pos)
	b.died.connect(_on_fighter_died.bind(b))
	scores[dname] = 0
	deaths[dname] = 0
	if passive:
		b.rotation.y = _yaw_to_center(pos) + PI
	return b

# ---------------- HUD ----------------

func _hud_label(text: String, size: int, color: Color, align := HORIZONTAL_ALIGNMENT_LEFT) -> Label:
	var l := Label.new()
	l.text = text
	l.horizontal_alignment = align
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", color)
	l.add_theme_color_override("font_outline_color", Color(0, 0, 0, 0.7))
	l.add_theme_constant_override("outline_size", 6)
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return l

func _bar(w: float, h: float, fill_color: Color) -> ProgressBar:
	var b := ProgressBar.new()
	b.min_value = 0
	b.max_value = 100
	b.value = 100
	b.show_percentage = false
	b.custom_minimum_size = Vector2(w, h)
	var bg := StyleBoxFlat.new()
	bg.bg_color = Color(0.05, 0.08, 0.14, 0.85)
	bg.set_corner_radius_all(4)
	var fill := StyleBoxFlat.new()
	fill.bg_color = fill_color
	fill.set_corner_radius_all(4)
	b.add_theme_stylebox_override("background", bg)
	b.add_theme_stylebox_override("fill", fill)
	b.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return b

func _build_hud() -> void:
	var layer := CanvasLayer.new()
	add_child(layer)
	vignette = ColorRect.new()
	vignette.color = Color(1, 0.15, 0.2, 0.0)
	vignette.set_anchors_preset(Control.PRESET_FULL_RECT)
	vignette.mouse_filter = Control.MOUSE_FILTER_IGNORE
	layer.add_child(vignette)
	# прицел и хитмаркер
	var cross := _hud_label("+", 26, Color(1, 1, 1, 0.9), HORIZONTAL_ALIGNMENT_CENTER)
	cross.set_anchors_preset(Control.PRESET_CENTER)
	cross.offset_left = -20
	cross.offset_right = 20
	cross.offset_top = -22
	cross.offset_bottom = 22
	layer.add_child(cross)
	hitmark = _hud_label("✕", 30, Color.html("#ff5d8f"), HORIZONTAL_ALIGNMENT_CENTER)
	hitmark.set_anchors_preset(Control.PRESET_CENTER)
	hitmark.offset_left = -20
	hitmark.offset_right = 20
	hitmark.offset_top = -24
	hitmark.offset_bottom = 24
	hitmark.modulate.a = 0.0
	layer.add_child(hitmark)
	# левый низ: HP / EX / Q
	var left := VBoxContainer.new()
	left.anchor_top = 1.0
	left.anchor_bottom = 1.0
	left.offset_left = 20
	left.offset_top = -118
	left.offset_bottom = -16
	left.add_theme_constant_override("separation", 4)
	layer.add_child(left)
	hp_label = _hud_label("HP 100", 16, Color.WHITE)
	left.add_child(hp_label)
	hp_bar = _bar(280, 16, Color.html("#8eff6e"))
	hp_fill = hp_bar.get_theme_stylebox("fill") as StyleBoxFlat
	left.add_child(hp_bar)
	ex_bar = _bar(280, 8, Color.html("#ffd76e"))
	ex_bar.value = 0
	left.add_child(ex_bar)
	jet_row = HBoxContainer.new()
	var jl := _hud_label("JET", 11, CYAN_GLOW)
	jet_row.add_child(jl)
	jet_bar = _bar(180, 7, CYAN_GLOW)
	jet_row.add_child(jet_bar)
	jet_row.visible = bool(Data.char_by_id(Data.char_id).get("flight", false))
	left.add_child(jet_row)
	q_label = _hud_label("Q · ГОТОВ", 13, CYAN_GLOW)
	left.add_child(q_label)
	# правый низ: патроны
	var right := VBoxContainer.new()
	right.anchor_left = 1.0
	right.anchor_right = 1.0
	right.anchor_top = 1.0
	right.anchor_bottom = 1.0
	right.offset_left = -300
	right.offset_right = -20
	right.offset_top = -104
	right.offset_bottom = -16
	right.alignment = BoxContainer.ALIGNMENT_END
	layer.add_child(right)
	ammo_label = _hud_label("30 / ∞", 40, Color.WHITE, HORIZONTAL_ALIGNMENT_RIGHT)
	right.add_child(ammo_label)
	var wname := _hud_label(String(Data.char_by_id(Data.char_id)["weapon"]["name"]), 13, Color.html("#9db9d6"), HORIZONTAL_ALIGNMENT_RIGHT)
	right.add_child(wname)
	right.add_child(_hud_label("R — перезарядка · E — граната · X — EX", 11, Color.html("#7d9bbd"), HORIZONTAL_ALIGNMENT_RIGHT))
	# верх: таймер
	timer_label = _hud_label("5:00", 24, Color.WHITE, HORIZONTAL_ALIGNMENT_CENTER)
	timer_label.set_anchors_preset(Control.PRESET_CENTER_TOP)
	timer_label.offset_left = -100
	timer_label.offset_right = 100
	timer_label.offset_top = 10
	layer.add_child(timer_label)
	# босс-бар
	boss_box = VBoxContainer.new()
	boss_box.set_anchors_preset(Control.PRESET_CENTER_TOP)
	boss_box.offset_left = -270
	boss_box.offset_right = 270
	boss_box.offset_top = 48
	boss_box.add_theme_constant_override("separation", 2)
	boss_box.visible = false
	layer.add_child(boss_box)
	var bn := _hud_label("TENDOU ARISU (ARMED)", 18, Color.html("#ff8fb3"), HORIZONTAL_ALIGNMENT_CENTER)
	boss_box.add_child(bn)
	boss_bar = _bar(540, 14, Color.html("#ff5d8f"))
	boss_box.add_child(boss_bar)
	boss_phase_lbl = _hud_label("ФАЗА I", 13, Color.html("#ffd76e"), HORIZONTAL_ALIGNMENT_CENTER)
	boss_box.add_child(boss_phase_lbl)
	# киллфид
	killfeed = VBoxContainer.new()
	killfeed.offset_left = 20
	killfeed.offset_top = 76
	killfeed.add_theme_constant_override("separation", 2)
	layer.add_child(killfeed)
	# анонс и смерть
	announce_lbl = _hud_label("", 30, Color.WHITE, HORIZONTAL_ALIGNMENT_CENTER)
	announce_lbl.set_anchors_preset(Control.PRESET_CENTER_TOP)
	announce_lbl.offset_left = -400
	announce_lbl.offset_right = 400
	announce_lbl.offset_top = 130
	announce_lbl.modulate.a = 0.0
	layer.add_child(announce_lbl)
	death_lbl = _hud_label("", 26, Color.html("#ff5d8f"), HORIZONTAL_ALIGNMENT_CENTER)
	death_lbl.set_anchors_preset(Control.PRESET_CENTER)
	death_lbl.offset_left = -300
	death_lbl.offset_right = 300
	death_lbl.offset_top = -60
	death_lbl.offset_bottom = -20
	death_lbl.visible = false
	layer.add_child(death_lbl)
	_build_pause_panel(layer)
	_build_end_panel(layer)

func _build_pause_panel(layer: CanvasLayer) -> void:
	pause_panel = CenterContainer.new()
	pause_panel.set_anchors_preset(Control.PRESET_FULL_RECT)
	pause_panel.process_mode = Node.PROCESS_MODE_ALWAYS
	pause_panel.visible = false
	layer.add_child(pause_panel)
	var p := PanelContainer.new()
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(0.03, 0.06, 0.12, 0.95)
	sb.border_color = CYAN_GLOW
	sb.set_border_width_all(1)
	sb.set_corner_radius_all(8)
	sb.set_content_margin_all(24)
	p.add_theme_stylebox_override("panel", sb)
	pause_panel.add_child(p)
	var vb := VBoxContainer.new()
	vb.add_theme_constant_override("separation", 12)
	p.add_child(vb)
	vb.add_child(_hud_label("ПАУЗА", 28, Color.WHITE, HORIZONTAL_ALIGNMENT_CENTER))
	var resume := _menu_button("ПРОДОЛЖИТЬ")
	resume.pressed.connect(_resume)
	vb.add_child(resume)
	var tomenu := _menu_button("В МЕНЮ")
	tomenu.pressed.connect(func() -> void:
		get_tree().paused = false
		Input.set_mouse_mode(Input.MOUSE_MODE_VISIBLE)
		get_tree().change_scene_to_file("res://scenes/menu.tscn"))
	vb.add_child(tomenu)

func _build_end_panel(layer: CanvasLayer) -> void:
	end_panel = CenterContainer.new()
	end_panel.set_anchors_preset(Control.PRESET_FULL_RECT)
	end_panel.process_mode = Node.PROCESS_MODE_ALWAYS
	end_panel.visible = false
	layer.add_child(end_panel)
	var p := PanelContainer.new()
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(0.03, 0.06, 0.12, 0.95)
	sb.border_color = CYAN_GLOW
	sb.set_border_width_all(1)
	sb.set_corner_radius_all(8)
	sb.set_content_margin_all(24)
	p.add_theme_stylebox_override("panel", sb)
	p.custom_minimum_size = Vector2(520, 0)
	end_panel.add_child(p)
	var vb := VBoxContainer.new()
	vb.add_theme_constant_override("separation", 10)
	p.add_child(vb)
	end_title = _hud_label("МАТЧ ОКОНЧЕН", 28, Color.WHITE, HORIZONTAL_ALIGNMENT_CENTER)
	vb.add_child(end_title)
	end_text = _hud_label("", 16, Color.html("#b9d4ee"))
	end_text.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	vb.add_child(end_text)
	var rematch := _menu_button("РЕВАНШ")
	rematch.pressed.connect(func() -> void:
		get_tree().paused = false
		get_tree().reload_current_scene())
	vb.add_child(rematch)
	var tomenu := _menu_button("В МЕНЮ")
	tomenu.pressed.connect(func() -> void:
		get_tree().paused = false
		Input.set_mouse_mode(Input.MOUSE_MODE_VISIBLE)
		get_tree().change_scene_to_file("res://scenes/menu.tscn"))
	vb.add_child(tomenu)

func _menu_button(text: String) -> Button:
	var b := Button.new()
	b.text = text
	b.alignment = HORIZONTAL_ALIGNMENT_CENTER
	b.custom_minimum_size = Vector2(280, 44)
	b.add_theme_font_size_override("font_size", 17)
	b.add_theme_color_override("font_color", Color.html("#d9ecff"))
	var n := StyleBoxFlat.new()
	n.bg_color = Color(0.04, 0.08, 0.15, 0.9)
	n.border_color = Color(CYAN_GLOW, 0.6)
	n.set_border_width_all(1)
	n.set_corner_radius_all(6)
	var hv := n.duplicate() as StyleBoxFlat
	hv.bg_color = Color(0.08, 0.16, 0.28, 0.95)
	b.add_theme_stylebox_override("normal", n)
	b.add_theme_stylebox_override("hover", hv)
	b.add_theme_stylebox_override("pressed", hv)
	return b

func _resume() -> void:
	paused = false
	get_tree().paused = false
	pause_panel.visible = false
	Input.set_mouse_mode(Input.MOUSE_MODE_CAPTURED)

func _unhandled_input(event: InputEvent) -> void:
	if match_over:
		return
	if event is InputEventKey and event.pressed and not event.echo and event.physical_keycode == KEY_ESCAPE:
		if paused:
			_resume()
		else:
			paused = true
			get_tree().paused = true
			pause_panel.visible = true
			Input.set_mouse_mode(Input.MOUSE_MODE_VISIBLE)

# ---------------- события ----------------

func _on_player_hp_changed() -> void:
	if player == null:
		return
	if player.hp < last_hp:
		vignette.color.a = 0.28
	last_hp = player.hp

func _on_fighter_died(attacker: Node, victim: Fighter) -> void:
	deaths[victim.display_name] = int(deaths.get(victim.display_name, 0)) + 1
	var aname := "???"
	if attacker is Fighter:
		aname = (attacker as Fighter).display_name
		scores[aname] = int(scores.get(aname, 0)) + 1
	_add_killfeed("%s ✕ %s" % [aname, victim.display_name])
	if victim == boss:
		_on_boss_defeated(attacker)
		return
	if mode == "train" or mode == "boss":
		pass
	pending_respawns.append({"f": victim, "t": 2.0})
	if victim == player:
		death_lbl.visible = true
		death_lbl.text = "ВЫ УБИТЫ\nреспавн через 2…"
	if not match_over:
		_check_match_end(attacker as Fighter)

func _check_match_end(attacker: Fighter) -> void:
	if mode == "ffa" and attacker != null and int(scores.get(attacker.display_name, 0)) >= 15:
		_end_match("%s ПОБЕДИЛ!" % attacker.display_name)
	elif mode == "team":
		var t0 := 0
		var t1 := 0
		for node in get_tree().get_nodes_in_group("fighters"):
			var f := node as Fighter
			if f == null:
				continue
			if f.team == 0:
				t0 += int(scores.get(f.display_name, 0))
			elif f.team == 1:
				t1 += int(scores.get(f.display_name, 0))
		if t0 >= 20 or t1 >= 20:
			_end_match("ПОБЕДА КОМАНДЫ %s!" % ("СИНИХ" if t0 >= 20 else "РОЗОВЫХ"))

func _on_boss_phase(p: int) -> void:
	boss_phase = p
	var names := {1: "ФАЗА I", 2: "ФАЗА II", 3: "ФАЗА III"}
	boss_phase_lbl.text = names.get(p, "ФАЗА ?")
	if p == 2:
		_announce("ФАЗА II\nкольцо огня!", Color.html("#c9a7ff"))
	elif p == 3:
		_announce("ФАЗА III\nлуч Декаграмматона!", Color.html("#ff5d8f"))

func _on_boss_defeated(attacker: Node) -> void:
	if match_over:
		return
	var dealt := 9000.0 - (boss.hp if boss != null else 0.0)
	var d := int(deaths.get(Data.player_name, 0))
	var rank := "D"
	if d == 0:
		rank = "SSS"
	elif d <= 2:
		rank = "SS"
	elif d <= 4:
		rank = "S"
	elif d <= 7:
		rank = "A"
	elif d <= 12:
		rank = "B"
	elif d <= 20:
		rank = "C"
	_end_match("БОСС ПОВЕРЖЕН!", "Нанесено урона боссу: %d  ·  ваших смертей: %d  ·  ранг: %s" % [int(dealt), d, rank])

func _end_match(title: String, extra := "") -> void:
	if match_over:
		return
	match_over = true
	pending_respawns.clear()
	death_lbl.visible = false
	for node in get_tree().get_nodes_in_group("fighters"):
		(node as Node).set_physics_process(false)
	Input.set_mouse_mode(Input.MOUSE_MODE_VISIBLE)
	var lines: Array = []
	for name in scores.keys():
		lines.append([name, int(scores[name]), int(deaths.get(name, 0))])
	lines.sort_custom(func(a, b): return a[1] > b[1])
	var text := ""
	if extra != "":
		text += extra + "\n\n"
	for l in lines:
		text += "%s — фраги %d · смерти %d\n" % [l[0], l[1], l[2]]
	end_title.text = title
	end_text.text = text
	end_panel.visible = true

func _add_killfeed(text: String) -> void:
	var l := _hud_label(text, 15, Color.html("#d9ecff"))
	killfeed.add_child(l)
	while killfeed.get_child_count() > 5:
		killfeed.get_child(0).queue_free()
	get_tree().create_timer(4.0).timeout.connect(func() -> void:
		if is_instance_valid(l):
			l.queue_free())

func _announce(text: String, color: Color) -> void:
	announce_lbl.text = text
	announce_lbl.add_theme_color_override("font_color", color)
	announce_lbl.modulate.a = 1.0
	var tw := announce_lbl.create_tween()
	tw.tween_interval(1.8)
	tw.tween_property(announce_lbl, "modulate:a", 0.0, 0.9)

# ---------------- цикл ----------------

func _process(dt: float) -> void:
	for s in spinners:
		(s["node"] as Node3D).rotation.z += dt * float(s["speed"])
	if get_tree().paused or match_over:
		return
	# респавны
	var keep: Array = []
	for r in pending_respawns:
		r["t"] -= dt
		if r["t"] <= 0.0:
			var f := r["f"] as Fighter
			if is_instance_valid(f):
				var idx := randi() % spawn_points.size()
				var pos: Vector3 = spawn_points[idx]
				f.respawn(pos, _yaw_to_center(pos))
				if f == player:
					player.reset_for_respawn()
					death_lbl.visible = false
					last_hp = player.hp
					_announce("ВЫ В БОЮ", CYAN_GLOW)
		else:
			keep.append(r)
			if r["f"] == player:
				death_lbl.text = "ВЫ УБИТЫ\nреспавн через %d…" % int(ceil(r["t"]))
	pending_respawns = keep
	# таймер
	if time_left > 0.0:
		time_left -= dt
		var mm := int(time_left) / 60
		var ss := int(time_left) % 60
		timer_label.text = "%d:%02d" % [mm, ss]
		if time_left <= 0.0 and mode != "boss" and mode != "train":
			_end_match("ВРЕМЯ ВЫШЛО", _score_summary_text())
	elif time_left == 0.0:
		timer_label.text = "∞"
	# HUD игрока
	if player != null and is_instance_valid(player):
		var frac := player.hp / max(player.max_hp, 1.0)
		hp_bar.value = frac * 100.0
		if hp_fill != null:
			hp_fill.bg_color = Color(lerpf(1.0, 0.3, frac), lerpf(0.25, 0.95, frac), 0.3)
		var shield_txt := " + щит %d" % int(player.shield_hp) if player.shield_hp > 0.0 else ""
		hp_label.text = "HP %d / %d%s" % [int(player.hp), int(player.max_hp), shield_txt]
		ex_bar.value = player.ex_meter
		if jet_row.visible:
			jet_bar.value = player.jet
		if player.q_t <= 0.0:
			q_label.text = "Q · ГОТОВ"
			q_label.add_theme_color_override("font_color", CYAN_GLOW)
		else:
			q_label.text = "Q · %.1fс" % player.q_t
		ammo_label.text = "––" if player.reloading else "%d / ∞" % player.ammo
		hitmark.modulate.a = clamp(player.hitmark_t / 0.14, 0.0, 1.0) if player.hitmark_t > 0.0 else 0.0
	# босс-бар
	if boss != null and is_instance_valid(boss) and boss_box.visible:
		boss_bar.value = boss.hp / max(boss.max_hp, 1.0) * 100.0
	# виньетка урона
	if vignette.color.a > 0.0:
		vignette.color.a = move_toward(vignette.color.a, 0.0, dt * 0.9)

func _score_summary_text() -> String:
	if mode == "ffa":
		var best_name := ""
		var best := -1
		for n in scores.keys():
			if int(scores[n]) > best:
				best = int(scores[n])
				best_name = n
		return "Лидер: %s (%d фрагов)" % [best_name, best]
	return ""

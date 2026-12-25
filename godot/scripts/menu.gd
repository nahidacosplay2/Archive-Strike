extends Node3D

## Главное меню: кинематографичная 3D-витрина + HUD в духе MUI-3 (Left 4 Dead).
## Портал-кольцо за героем, техно-орбиты, парящие осколки, пыль в луче света,
## трёхточечный свет и медленный дрейф камеры. Модель лишь слегка покачивается.

var t: float = 0.0
var rig: Node3D
var cam: Camera3D
var preview_anchor: Node3D
var preview_wrap: Node3D = null
var accent_light: OmniLight3D
var spinners: Array = []
var pivots: Array = []
var shards: Array = []

var selected_id: String = "arisu_armed"

var ui_name: Label
var ui_style: Label
var ui_weapon: Label
var ui_desc: Label
var ui_q: Label
var ui_qd: Label
var ui_x: Label
var ui_xd: Label
var stat_bars: Dictionary = {}
var stat_vals: Dictionary = {}
var strip_group := ButtonGroup.new()
var how_panel: CenterContainer

const CYAN := Color.html("#5ee1ff")
const PINK := Color.html("#ff5d8f")

func _ready() -> void:
	Input.set_mouse_mode(Input.MOUSE_MODE_VISIBLE)
	_build_env()
	_build_backdrop()
	_build_lights()
	rig = Node3D.new()
	rig.position = Vector3(0, 1.58, 0)
	add_child(rig)
	cam = Camera3D.new()
	cam.current = true
	cam.fov = 58.0
	cam.position = Vector3(0, 0.08, 4.5)
	rig.add_child(cam)
	cam.look_at(Vector3(0, 1.35, 0))
	_build_ui()
	_select_char(Data.char_id if Data.char_by_id(Data.char_id)["id"] == Data.char_id else "arisu_armed", true)

func _process(dt: float) -> void:
	t += dt
	rig.position = Vector3(sin(t * 0.13) * 0.8, 1.58 + sin(t * 0.09) * 0.16, 0)
	cam.position.z = 4.5 - abs(sin(t * 0.06)) * 0.5
	cam.look_at(Vector3(0, 1.35, 0))
	if preview_anchor != null:
		preview_anchor.rotation.y = sin(t * 0.3) * 0.38
	for s in spinners:
		(s["node"] as Node3D).rotation.z += dt * float(s["speed"])
	for p in pivots:
		(p["node"] as Node3D).rotation.y += dt * float(p["speed"])
	for sh in shards:
		var n := sh["node"] as Node3D
		n.rotation.y += dt * float(sh["spin"])
		n.rotation.x += dt * float(sh["spin"]) * 0.6
		n.position.y = float(sh["y0"]) + sin(t * 0.9 + float(sh["ph"])) * float(sh["bob"])

# ---------------- 3D сцена ----------------

func _unshaded(c: Color) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.albedo_color = c
	if c.a < 0.99:
		m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	return m

func _build_env() -> void:
	var we := WorldEnvironment.new()
	var env := Environment.new()
	var sky_mat := ProceduralSkyMaterial.new()
	sky_mat.sky_top_color = Color(0.01, 0.03, 0.09)
	sky_mat.sky_horizon_color = Color(0.07, 0.32, 0.62)
	sky_mat.sky_curve = 0.14
	sky_mat.ground_bottom_color = Color(0.005, 0.015, 0.04)
	sky_mat.ground_horizon_color = Color(0.04, 0.17, 0.38)
	sky_mat.ground_curve = 0.1
	var sky := Sky.new()
	sky.sky_material = sky_mat
	env.background_mode = Environment.BG_SKY
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.3, 0.45, 0.7)
	env.ambient_light_energy = 0.5
	env.fog_enabled = true
	env.fog_light_color = Color(0.05, 0.13, 0.3)
	env.fog_density = 0.013
	env.fog_sky_affect = 0.35
	env.glow_enabled = true
	env.glow_intensity = 0.5
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.adjustment_enabled = true
	env.adjustment_saturation = 1.07
	we.environment = env
	add_child(we)

func _torus(inner: float, outer: float, mat: Material) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var tor := TorusMesh.new()
	tor.inner_radius = inner
	tor.outer_radius = outer
	tor.rings = 72
	tor.ring_segments = 10
	mi.mesh = tor
	mi.material_override = mat
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return mi

func _build_backdrop() -> void:
	# пол
	var ground := MeshInstance3D.new()
	var gc := CylinderMesh.new()
	gc.top_radius = 45.0
	gc.bottom_radius = 45.0
	gc.height = 0.1
	gc.radial_segments = 48
	ground.mesh = gc
	var gm := StandardMaterial3D.new()
	gm.albedo_color = Color.html("#0d2140")
	gm.roughness = 0.42
	gm.metallic = 0.55
	ground.material_override = gm
	ground.position.y = -0.05
	add_child(ground)
	for r in [4.0, 7.0, 11.0]:
		var ring := _torus(r - 0.05, r + 0.05, _unshaded(Color(0.37, 0.88, 1.0, 0.5)))
		ring.rotation.x = PI * 0.5
		ring.position.y = 0.02
		add_child(ring)
	# дальние колонны для глубины
	var col_mat := StandardMaterial3D.new()
	col_mat.albedo_color = Color.html("#0a1a33")
	col_mat.roughness = 0.6
	col_mat.metallic = 0.4
	for spec in [[-6.5, -5.0], [6.5, -5.0], [-9.5, -9.0], [9.5, -9.0]]:
		var col := MeshInstance3D.new()
		var bm := BoxMesh.new()
		bm.size = Vector3(0.6, 10.0, 0.6)
		col.mesh = bm
		col.material_override = col_mat
		col.position = Vector3(spec[0], 5.0, spec[1])
		add_child(col)
	# подиум
	var podium := MeshInstance3D.new()
	var pc := CylinderMesh.new()
	pc.top_radius = 2.3
	pc.bottom_radius = 2.75
	pc.height = 0.5
	pc.radial_segments = 48
	podium.mesh = pc
	var pm := StandardMaterial3D.new()
	pm.albedo_color = Color.html("#0d2145")
	pm.roughness = 0.32
	pm.metallic = 0.65
	pm.emission_enabled = true
	pm.emission = Color.html("#0a2a55")
	pm.emission_energy_multiplier = 0.7
	podium.material_override = pm
	podium.position.y = 0.25
	add_child(podium)
	var lip := _torus(2.3, 2.42, _unshaded(CYAN))
	lip.rotation.x = PI * 0.5
	lip.position.y = 0.5
	add_child(lip)
	var lip2 := _torus(2.72, 2.82, _unshaded(Color.html("#2b9fe8")))
	lip2.rotation.x = PI * 0.5
	lip2.position.y = 0.07
	add_child(lip2)
	preview_anchor = Node3D.new()
	preview_anchor.position = Vector3(0, 0.5, 0)
	add_child(preview_anchor)
	# луч света
	var beam := MeshInstance3D.new()
	var bc := CylinderMesh.new()
	bc.top_radius = 1.7
	bc.bottom_radius = 3.1
	bc.height = 10.0
	bc.radial_segments = 32
	beam.mesh = bc
	var bm2 := StandardMaterial3D.new()
	bm2.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	bm2.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	bm2.albedo_color = Color(0.5, 0.86, 1.0, 0.045)
	bm2.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	bm2.cull_mode = BaseMaterial3D.CULL_DISABLED
	bm2.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	beam.material_override = bm2
	beam.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	beam.position.y = 5.4
	add_child(beam)
	# портал за героем
	var portal := Node3D.new()
	portal.position = Vector3(0, 2.15, -2.8)
	add_child(portal)
	var disc := MeshInstance3D.new()
	var qm := QuadMesh.new()
	qm.size = Vector2(5.2, 5.2)
	disc.mesh = qm
	var dm := StandardMaterial3D.new()
	dm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	dm.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	dm.albedo_color = Color(0.25, 0.62, 0.95, 0.16)
	dm.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	dm.cull_mode = BaseMaterial3D.CULL_DISABLED
	dm.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	disc.material_override = dm
	disc.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	disc.position.z = -0.06
	portal.add_child(disc)
	var ring1 := _torus(2.62, 2.72, _unshaded(CYAN))
	portal.add_child(ring1)
	var ring2 := _torus(2.26, 2.33, _unshaded(PINK))
	portal.add_child(ring2)
	spinners.append({"node": ring1, "speed": 0.22})
	spinners.append({"node": ring2, "speed": -0.34})
	# наклонные техно-кольца (пивоты)
	var piv1 := Node3D.new()
	piv1.position = Vector3(0, 2.3, 0)
	add_child(piv1)
	var tr1 := _torus(1.98, 2.05, _unshaded(Color.html("#9fe8ff")))
	tr1.rotation.x = 1.25
	piv1.add_child(tr1)
	pivots.append({"node": piv1, "speed": 0.5})
	var piv2 := Node3D.new()
	piv2.position = Vector3(0, 2.55, 0)
	add_child(piv2)
	var tr2 := _torus(2.38, 2.44, _unshaded(Color.html("#ff8fb3")))
	tr2.rotation.x = 1.42
	tr2.rotation.y = 0.6
	piv2.add_child(tr2)
	pivots.append({"node": piv2, "speed": -0.38})
	# парящие осколки
	var shard_mat := StandardMaterial3D.new()
	shard_mat.albedo_color = Color.html("#182c48")
	shard_mat.roughness = 0.35
	shard_mat.metallic = 0.7
	shard_mat.emission_enabled = true
	shard_mat.emission = Color.html("#1b6fd0")
	shard_mat.emission_energy_multiplier = 0.5
	for i in 14:
		var a := TAU * float(i) / 14.0 + randf_range(-0.12, 0.12)
		var rr := randf_range(2.8, 4.8)
		var y := randf_range(0.7, 3.8)
		var sh := MeshInstance3D.new()
		var cm := CylinderMesh.new()
		cm.top_radius = 0.02
		cm.bottom_radius = 0.16
		cm.height = 0.5
		cm.radial_segments = 4
		sh.mesh = cm
		sh.material_override = shard_mat
		sh.position = Vector3(cos(a) * rr, y, sin(a) * rr - 0.7)
		sh.scale = Vector3.ONE * randf_range(0.6, 2.0)
		sh.rotation = Vector3(randf_range(0, 3), randf_range(0, 3), 0)
		add_child(sh)
		shards.append({"node": sh, "y0": y, "ph": randf_range(0, TAU), "bob": randf_range(0.1, 0.28), "spin": randf_range(0.4, 1.3) * (1.0 if i % 2 == 0 else -1.0)})
	# пыль в луче
	var pts := GPUParticles3D.new()
	pts.amount = 260
	pts.lifetime = 8.0
	pts.preprocess = 8.0
	pts.randomness = 0.6
	pts.position = Vector3(0, 3.2, -0.4)
	var pm2 := ParticleProcessMaterial.new()
	pm2.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_SPHERE
	pm2.emission_sphere_radius = 4.2
	pm2.direction = Vector3(0, 1, 0)
	pm2.spread = 18.0
	pm2.gravity = Vector3.ZERO
	pm2.initial_velocity_min = 0.12
	pm2.initial_velocity_max = 0.4
	pm2.scale_min = 0.6
	pm2.scale_max = 1.4
	pts.process_material = pm2
	var quad := QuadMesh.new()
	quad.size = Vector2(0.055, 0.055)
	var qmat := StandardMaterial3D.new()
	qmat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	qmat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	qmat.albedo_color = Color(0.68, 0.9, 1.0, 0.8)
	qmat.billboard_mode = BaseMaterial3D.BILLBOARD_PARTICLES
	qmat.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	quad.material = qmat
	pts.draw_pass_1 = quad
	add_child(pts)

func _build_lights() -> void:
	var spot := SpotLight3D.new()
	spot.position = Vector3(1.2, 8.5, 3.8)
	spot.light_color = Color.html("#ffe6c0")
	spot.light_energy = 2.6
	spot.spot_range = 32.0
	spot.spot_angle = 34.0
	spot.spot_attenuation = 1.1
	spot.shadow_enabled = true
	add_child(spot)
	spot.look_at(Vector3(0, 1.1, 0))
	var rim_l := OmniLight3D.new()
	rim_l.position = Vector3(-5, 3, -5)
	rim_l.light_color = Color.html("#35d6ff")
	rim_l.light_energy = 2.2
	rim_l.omni_range = 18.0
	add_child(rim_l)
	var rim_r := OmniLight3D.new()
	rim_r.position = Vector3(5.5, 1.5, -4)
	rim_r.light_color = PINK
	rim_r.light_energy = 1.5
	rim_r.omni_range = 16.0
	add_child(rim_r)
	var fill := OmniLight3D.new()
	fill.position = Vector3(0, 1.6, 3.6)
	fill.light_color = Color.html("#2b7fff")
	fill.light_energy = 0.8
	fill.omni_range = 10.0
	add_child(fill)
	accent_light = OmniLight3D.new()
	accent_light.position = Vector3(0, 1.7, 2.3)
	accent_light.light_energy = 0.9
	accent_light.omni_range = 7.0
	add_child(accent_light)

# ---------------- UI ----------------

func _lbl(text: String, size: int, color: Color, align := HORIZONTAL_ALIGNMENT_LEFT) -> Label:
	var l := Label.new()
	l.text = text
	l.horizontal_alignment = align
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", color)
	return l

func _glass(bg: Color, border: Color) -> StyleBoxFlat:
	var s := StyleBoxFlat.new()
	s.bg_color = bg
	s.border_color = border
	s.set_border_width_all(1)
	s.set_corner_radius_all(6)
	s.set_content_margin_all(14)
	return s

func _mk_button(text: String, accent: Color, font_size := 17) -> Button:
	var b := Button.new()
	b.text = text
	b.alignment = HORIZONTAL_ALIGNMENT_LEFT
	b.add_theme_font_size_override("font_size", font_size)
	b.add_theme_color_override("font_color", Color.html("#d9ecff"))
	b.add_theme_color_override("font_hover_color", Color.WHITE)
	b.add_theme_color_override("font_pressed_color", Color.WHITE)
	b.add_theme_stylebox_override("normal", _glass(Color(0.04, 0.08, 0.15, 0.72), Color(accent, 0.55)))
	b.add_theme_stylebox_override("hover", _glass(Color(0.08, 0.16, 0.28, 0.85), accent))
	b.add_theme_stylebox_override("pressed", _glass(Color(0.1, 0.22, 0.38, 0.9), accent))
	b.add_theme_stylebox_override("focus", _glass(Color(0, 0, 0, 0), Color(0, 0, 0, 0)))
	return b

func _build_ui() -> void:
	var layer := CanvasLayer.new()
	add_child(layer)
	# логотип
	var logo := _lbl("// ARCHIVE STRIKE", 30, Color.html("#cfeaff"))
	logo.position = Vector2(24, 16)
	layer.add_child(logo)
	var logo2 := _lbl("GODOT EDITION · SCHALE.OS", 11, Color.html("#5ee1ff"))
	logo2.position = Vector2(26, 52)
	layer.add_child(logo2)
	# чип игрока (справа сверху)
	var chip := PanelContainer.new()
	chip.add_theme_stylebox_override("panel", _glass(Color(0.04, 0.08, 0.15, 0.78), Color(0.37, 0.88, 1.0, 0.6)))
	chip.anchor_left = 1.0
	chip.anchor_right = 1.0
	chip.offset_left = -320
	chip.offset_right = -24
	chip.offset_top = 16
	chip.offset_bottom = 66
	layer.add_child(chip)
	var chip_row := HBoxContainer.new()
	chip_row.add_theme_constant_override("separation", 10)
	chip_row.alignment = BoxContainer.ALIGNMENT_CENTER
	chip.add_child(chip_row)
	chip_row.add_child(_lbl("● ЛОКАЛЬНО", 13, Color.html("#ffd76e")))
	var names := VBoxContainer.new()
	names.add_theme_constant_override("separation", 0)
	names.add_child(_lbl(Data.player_name, 16, Color.WHITE))
	names.add_child(_lbl("LEVEL 83 · SCHALE", 10, Color.html("#8fc3e8")))
	chip_row.add_child(names)
	# левая колонка кнопок
	var col := VBoxContainer.new()
	col.add_theme_constant_override("separation", 12)
	col.anchor_top = 0.5
	col.anchor_bottom = 0.5
	col.offset_left = 24
	col.offset_right = 336
	col.offset_top = -150
	col.offset_bottom = 170
	layer.add_child(col)
	var defs := [
		["01   БЫСТРАЯ ИГРА", CYAN, "ffa"],
		["02   СОЗДАТЬ МАТЧ · 3 на 3", CYAN, "team"],
		["03   ТРЕНИРОВКА", CYAN, "train"],
		["04   БИТВА С БОССОМ", PINK, "boss"],
	]
	for d in defs:
		var b := _mk_button(d[0], d[1], 18)
		b.custom_minimum_size = Vector2(312, 54)
		var mode := String(d[2])
		b.pressed.connect(func() -> void: _start(mode))
		col.add_child(b)
	var how_b := _mk_button("05   КАК ИГРАТЬ", CYAN, 18)
	how_b.custom_minimum_size = Vector2(312, 54)
	how_b.pressed.connect(func() -> void: how_panel.visible = true)
	col.add_child(how_b)
	# панель информации бойца (справа)
	var panel := PanelContainer.new()
	panel.add_theme_stylebox_override("panel", _glass(Color(0.03, 0.06, 0.12, 0.82), Color(0.37, 0.88, 1.0, 0.65)))
	panel.anchor_left = 1.0
	panel.anchor_right = 1.0
	panel.offset_left = -372
	panel.offset_right = -24
	panel.offset_top = 92
	panel.offset_bottom = 512
	layer.add_child(panel)
	var vb := VBoxContainer.new()
	vb.add_theme_constant_override("separation", 7)
	panel.add_child(vb)
	ui_style = _lbl("ARMED VER.", 12, CYAN)
	vb.add_child(ui_style)
	ui_name = _lbl("Tendou Arisu", 32, Color.WHITE)
	vb.add_child(ui_name)
	ui_weapon = _lbl("◆ Двойная лазерная пушка «Hero»", 14, Color.html("#ffd76e"))
	vb.add_child(ui_weapon)
	ui_desc = _lbl("", 14, Color.html("#b9d4ee"))
	ui_desc.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	ui_desc.custom_minimum_size = Vector2(300, 0)
	vb.add_child(ui_desc)
	ui_q = _lbl("Q · Ракетные двигатели", 14, CYAN)
	vb.add_child(ui_q)
	ui_qd = _lbl("", 13, Color.html("#9db9d6"))
	ui_qd.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	vb.add_child(ui_qd)
	ui_x = _lbl("X · EX: Hero Of Light", 14, Color.html("#8effd2"))
	vb.add_child(ui_x)
	ui_xd = _lbl("", 13, Color.html("#9db9d6"))
	ui_xd.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	vb.add_child(ui_xd)
	var flight_lbl := _lbl("✈ ПОЛЁТ: удерживай ПРОБЕЛ в воздухе", 12, Color.html("#ffd76e"))
	flight_lbl.name = "flight_lbl"
	vb.add_child(flight_lbl)
	var spacer := Control.new()
	spacer.custom_minimum_size = Vector2(0, 8)
	vb.add_child(spacer)
	_build_stat_row(vb, "hp", "HP", Color.html("#8eff6e"))
	_build_stat_row(vb, "speed", "Скорость", CYAN)
	_build_stat_row(vb, "jump", "Прыжок", PINK)
	_build_stat_row(vb, "fire", "Огонь", Color.html("#ffd76e"))
	# нижняя полоса: выбор бойца
	var strip_panel := PanelContainer.new()
	strip_panel.add_theme_stylebox_override("panel", _glass(Color(0.03, 0.06, 0.12, 0.85), Color(0.37, 0.88, 1.0, 0.4)))
	strip_panel.anchor_top = 1.0
	strip_panel.anchor_bottom = 1.0
	strip_panel.anchor_right = 1.0
	strip_panel.offset_left = 16
	strip_panel.offset_right = -16
	strip_panel.offset_top = -104
	strip_panel.offset_bottom = -12
	layer.add_child(strip_panel)
	var strip_vb := VBoxContainer.new()
	strip_vb.add_theme_constant_override("separation", 4)
	strip_panel.add_child(strip_vb)
	strip_vb.add_child(_lbl("// ВЫБЕРИ БОЙЦА · у каждого свой стиль", 11, Color.html("#8fc3e8")))
	var strip := HBoxContainer.new()
	strip.add_theme_constant_override("separation", 8)
	strip_vb.add_child(strip)
	for c in Data.CHARS:
		var b := _mk_button("%s\n%s" % [c["short"], c["style"]], c["accent"], 13)
		b.alignment = HORIZONTAL_ALIGNMENT_CENTER
		b.toggle_mode = true
		b.button_group = strip_group
		b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		b.custom_minimum_size = Vector2(0, 52)
		var cid := String(c["id"])
		if cid == selected_id:
			b.button_pressed = true
		b.pressed.connect(func() -> void: _select_char(cid, false))
		strip.add_child(b)
	_build_how_panel(layer)

func _build_stat_row(parent: VBoxContainer, key: String, label_text: String, color: Color) -> void:
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 8)
	row.add_child(_lbl(label_text, 12, Color.html("#9db9d6")))
	var bar := ProgressBar.new()
	bar.min_value = 0
	bar.max_value = 100
	bar.value = 50
	bar.show_percentage = false
	bar.custom_minimum_size = Vector2(150, 14)
	bar.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var bg := StyleBoxFlat.new()
	bg.bg_color = Color(0.1, 0.16, 0.24, 0.9)
	bg.set_corner_radius_all(3)
	var fill := StyleBoxFlat.new()
	fill.bg_color = color
	fill.set_corner_radius_all(3)
	bar.add_theme_stylebox_override("background", bg)
	bar.add_theme_stylebox_override("fill", fill)
	row.add_child(bar)
	var val := _lbl("—", 12, Color.html("#d9ecff"))
	val.custom_minimum_size = Vector2(34, 0)
	row.add_child(val)
	parent.add_child(row)
	stat_bars[key] = bar
	stat_vals[key] = val

func _build_how_panel(layer: CanvasLayer) -> void:
	how_panel = CenterContainer.new()
	how_panel.set_anchors_preset(Control.PRESET_FULL_RECT)
	how_panel.visible = false
	layer.add_child(how_panel)
	var p := PanelContainer.new()
	p.add_theme_stylebox_override("panel", _glass(Color(0.03, 0.06, 0.12, 0.95), CYAN))
	p.custom_minimum_size = Vector2(580, 0)
	how_panel.add_child(p)
	var vb := VBoxContainer.new()
	vb.add_theme_constant_override("separation", 8)
	p.add_child(vb)
	vb.add_child(_lbl("КАК ИГРАТЬ", 24, Color.WHITE))
	var lines := [
		"WASD + мышь — движение и обзор (клик по экрану в матче захватывает мышь)",
		"ЛКМ — огонь · Пробел — прыжок (держи в ритме — распрыжка!)",
		"Shift — спринт · R — перезарядка · C — присесть (Q/X — способности бойца)",
		"E — граната (взрыв отбрасывает — трюк для передвижения!)",
		"X — EX-ультимейт, когда шкала заполнена",
		"Esc — пауза. Стрейфись в воздухе для разгона, стреляй под ноги для rocket jump.",
		"Arisu (Armed): в воздухе держи Пробел — полёт на реактивной энергии.",
	]
	for t in lines:
		var l := _lbl(t, 15, Color.html("#b9d4ee"))
		l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		l.custom_minimum_size = Vector2(520, 0)
		vb.add_child(l)
	var close_b := _mk_button("ЗАКРЫТЬ", CYAN, 16)
	close_b.alignment = HORIZONTAL_ALIGNMENT_CENTER
	close_b.pressed.connect(func() -> void: how_panel.visible = false)
	vb.add_child(close_b)

func _select_char(id: String, silent: bool) -> void:
	selected_id = id
	for bid in strip_buttons.keys():
		(strip_buttons[bid] as Button).button_pressed = (bid == id)
	var c: Dictionary = Data.char_by_id(id)
	# превью
	if preview_wrap != null:
		preview_anchor.remove_child(preview_wrap)
		preview_wrap.queue_free()
		preview_wrap = null
	var sc := ML.load_scene("res://models/" + String(c["model"]))
	if sc != null:
		preview_wrap = ML.wrap_model(sc, 1.72)
		preview_wrap.rotation.y = PI
		preview_anchor.add_child(preview_wrap)
		ML.play_idle(preview_wrap)
	accent_light.light_color = c["accent"]
	# панель
	ui_style.text = String(c["style"]).to_upper() + "."
	ui_style.add_theme_color_override("font_color", c["accent"])
	ui_name.text = String(c["name"])
	ui_weapon.text = "◆ " + String(c["weapon"]["name"])
	ui_desc.text = String(c["desc"])
	ui_q.text = "Q · " + String(c["q"]["name"])
	ui_qd.text = String(c["q"]["desc"])
	ui_x.text = "X · EX: " + String(c["x"]["name"])
	ui_xd.text = String(c["x"]["desc"])
	var fl := get_node_or_null("CanvasLayer/VBoxContainer/flight_lbl") as Label
	# flight_lbl лежит внутри панели, ищем глубже:
	if fl == null:
		fl = _find_flight_label()
	if fl != null:
		fl.visible = bool(c.get("flight", false))
	# статы
	var w: Dictionary = c["weapon"]
	_set_stat("hp", clamp(float(c["hp"]) / 330.0 * 100.0, 4, 100), str(int(c["hp"])))
	_set_stat("speed", clamp((float(c["speed"]) - 5.4) / (7.2 - 5.4) * 100.0, 4, 100), "%.1f" % float(c["speed"]))
	_set_stat("jump", clamp((float(c["jump"]) - 6.6) / (7.7 - 6.6) * 100.0, 4, 100), "%.1f" % float(c["jump"]))
	var dps := float(w["dmg"]) / max(float(w["rof"]), 0.01) * float(w.get("pellets", 1))
	_set_stat("fire", clamp(dps / 500.0 * 100.0, 4, 100), str(int(dps)))
	if not silent:
		pass

func _find_flight_label() -> Label:
	var stack: Array = [self]
	while not stack.is_empty():
		var n: Node = stack.pop_back()
		if n.name == "flight_lbl" and n is Label:
			return n
		for ch in n.get_children():
			stack.append(ch)
	return null

func _set_stat(key: String, v: float, text: String) -> void:
	if stat_bars.has(key):
		(stat_bars[key] as ProgressBar).value = v
	if stat_vals.has(key):
		(stat_vals[key] as Label).text = text

func _start(mode: String) -> void:
	Data.match_mode = mode
	Data.char_id = selected_id
	match mode:
		"ffa":
			Data.difficulty = 0.9
		"team":
			Data.difficulty = 1.0
		"train":
			Data.difficulty = 0.55
		"boss":
			Data.difficulty = 1.0
	get_tree().change_scene_to_file("res://scenes/game.tscn")

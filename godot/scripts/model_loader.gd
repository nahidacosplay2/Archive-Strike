class_name ML
extends RefCounted

## Загрузка GLB-моделей персонажей: сначала импортированная сцена (editor/export),
## иначе рантайм-парсинг GLTFDocument по абсолютному пути.

static func load_scene(path: String) -> Node3D:
	var res: Resource = load(path)
	if res is PackedScene:
		var inst = (res as PackedScene).instantiate()
		if inst is Node3D:
			return inst
	var abs_path := ProjectSettings.globalize_path(path)
	var doc := GLTFDocument.new()
	var state := GLTFState.new()
	if doc.append_from_file(abs_path, state) == OK:
		var n = doc.generate_scene(state)
		if n is Node3D:
			return n
	return null

static func _acc(n: Node3D, xf: Transform3D, box: Dictionary) -> void:
	var my: Transform3D = xf * n.transform
	if n is MeshInstance3D:
		var mi := n as MeshInstance3D
		if mi.mesh != null:
			var a: AABB = mi.mesh.get_aabb().transform(my)
			if box["have"]:
				box["aabb"] = (box["aabb"] as AABB).merge(a)
			else:
				box["aabb"] = a
				box["have"] = true
	for c in n.get_children():
		if c is Node3D:
			_acc(c, my, box)

## Оборачивает модель:child Node3D с нормализованным ростом target_h, стопы на y=0.
static func wrap_model(scene: Node3D, target_h: float) -> Node3D:
	var wrap := Node3D.new()
	wrap.add_child(scene)
	var box := {"have": false, "aabb": AABB()}
	_acc(scene, Transform3D.IDENTITY, box)
	if box["have"]:
		var a: AABB = box["aabb"]
		if a.size.y > 0.01:
			var s := target_h / a.size.y
			scene.scale = Vector3.ONE * s
			var cx := a.position.x + a.size.x * 0.5
			var cz := a.position.z + a.size.z * 0.5
			scene.position = Vector3(-cx * s, -a.position.y * s, -cz * s)
	strip_scale_tracks(scene)
	return wrap

static func find_anim_player(root: Node) -> AnimationPlayer:
	if root is AnimationPlayer:
		return root
	for c in root.get_children():
		var r := find_anim_player(c)
		if r != null:
			return r
	return null

## У GLB из Blue Archive часть анимаций ломается от scale-треков (в веб-версии
## это тоже чинили). Вырезаем все :scale треки у всех анимаций.
static func strip_scale_tracks(root: Node) -> void:
	var ap := find_anim_player(root)
	if ap == null:
		return
	for lib_name in ap.get_animation_library_list():
		var lib := ap.get_animation_library(lib_name)
		if lib == null:
			continue
		for anim_name in lib.get_animation_list():
			var anim := lib.get_animation(anim_name)
			if anim == null:
				continue
			for i in range(anim.get_track_count() - 1, -1, -1):
				if String(anim.track_get_path(i)).ends_with(":scale"):
					anim.remove_track(i)

static func play_idle(root: Node) -> void:
	var ap := find_anim_player(root)
	if ap == null:
		return
	var pick := ""
	var first := ""
	for lib_name in ap.get_animation_library_list():
		var lib := ap.get_animation_library(lib_name)
		if lib == null:
			continue
		for n in lib.get_animation_list():
			if first == "":
				first = n
			var low := n.to_lower()
			if low.contains("idle") and not low.contains("attack") and not low.contains("damage") and not low.contains("die") and not low.contains("dead"):
				pick = n
				break
		if pick != "":
			break
	if pick == "":
		pick = first
	if pick != "":
		ap.play(pick)

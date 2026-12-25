class_name Data
extends RefCounted

## Глобальное состояние: меню выставляет матч-настройки, game.gd их читает.

static var match_mode: String = "ffa"      # ffa | team | train | boss
static var char_id: String = "arisu_armed"
static var player_name: String = "Сэнсэй"
static var difficulty: float = 0.9         # множитель точности/урона ботов

const BASE_SPEED := 6.2

static var CHARS: Array = [
	{
		"id": "arisu_armed", "name": "Tendou Arisu", "short": "Arisu", "style": "Armed ver.",
		"model": "Arisu (Battle).glb", "accent": Color.html("#57c8ff"),
		"hp": 230.0, "speed": 6.3, "jump": 7.0, "flight": true,
		"weapon": {"kind": "beam", "name": "Двойная лазерная пушка «Hero»", "dmg": 36.0, "rof": 0.5, "mag": 6, "reload": 1.5, "range": 120.0, "spread": 0.004, "pellets": 1},
		"q": {"kind": "dash", "name": "Ракетные двигатели", "cd": 3.5, "desc": "Рывок вперёд (Q). Пробел в воздухе — ПОЛЁТ."},
		"x": {"kind": "mega_beam", "name": "Hero Of Light", "dmg": 240.0, "desc": "EX: мега-луч с плечевых пушек по всей линии прицела."},
		"desc": "Легенда Миллениума. Летает и стреляет исполинским лазером. Дисбаланс? Да. Зато весело.",
	},
	{
		"id": "shiroko", "name": "Sunaookami Shiroko", "short": "Shiroko", "style": "Original",
		"model": "Shiroko.glb", "accent": Color.html("#9fd8ff"),
		"hp": 170.0, "speed": 7.2, "jump": 7.4, "flight": false,
		"weapon": {"kind": "hitscan", "name": "SIG Sauer P226 + SMG", "dmg": 11.0, "rof": 0.1, "mag": 42, "reload": 1.3, "range": 55.0, "spread": 0.035, "pellets": 1},
		"q": {"kind": "dash", "name": "Двойной рывок", "cd": 4.0, "desc": "Двойной рывок подряд (Q x2)."},
		"x": {"kind": "volley", "name": "Drone Attack!", "dmg": 24.0, "desc": "EX: залп самонаводящихся ракет по ближайшим врагам."},
		"desc": "Шквал, скорость, распрыжка — её стихия.",
	},
	{
		"id": "hina", "name": "Sorasaki Hina", "short": "Hina", "style": "Original",
		"model": "Hina.glb", "accent": Color.html("#c9a7ff"),
		"hp": 180.0, "speed": 6.1, "jump": 7.0, "flight": false,
		"weapon": {"kind": "hitscan", "name": "Снайперская винтовка Gehenna", "dmg": 98.0, "rof": 1.39, "mag": 5, "reload": 1.8, "range": 160.0, "spread": 0.002, "pellets": 1},
		"q": {"kind": "ping", "name": "Метка страха", "cd": 9.0, "desc": "Q: все враги светятся сквозь стены 6 сек."},
		"x": {"kind": "mega_beam", "name": "Judgement Day", "dmg": 280.0, "desc": "EX: рейлган-удар из неба в точку прицела."},
		"desc": "Один выстрел — один фраг. Почти.",
	},
	{
		"id": "hoshino", "name": "Takanashi Hoshino", "short": "Hoshino", "style": "Battle",
		"model": "Hoshino (Battle).glb", "accent": Color.html("#ffb65c"),
		"hp": 330.0, "speed": 5.6, "jump": 6.7, "flight": false,
		"weapon": {"kind": "hitscan", "name": "Дробовик «O-NI»", "dmg": 12.0, "rof": 0.95, "mag": 6, "reload": 1.6, "range": 30.0, "spread": 0.08, "pellets": 8},
		"q": {"kind": "shield", "name": "Щит доверия", "cd": 10.0, "desc": "Q: щит +140 HP на 5 сек."},
		"x": {"kind": "nova", "name": "Shield of Atonement", "dmg": 70.0, "desc": "EX: ударная волна — урон и отброс всех вокруг."},
		"desc": "Танк. В упор не подходи.",
	},
	{
		"id": "yuuka", "name": "Hayase Yuuka", "short": "Yuuka", "style": "Original",
		"model": "Yuuka.glb", "accent": Color.html("#7ee0ff"),
		"hp": 200.0, "speed": 6.5, "jump": 7.0, "flight": false,
		"weapon": {"kind": "hitscan", "name": "Kar98 + вычислитель", "dmg": 26.0, "rof": 0.31, "mag": 16, "reload": 1.3, "range": 80.0, "spread": 0.014, "pellets": 1},
		"q": {"kind": "turret", "name": "Турель «Кей-Кей»", "cd": 11.0, "desc": "Q: стационарная турель на 18 сек."},
		"x": {"kind": "emp", "name": "System Hack!", "dmg": 0.0, "desc": "EX: ЭМИ — враги теряют щиты и замедляются."},
		"desc": "Точные выстрелы, всё по расчёту.",
	},
	{
		"id": "mika", "name": "Misono Mika", "short": "Mika", "style": "Original",
		"model": "Mika.glb", "accent": Color.html("#ffd76e"),
		"hp": 190.0, "speed": 6.7, "jump": 7.6, "flight": false,
		"weapon": {"kind": "proj", "name": "Копья света", "dmg": 30.0, "rof": 0.29, "mag": 14, "reload": 1.4, "range": 90.0, "spread": 0.01, "pellets": 1},
		"q": {"kind": "jump", "name": "Прыжок ангела", "cd": 5.0, "desc": "Q: суперпрыжок с бафом скорости."},
		"x": {"kind": "rain", "name": "Holy Light Rain", "dmg": 26.0, "desc": "EX: дождь копий света по площади у прицела."},
		"desc": "Светящиеся болты со взрывом.",
	},
	{
		"id": "serika", "name": "Kuromi Serika", "short": "Serika", "style": "Original",
		"model": "Serika.glb", "accent": Color.html("#a8ffb0"),
		"hp": 160.0, "speed": 7.1, "jump": 7.7, "flight": false,
		"weapon": {"kind": "hitscan", "name": "Два пистолета Black Cat", "dmg": 13.0, "rof": 0.118, "mag": 28, "reload": 1.1, "range": 48.0, "spread": 0.04, "pellets": 1},
		"q": {"kind": "dash", "name": "Кошачий прыжок", "cd": 4.5, "desc": "Q: рывок под углом вверх."},
		"x": {"kind": "overdrive", "name": "Wild Rush", "dmg": 0.0, "desc": "EX: 8 сек двойного урона и скорости огня."},
		"desc": "Быстро, дерзко, с двойным прыжком.",
	},
	{
		"id": "karin", "name": "Kakudate Karin", "short": "Karin", "style": "Original",
		"model": "Karin.glb", "accent": Color.html("#b8c4ff"),
		"hp": 175.0, "speed": 6.2, "jump": 7.0, "flight": false,
		"weapon": {"kind": "hitscan", "name": "Снайперская винтовка", "dmg": 82.0, "rof": 1.05, "mag": 6, "reload": 1.6, "range": 150.0, "spread": 0.003, "pellets": 1},
		"q": {"kind": "blink", "name": "Фаза", "cd": 6.0, "desc": "Q: мгновенный блинк вперёд на 11 метров."},
		"x": {"kind": "mega_beam", "name": "Final Bullet", "dmg": 260.0, "desc": "EX: последний патрон — рейлган из неба."},
		"desc": "Терпение, прицеливание, выстрел.",
	},
]

static func char_by_id(id: String) -> Dictionary:
	for c in CHARS:
		if c["id"] == id:
			return c
	return CHARS[0]

static func random_char_except(id: String) -> Dictionary:
	var pool: Array = []
	for c in CHARS:
		if c["id"] != id:
			pool.append(c)
	return pool[randi() % pool.size()]

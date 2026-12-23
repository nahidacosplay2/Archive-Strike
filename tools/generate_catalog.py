#!/usr/bin/env python3
"""
Archive-Strike master catalog generator.
Reads every .glb in BlueArchiveModels-main and emits:
  - shared/catalog.json                       (single source of truth for web + Unity + server)
  - UnityProject/Assets/Scripts/Data/GeneratedCatalog.cs
  - web/public/catalog.json
"""
import os, glob, re, json, hashlib, urllib.parse, math, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from boss_data import DIFFICULTIES, BOSS_FIGHTS

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
MODELS_DIR = os.path.join(ROOT, 'BlueArchiveModels-main')

# ----------------------------------------------------------------------------
# Style profiles — each costume in Blue Archive radically changes gameplay
# ----------------------------------------------------------------------------
STYLE_PROFILES = {
    'Default': dict(
        label='Оригинал', weapon='Assault Rifle', fire='hitscan', damage=20, rate=0.12,
        mag=28, reload=1.35, spread=0.014, pellets=1, projectileSpeed=0,
        ability='Tactical Burst', abilityDesc='Быстрая очередь с усиленным уроном и лёгким отдачей-прыжком.',
        secondary='Frag Grenade', ex='EX: Overdrive', exDesc='Серия выстрелов + импульс отталкивания вокруг.',
        hp=100, speed=7.6, jump=7.3, color='#4ea8ff', perks=['Быстрая перезарядка'],
    ),
    'Battle': dict(
        label='Armored / Battle', weapon='Heavy Rail Cannon', fire='beam', damage=38, rate=0.42,
        mag=8, reload=1.8, spread=0.004, pellets=1, projectileSpeed=0,
        ability='Flight Thrusters', abilityDesc='Полёт и зависание reinforcement-костюма; двойной прыжок.',
        secondary='Shockwave Missile', ex='EX: ХИПЕР-ЛУЧ', exDesc='Огромный сквозной лазерный луч, пробивает стены и отбрасывает всех на пути.',
        hp=135, speed=8.2, jump=8.0, color='#57d6ff', perks=['Полёт', 'Сквозной луч', 'Ракетный прыжок', 'Иммунитет к замедлению'],
    ),
    'Maid': dict(
        label='Maid', weapon='Precision Railgun', fire='pierce', damage=52, rate=0.7,
        mag=6, reload=1.6, spread=0.002, pellets=1, projectileSpeed=0,
        ability='Maid Dash x3', abilityDesc='Мгновенный рывок с трёх зарядов, сбрасывает инерцию и даёт +скорость.',
        secondary='Cleaning Pulse', ex='EX: Чайный перерыв', exDesc='Мгновенное лечение + ускорение + очищающий взрыв вокруг.',
        hp=105, speed=8.9, jump=7.8, color='#8ad9ff', perks=['Тройной рывок', 'Самолечение', 'Пробитие'],
    ),
    'Swimsuit': dict(
        label='Swimsuit', weapon='Hydro Burst Launcher', fire='projectile', damage=30, rate=0.45,
        mag=10, reload=1.5, spread=0.02, pellets=1, projectileSpeed=34,
        ability='Water Slide', abilityDesc='Скольжение по земле с ускорением и водяным следом, толкает врагов.',
        secondary='Tide Bomb', ex='EX: Цунами', exDesc='Огромный водяной взрыв с сильнейшим отталкиванием (идеально для полёта).',
        hp=95, speed=9.2, jump=7.5, color='#38d0ff', perks=['Скольжение', 'Взрывная волна +35%', 'Скорость +20%'],
    ),
    'New Year': dict(
        label='New Year', weapon='Firecracker Launcher', fire='projectile', damage=26, rate=0.32,
        mag=14, reload=1.4, spread=0.03, pellets=1, projectileSpeed=30,
        ability='Lucky Dash', abilityDesc='Рывок с оставлением взрывных хлопушек.',
        secondary='Omamori Bomb', ex='EX: Фейерверк', exDesc='Залп из 8 ракет с цепными взрывами и отбрасыванием.',
        hp=100, speed=8.2, jump=7.9, color='#ff7a9c', perks=['Цепные взрывы', 'Двойной прыжок'],
    ),
    'Dress': dict(
        label='Dress', weapon='Homing Star Staff', fire='homing', damage=22, rate=0.28,
        mag=18, reload=1.5, spread=0.01, pellets=1, projectileSpeed=26,
        ability='Grace Step', abilityDesc='Лёгкий прыжок в воздухе + восстановление щита.',
        secondary='Ribbon Mine', ex='EX: Бал вальса', exDesc='Вихрь самонаводящихся снарядов и лечение союзников рядом.',
        hp=110, speed=8.0, jump=8.3, color='#ff9de2', perks=['Самонаведение', 'Регенерация щита', 'Низкая гравитация'],
    ),
    'Bunny Girl': dict(
        label='Bunny Girl', weapon='Casino SMG', fire='hitscan', damage=16, rate=0.075,
        mag=40, reload=1.1, spread=0.028, pellets=1, projectileSpeed=0,
        ability='Lucky Roll', abilityDesc='Бросок кубика: 1-2 = рывок, 3-4 = щит, 5-6 = двойной урон на 4с.',
        secondary='Jackpot Bomb', ex='EX: ALL IN', exDesc='Взрывной кубик-бомба + мгновенная перезарядка.',
        hp=90, speed=9.8, jump=8.1, color='#ff6bb5', perks=['Русская рулетка', 'Скорость +28%', 'Быстрая стрельба'],
    ),
    'School Uniform': dict(
        label='School Uniform', weapon='Cadet Carbine', fire='hitscan', damage=21, rate=0.13,
        mag=26, reload=1.3, spread=0.011, pellets=1, projectileSpeed=0,
        ability='Sprint Drill', abilityDesc='Разгон до максимальной скорости с сохранением импульса.',
        secondary='Practice Flash', ex='EX: Ротация', exDesc='Короткий рывок вперёд со вспышкой и уроном по площади.',
        hp=100, speed=8.4, jump=7.4, color='#7fb8ff', perks=['Бег с разгоном', 'Точность +15%'],
    ),
    'Maid_Alt': dict(label='Maid', weapon='Precision Railgun', fire='pierce', damage=52, rate=0.7, mag=6, reload=1.6, spread=0.002, pellets=1, projectileSpeed=0, ability='Maid Dash x3', abilityDesc='Тройной рывок', secondary='Cleaning Pulse', ex='EX: Чайный перерыв', exDesc='Лечение и ускорение', hp=105, speed=8.9, jump=7.8, color='#8ad9ff', perks=['Тройной рывок', 'Самолечение']),
    'Hot Spring': dict(
        label='Hot Spring', weapon='Steam Shotgun', fire='hitscan', damage=14, rate=0.55,
        mag=8, reload=1.5, spread=0.065, pellets=7, projectileSpeed=0,
        ability='Steam Launch', abilityDesc='Паровой выброс вниз — вертикальный ракетный прыжок.',
        secondary='Onsen Orb', ex='EX: Горячий источник', exDesc='Облако пара, подбрасывающее всех вокруг.',
        hp=120, speed=7.6, jump=7.2, color='#ffb38a', perks=['Паровой прыжок', 'Устойчивость к взрывам'],
    ),
    'Sportswear': dict(
        label='Sportswear', weapon='Track Blaster', fire='hitscan', damage=19, rate=0.1,
        mag=30, reload=1.2, spread=0.016, pellets=1, projectileSpeed=0,
        ability='Adrenaline', abilityDesc='Спринт +30% и супер-бхан на 5 секунд.',
        secondary='Speed Ball', ex='EX: Финишный рывок', exDesc='Рывок с ударной волной на месте старта.',
        hp=95, speed=10.2, jump=8.0, color='#6bffa8', perks=['Адреналин', 'Макс. скорость +25%'],
    ),
    'Camping': dict(
        label='Camping', weapon='Camp Grenade Launcher', fire='projectile', damage=42, rate=0.8,
        mag=5, reload=1.9, spread=0.015, pellets=1, projectileSpeed=25,
        ability='Trap Kit', abilityDesc='Ставит взрывную ловушку; отталкивает и врагов, и себя.',
        secondary='Camp Stove', ex='EX: Костёр', exDesc='Цепной взрыв всех ловушек на карте.',
        hp=110, speed=8.0, jump=7.6, color='#ffc46b', perks=['Ловушки', 'Взрывной радиус +50%'],
    ),
    'Cheerleader': dict(
        label='Cheerleader', weapon='Pompom Pulse', fire='projectile', damage=18, rate=0.2,
        mag=24, reload=1.4, spread=0.025, pellets=1, projectileSpeed=32,
        ability='Cheer Aura', abilityDesc='Скорость и регенерация для всех союзников рядом.',
        secondary='Pom Bomb', ex='EX: Овации', exDesc='Массовый бафф команды + защитный купол.',
        hp=115, speed=8.5, jump=7.8, color='#ff85d0', perks=['Аура команды', 'Регенерация HP'],
    ),
    'Pajama': dict(
        label='Pajama', weapon='Dream Wand', fire='projectile', damage=24, rate=0.38,
        mag=12, reload=1.6, spread=0.015, pellets=1, projectileSpeed=24,
        ability='Sleep Cloud', abilityDesc='Замедляет врагов в радиусе и даёт невидимость на 2с.',
        secondary='Pillow Bomb', ex='EX: Сонный парадокс', exDesc='Поле замедления +巨大 подушка с отбрасыванием.',
        hp=100, speed=7.9, jump=7.5, color='#b5a8ff', perks=['Замедление', 'Краткая невидимость'],
    ),
    'Idol': dict(
        label='Idol', weapon='Sonic Mic', fire='beam', damage=17, rate=0.11,
        mag=32, reload=1.3, spread=0.008, pellets=1, projectileSpeed=0,
        ability='Encore Dash', abilityDesc='Рывок в такт + восстановление способности при убийстве.',
        secondary='Sound Grenade', ex='EX: Соло на стадионе', exDesc='Звуковая волна, отбрасывающая всех вокруг и лечащая команду.',
        hp=100, speed=8.8, jump=8.0, color='#ff7fe8', perks=['Сброс при убийстве', 'Звуковой удар'],
    ),
    'Christmas': dict(
        label='Christmas', weapon='Snowflake Rifle', fire='projectile', damage=21, rate=0.18,
        mag=24, reload=1.4, spread=0.012, pellets=1, projectileSpeed=38,
        ability='Ice Slide', abilityDesc='Ледяное скольжение с ускорением и морозным следом.',
        secondary='Snow Mine', ex='EX: Снежная буря', exDesc='Замедляющий взрыв с отбрасыванием.',
        hp=105, speed=8.5, jump=7.6, color='#9be8ff', perks=['Ледяное скольжение', 'Замедление врагов'],
    ),
    'Part-Timer': dict(
        label='Part-Timer', weapon='Register Shotgun', fire='hitscan', damage=13, rate=0.5,
        mag=8, reload=1.3, spread=0.055, pellets=7, projectileSpeed=0,
        ability='Shift Bonus', abilityDesc='Мгновенный рывок и бонус урона после перезарядки.',
        secondary='Tip Bomb', ex='EX: Скидка 100%', exDesc='Дробовой залп с мощной отдачей для ракетного прыжка.',
        hp=110, speed=8.3, jump=7.7, color='#ffd478', perks=['Отдача-прыжок', 'Бонус после перезарядки'],
    ),
    'Qipao': dict(
        label='Qipao', weapon='Lantern Launcher', fire='projectile', damage=34, rate=0.55,
        mag=8, reload=1.6, spread=0.018, pellets=1, projectileSpeed=28,
        ability='Fan Step', abilityDesc='Рывок с веером огня, поджигающим врагов.',
        secondary='Firecracker', ex='EX: Огненный дракон', exDesc='Струя пламени с большим отталкиванием.',
        hp=105, speed=8.4, jump=7.9, color='#ff7b5c', perks=['Поджог', 'Огненный рывок'],
    ),
    'Cut-in': dict(
        label='Cut-in', weapon='Cinematic Railgun', fire='beam', damage=45, rate=0.85,
        mag=5, reload=1.7, spread=0.001, pellets=1, projectileSpeed=0,
        ability='Cut-in Charge', abilityDesc='Короткая замедленная перезарядка и точный выстрел.',
        secondary='Flash Bomb', ex='EX: Режиссёрская версия', exDesc='Мощный сквозной выстрел с кинематографическим эффектом.',
        hp=100, speed=8.1, jump=7.7, color='#a7c8ff', perks=['Макс. точность', 'Сквозной урон'],
    ),
    'Guide': dict(
        label='Guide', weapon='Support Carbine', fire='hitscan', damage=19, rate=0.14,
        mag=26, reload=1.25, spread=0.012, pellets=1, projectileSpeed=0,
        ability='Sensor Ping', abilityDesc='Подсвечивает врагов и ускоряет союзников.',
        secondary='Ping Grenade', ex='EX: Наведение', exDesc='Орбитальный импульс по отмеченной точке.',
        hp=100, speed=8.2, jump=7.5, color='#74e3ff', perks=['Метка врагов', 'Поддержка'],
    ),
    'Magical': dict(
        label='Magical', weapon='Starlight Cannon', fire='homing', damage=28, rate=0.4,
        mag=10, reload=1.6, spread=0.008, pellets=1, projectileSpeed=26,
        ability='Broom Flight', abilityDesc='Короткий полёт на метле с манёвренностью.',
        secondary='Star Bomb', ex='EX: Метеоритный дождь', exDesc='Рой самонаводящихся звёзд с взрывами.',
        hp=95, speed=8.3, jump=8.4, color='#c58aff', perks=['Полёт', 'Самонаведение'],
    ),
    'Casual': dict(
        label='Casual', weapon='Street Blaster', fire='hitscan', damage=22, rate=0.15,
        mag=24, reload=1.3, spread=0.016, pellets=1, projectileSpeed=0,
        ability='Parkour Boost', abilityDesc='Высокий прыжок и двойной прыжок.',
        secondary='Smoke Bomb', ex='EX: Прогулка', exDesc='Рывок + взрывная волна.',
        hp=100, speed=8.6, jump=8.4, color='#9cd2ff', perks=['Двойной прыжок', 'Паркур'],
    ),
    'Band': dict(
        label='Band', weapon='Amped Guitar', fire='beam', damage=20, rate=0.13,
        mag=30, reload=1.4, spread=0.01, pellets=1, projectileSpeed=0,
        ability='Bass Drop', abilityDesc='Звуковой импульс, отталкивающий врагов.',
        secondary='Amp Bomb', ex='EX: Энкор', exDesc='Усиление команды + звуковой взрыв.',
        hp=100, speed=8.5, jump=7.8, color='#ff8ee0', perks=['Бас-импульс', 'Бафф команды'],
    ),
    'Cafe': dict(
        label='Cafe', weapon='Espresso Blaster', fire='hitscan', damage=23, rate=0.16,
        mag=22, reload=1.2, spread=0.012, pellets=1, projectileSpeed=0,
        ability='Coffee Rush', abilityDesc='Ускорение и +урон на 5 секунд.',
        secondary='Cup Bomb', ex='EX: Перерыв', exDesc='Лечение и ударная волна.',
        hp=105, speed=8.4, jump=7.6, color='#e0ba8a', perks=['Кофеин', 'Лечение'],
    ),
    'Riding': dict(
        label='Riding', weapon='Drive-by Cannon', fire='projectile', damage=32, rate=0.35,
        mag=12, reload=1.5, spread=0.02, pellets=1, projectileSpeed=36,
        ability='Motorcycle Charge', abilityDesc='Таранный рывок на мотоцикле с отбрасыванием.',
        secondary='Road Mine', ex='EX: Турбо', exDesc='Сверхскоростной таран + взрыв.',
        hp=125, speed=11.0, jump=7.4, color='#7cc9ff', perks=['Таран', 'Скорость +40%'],
    ),
    'Kid': dict(label='Kid', weapon='Toy Blaster', fire='projectile', damage=16, rate=0.12, mag=30, reload=1.2, spread=0.02, pellets=1, projectileSpeed=30, ability='Bouncy Hop', abilityDesc='Супер-прыжок', secondary='Pop Bomb', ex='EX: Игрушечный залп', exDesc='Град шариков', hp=80, speed=9.0, jump=9.2, color='#ffd0e0', perks=['Супер-прыжок', 'Маленький хитбокс']),
    'Prototype': dict(label='Prototype', weapon='Prototype Rail', fire='beam', damage=40, rate=0.5, mag=8, reload=1.6, spread=0.003, pellets=1, projectileSpeed=0, ability='Overclock', abilityDesc='Перегрузка', secondary='Pulse', ex='EX: Аварийный разряд', exDesc='Взрывной разряд', hp=115, speed=8.0, jump=7.6, color='#76f0ff', perks=['Перегрузка', 'Щит']),
    'Carrier': dict(label='Carrier', weapon='Support Pod', fire='homing', damage=20, rate=0.25, mag=20, reload=1.4, spread=0.015, pellets=1, projectileSpeed=28, ability='Drone Cover', abilityDesc='Дрон-прикрытие', secondary='Pod Bomb', ex='EX: Рой', exDesc='Залп дронов', hp=110, speed=8.1, jump=7.5, color='#7fd4ff', perks=['Дрон', 'Щит']),
    'Scenario': dict(label='Scenario', weapon='Scenario Rifle', fire='hitscan', damage=24, rate=0.14, mag=24, reload=1.3, spread=0.01, pellets=1, projectileSpeed=0, ability='Scripted Dash', abilityDesc='Рывок по сценарию', secondary='Flash', ex='EX: Сцена', exDesc='Ударная волна', hp=105, speed=8.3, jump=7.7, color='#a0c4ff', perks=['Точность', 'Рывок']),
}

# ----------------------------------------------------------------------------
# Flagship character overrides (handcrafted so the favourites feel special)
# ----------------------------------------------------------------------------
CHARACTER_OVERRIDES = {
    'Arisu (Battle)': dict(
        display='Тэндou Арис [Armored]', role='Орбитальный лазер / Полёт', tier='S+ · Дисбаланс',
        hp=140, speed=8.8, jump=8.4, color='#5ee1ff',
        weapon='Гипер-рельсотрон EX', fire='beam', damage=42, rate=0.35, mag=10, reload=1.6, spread=0.001, pellets=1,
        ability='Flight Thrusters', abilityDesc='Зажми ПРОБЕЛ в воздухе для полёта. Двойной прыжок + реактивные ускорители.',
        secondary='Шоковая ракета', ex='EX: ОГРОМНЫЙ ЛАЗЕРНЫЙ ЛУЧ',
        exDesc='Удерживай ПКМ: зарядка 0.7с → сквозной лазер шириной 2.2м, 160 урона/сек и дикий отброс. Пробивает стены!',
        perks=['ПОЛЁТ', 'Гигантский сквозной луч', 'Ракетный прыжок', 'Отброс x1.6', 'Иммунитет к own-laser'],
        voiceKey='Arisu (Battle)', flight=True, knockback=1.6,
    ),
    'Arisu (Maid)': dict(
        display='Арис [Горничная]', role='Снайпер / Рывок', tier='S',
        hp=105, speed=9.4, jump=8.0, color='#9fe6ff',
        weapon='Рельсовая пика', fire='pierce', damage=58, rate=0.75, mag=6, reload=1.5, spread=0.001, pellets=1,
        ability='Maid Dash x3', abilityDesc='3 рывка подряд с сохранением скорости — идеально для bhop.',
        secondary='Чистящий импульс', ex='EX: Чайный перерыв',
        exDesc='Мгновенно лечит 45 HP, даёт +40% скорости и отталкивает врагов ударной волной.',
        perks=['Тройной рывок', 'Пробитие насквозь', 'Самолечение', 'Bhop +25%'],
        voiceKey='Arisu', flight=False, knockback=1.15,
    ),
    'Arisu (Maid)': dict(
        display='Тэндou Арис [Горничная]', role='Рельсовая горничная / Тройной рывок', tier='S',
        hp=110, speed=9.5, jump=8.1, color='#9fe6ff',
        weapon='Рельсовая пика', fire='pierce', damage=58, rate=0.7, mag=6, reload=1.5, spread=0.001, pellets=1, projectileSpeed=0,
        ability='Maid Dash x3', abilityDesc='3 рывка подряд с сохранением bhop-импульса. Каждый рывок отталкивает ближайших врагов.',
        secondary='Чистящий импульс', ex='EX: Чайный перерыв',
        exDesc='Лечит 45 HP, даёт +40% скорости и отбрасывает всех вокруг ударной волной.',
        perks=['Тройной рывок', 'Пробитие насквозь', 'Самолечение', 'Bhop +25%'], voiceKey='Arisu',
    ),
    'Arisu': dict(
        display='Арис [Оригинал]', role='Рельсотрон / Точность', tier='A+',
        hp=100, speed=8.2, jump=7.6, color='#62b6ff',
        weapon='Рельсотрон', fire='pierce', damage=44, rate=0.55, mag=8, reload=1.5, spread=0.003, pellets=1,
        ability='Overclock Rail', abilityDesc='Заряженный пробивающий выстрел с отдачей-прыжком.',
        secondary='Импульсная граната', ex='EX: Пробой реальности',
        exDesc='Мощный сквозной залп, пробивающий несколько врагов.',
        perks=['Пробитие', 'Отдача-прыжок', 'Точность +20%'], voiceKey='Arisu',
    ),
    'Hoshino (Battle)': dict(
        display='Хосино [Боевая]', role='Танк / Дробовик', tier='S',
        hp=165, speed=7.4, jump=7.0, color='#ff9d7a',
        weapon='Штурмовой дробовик', fire='hitscan', damage=15, rate=0.48, mag=8, reload=1.5, spread=0.055, pellets=8,
        ability=' Siege Charge', abilityDesc='Таранный рывок с отбрасыванием и получением щита.',
        secondary='Фугас', ex='EX: Огненный вал', exDesc='Огромный взрыв, отбрасывающий всех (включая тебя — используй для полёта!).',
        perks=['Щит 40', 'Устойчивость', 'Отброс x1.3'], voiceKey='Hoshino (Battle)',
    ),
    'Rio (Battle)': dict(
        display='Рио [Боевая]', role='Артиллерия / Дроны', tier='S',
        hp=120, speed=8.0, jump=7.6, color='#b08cff',
        weapon='Геометрический бластер', fire='projectile', damage=36, rate=0.42, mag=10, reload=1.6, spread=0.01, pellets=1,
        ability='Drone Barrage', abilityDesc='Вызывает рой самонаводящихся дронов.',
        secondary='Кубическая бомба', ex='EX: Квантовый залп', exDesc='Залп 6 взрывных сфер с цепной детонацией.',
        perks=['Самонаведение', 'Цепные взрывы', 'Взрывной радиус +30%'], voiceKey='Rio (Battle)',
    ),
    'Himari (Battle)': dict(
        display='Химари [Боевая]', role='Инженер / Ремонт', tier='A+',
        hp=125, speed=8.1, jump=7.5, color='#ffbe79',
        weapon='Инженерный пулемёт', fire='hitscan', damage=18, rate=0.11, mag=42, reload=1.7, spread=0.02, pellets=1,
        ability='Repair Field', abilityDesc='Поле починки: лечит тебя и союзников, даёт щит.',
        secondary='Турель', ex='EX: Мобилизация', exDesc='Ставит автотурель и даёт всей команде ускорение.',
        perks=['Регенерация щита', 'Лечение команды', 'Турель'], voiceKey='Himari (Battle)',
    ),
    'Shiroko': dict(display='Сироко', role='Штурмовик / Скорость', tier='A+', hp=100, speed=9.0, jump=7.9, color='#7ec8ff', weapon='Штурмовая винтовка', fire='hitscan', damage=21, rate=0.11, mag=30, reload=1.3, spread=0.012, pellets=1, ability='Sprint Burst', abilityDesc='Рывок вперёд с сохранением импульса.', secondary='Осколочная граната', ex='EX: Вихрь', exDesc='Скоростной залп и взрывная волна.', perks=['Bhop +20%', 'Быстрый рывок'], voiceKey='Shiroko'),
    'Serika': dict(display='Серика', role='Скорость / Ближний бой', tier='A', hp=95, speed=9.5, jump=8.0, color='#ffd36b', weapon='ПП + клинок', fire='hitscan', damage=17, rate=0.09, mag=32, reload=1.2, spread=0.02, pellets=1, ability='Blitz Step', abilityDesc='Мгновенный рывок с ударом.', secondary='Дымовая граната', ex='EX: Первый удар', exDesc='Ускорение и взрывной разряд.', perks=['Скорость +20%', 'Быстрый рывок'], voiceKey='Serika'),
    'Nonomi': dict(display='Нономи', role='Пулемёт / Подавление', tier='A+', hp=130, speed=7.5, jump=7.2, color='#ff9eb5', weapon='Ручной пулемёт', fire='hitscan', damage=17, rate=0.075, mag=70, reload=2.4, spread=0.024, pellets=1, ability='Suppressing Fire', abilityDesc='Без отдачи и +урон на 4с.', secondary='Фугас', ex='EX: Шквал', exDesc='Непрерывный огонь + взрыв.', perks=['Огромный магазин', 'Щит 25'], voiceKey='Nonomi'),
    'Ayane': dict(display='Аянэ', role='Снайпер / Меткость', tier='A+', hp=95, speed=8.0, jump=7.5, color='#a0d8ff', weapon='Снайперская винтовка', fire='pierce', damage=68, rate=1.1, mag=5, reload=1.8, spread=0.001, pellets=1, ability='Focus', abilityDesc='Замедление и точный выстрел.', secondary='Световая граната', ex='EX: Точный выстрел', exDesc='Сквозной выстрел с отбросом.', perks=['Крит x2', 'Пробитие'], voiceKey='Ayane'),
    'Yuuka': dict(display='Юка', role='Танк / Щит', tier='S', hp=160, speed=7.2, jump=7.0, color='#88bfff', weapon='Тяжёлый пулемёт', fire='hitscan', damage=19, rate=0.1, mag=60, reload=2.2, spread=0.022, pellets=1, ability='Aegis Shield', abilityDesc='Развёртывает щит, поглощающий 80 урона.', secondary='Граната', ex='EX: Бастион', exDesc='Щит на всю команду + взрывная волна.', perks=['Щит 80', 'Устойчивость к отбросу'], voiceKey='Yuuka'),
    'Mika': dict(display='Мика', role='Абсолют / Взрывы', tier='S+', hp=135, speed=8.6, jump=8.2, color='#ffcf6b', weapon='Священный бластер', fire='projectile', damage=40, rate=0.4, mag=12, reload=1.6, spread=0.01, pellets=1, ability='Halo Dash', abilityDesc='Рывок с взрывным следом.', secondary='Сфера света', ex='EX: Супернова', exDesc='Гигантский взрыв света с отбрасыванием всей арены.', perks=['Взрыв x1.5', 'Полёт на 3с'], voiceKey='Mika'),
    'Wakamo': dict(display='Вакамо', role='Ракетница / Хаос', tier='S', hp=105, speed=8.7, jump=8.0, color='#e06bff', weapon='Ракетница', fire='projectile', damage=46, rate=0.7, mag=5, reload=1.7, spread=0.02, pellets=1, ability='Fox Fire', abilityDesc='Тройной рывок с лисьим пламенем.', secondary='Лисья бомба', ex='EX: Лисый дождь', exDesc='8 самонаводящихся ракет.', perks=['Ракетный прыжок', 'Самонаведение'], voiceKey='Wakamo'),
    'Kayoko': dict(display='Кайоко', role='Дробовик / Агрессия', tier='S', hp=115, speed=9.0, jump=7.9, color='#ff6b8f', weapon='Боевой дробовик', fire='hitscan', damage=14, rate=0.42, mag=8, reload=1.35, spread=0.06, pellets=8, ability='Smoke Step', abilityDesc='Рывок в дыму + лечение при убийстве.', secondary='Дымовая бомба', ex='EX: Перестрелка', exDesc='Взрывной залп с отбросом.', perks=['Вампиризм', 'Отдача-прыжок'], voiceKey='Kayoko'),
    'Hina': dict(display='Хина', role='Штурм / Ви集中在', tier='S', hp=120, speed=8.5, jump=7.8, color='#ff6b6b', weapon='Штурмовая винтовка', fire='hitscan', damage=24, rate=0.12, mag=30, reload=1.4, spread=0.012, pellets=1, ability='Fury', abilityDesc='Ускорение и +урон.', secondary='Осколок', ex='EX: Пылающий залп', exDesc='Взрывная очередь.', perks=['+Урон', 'Щит 20'], voiceKey='Hina'),
    'Ako': dict(display='Ако', role='Поддержка / Баффы', tier='A+', hp=100, speed=8.7, jump=7.8, color='#c68aff', weapon='Тактический ПП', fire='hitscan', damage=18, rate=0.1, mag=30, reload=1.2, spread=0.014, pellets=1, ability='Tactical Buff', abilityDesc='Даёт союзникам +скорость и +урон.', secondary='ЭМ-граната', ex='EX: Приказ', exDesc='Усиление всей команды и ЭМ-взрыв.', perks=['Бафф команды', '+Скорость'], voiceKey='Ako'),
    'Kanna': dict(display='Канна', role='Взрывная поддержка', tier='A+', hp=110, speed=8.2, jump=7.7, color='#ffb86b', weapon='Пушка-«Огра»', fire='projectile', damage=35, rate=0.5, mag=8, reload=1.6, spread=0.018, pellets=1, ability='Ogre Bomb', abilityDesc='Мощная бомба с отталкиванием.', secondary='Мина', ex='EX: Обстрел', exDesc='Залп бомб по площади.', perks=['Взрывной радиус +40%', 'Отброс x1.3'], voiceKey='Kanna'),
}

ARCHETYPES = [
    ('Штурмовик', 'Assault Rifle', 'hitscan', 20, 0.12, 28, 1.35, 0.014, 1, 0, 'Tactical Dash', 'Рывок вперёд с сохранением инерции.', 'Frag Grenade', 'EX: Шквал', 'Взрывная очередь с отбрасыванием.'),
    ('Ракетница', 'Rocket Launcher', 'projectile', 46, 0.9, 4, 1.9, 0.012, 1, 26, 'Rocket Jump', 'Выстрел в ноги даёт гигантский прыжок.', 'Micro Rocket', 'EX: Ракетный залп', 'Залп ракет + цепные взрывы.'),
    ('Снайпер', 'Rail Sniper', 'pierce', 64, 1.05, 5, 1.8, 0.001, 1, 0, 'Focus Shot', 'Заряженный сквозной выстрел.', 'Flash Bang', 'EX: Сквозной выстрел', 'Пробивает всех на линии огня.'),
    ('Дробовик', 'Combat Shotgun', 'hitscan', 14, 0.52, 8, 1.4, 0.055, 7, 0, 'Bash Dash', 'Рывок с ударной волной.', 'Cluster Bomb', 'EX: Дробовой шторм', 'Взрыв с сильным отбросом.'),
    ('Пулемётчик', 'Light Machine Gun', 'hitscan', 17, 0.08, 60, 2.2, 0.022, 1, 0, 'Suppression', 'Ускорение иStability на 4с.', 'Frag', 'EX: Подавление', 'Ураган огня + ударная волна.'),
    ('Энергетик', 'Plasma Rifle', 'beam', 24, 0.22, 20, 1.5, 0.008, 1, 0, 'Plasma Hop', 'Прыжок на плазменной подушке.', 'Pulse Orb', 'EX: Разряд', 'Луч с отбрасыванием.'),
    ('Трикстер', 'Arc SMG', 'homing', 16, 0.11, 30, 1.3, 0.02, 1, 30, 'Blink', 'Телепорт на 8м с взрывом.', 'Prank Bomb', 'EX: Хаос', 'Цепные взрывы и телепорт.'),
    ('Гренадер', 'Grenade Launcher', 'projectile', 40, 0.78, 6, 1.8, 0.016, 1, 24, 'Bounce Jump', 'Взрыв под ногами для полёта.', 'Sticky Bomb', 'EX: Ковёр бомб', 'Массовые взрывы с отбросом.'),
]

PALETTES = ['#4ea8ff', '#62d0ff', '#ff8fb8', '#ffc66b', '#a78bfa', '#6bffbe', '#ff8a6b', '#87e8ff', '#ff9de2', '#d0e8ff']
ARCH_PERKS = [
    ['Быстрый рывок', 'Bhop +15%'],
    ['Ракетный прыжок', 'Взрыв x1.25'],
    ['Пробитие', 'Крит +10%'],
    ['Отдача-прыжок', 'Урон вблизи +20%'],
    ['Щит 25', 'Устойчивость'],
    ['Плазменный прыжок', 'Регенерация щита'],
    ['Телепорт', 'Сброс при убийстве'],
    ['Взрывной радиус +35%', 'Двойной прыжок'],
]

def h(s):
    return int(hashlib.sha256(s.encode('utf-8')).hexdigest(), 16)

def wiki_ogg_url(filename):
    """Blue Archive Wiki / static.wikitide.net MD5-sharded file URL."""
    name = filename.replace(' ', '_')
    digest = hashlib.md5(name.encode('utf-8')).hexdigest()
    return 'https://static.wikitide.net/bluearchivewiki/%s/%s/%s' % (digest[0], digest[:2], urllib.parse.quote(name, safe='()_-.'))

# Real voicelines harvested from bluearchive.wiki/wiki/Arisu/audio and Arisu_(Battle)/audio
VOICE_LINES = {
    'Arisu': [
        ('Gachaget', '勇者よ。光があなたと共にあらんことを。', 'Go with the light at your back, hero.'),
        ('LogIn_1', 'ようこそ先生。アリスは先生を待っていました。', 'Welcome, Sensei. I have been waiting for you.'),
        ('Lobby_1', '新作のゲームがもうすぐ発売だそうです！', 'A new game is coming out soon!'),
        ('ExWeapon_Get', 'これが……伝説の聖剣……あっ、銃ですね。', 'This is the legendary holy sword... Oh, it is a gun.'),
    ],
    'Arisu (Battle)': [
        ('Gachaget', 'アリス、行きます！', 'Aris, on my way!'),
        ('LogIn_2_1', '先生、お待ちしていました！', 'Sensei, I was waiting for you!'),
        ('Lobby_1_1', 'このスーツの飛行方式、前にアリスがやったゲームと少し似ている気がします。', 'This suit\'s flight mechanics are similar to a game I played.'),
        ('Lobby_2_3', 'このモードのアリスは、光属性と飛行属性を持っているんです！', 'In this mode, I have both light and flying attributes!'),
        ('ExWeapon_Get', 'アリス、支度ができました！', 'Aris is ready!'),
    ],
}

def parse_model(filename):
    base = os.path.splitext(filename)[0]
    # Handle multiple parentheticals: "Arisu (Battle) (Carrier)" -> name="Arisu", styles=["Battle","Carrier"]
    parts = []
    rest = base
    while True:
        m = re.match(r'^(.*?)\s*\(([^()]+)\)\s*$', rest)
        if not m: break
        rest, part = m.group(1), m.group(2)
        parts.insert(0, part)
    name = rest.strip() or base
    # ignore presentation-only variants as distinct style for gameplay (still map to their own skin)
    style = parts[0] if parts else 'Default'
    extra = ' / '.join(parts[1:]) if len(parts) > 1 else ''
    return name, style, parts, extra

def build_skins():
    files = sorted(os.path.basename(f) for f in glob.glob(os.path.join(MODELS_DIR, '*.glb')))
    skins = []
    characters = {}
    for idx, filename in enumerate(files):
        name, style, parts, extra = parse_model(filename)
        key = name
        seed = h(key)
        ai = seed % len(ARCHETYPES)
        archetype = ARCHETYPES[ai]

        # base profile from style
        if style == 'Battle' and len(parts) > 1:
            prof_key = parts[1] if parts[1] in STYLE_PROFILES else 'Default'
        else:
            prof_key = style if style in STYLE_PROFILES else 'Default'
        prof = STYLE_PROFILES[prof_key]

        # For non-Battle styles of flagship characters, keep character identity but use style weapon/ability
        character_theme = CHARACTER_OVERRIDES.get(key)
        exact_key = key + ' (' + style + ')'
        ov = CHARACTER_OVERRIDES.get(exact_key) if len(parts) == 1 and exact_key in CHARACTER_OVERRIDES else None

        if ov:
            # exact handcrafted flagship (e.g. Arisu (Battle))
            d = dict(ov)
            display = d.pop('display')
            role = d.pop('role')
            tier = d.pop('tier')
            voiceKey = d.pop('voiceKey', key)
            flight = d.pop('flight', False)
            knockback = d.pop('knockback', 1.0)
            skin = dict(
                id='%03d' % idx, file=filename, character=key, baseName=key, style=style,
                styleLabel=prof['label'], extra=extra, display=display, role=role, tier=tier,
                hp=d['hp'], speed=d['speed'], jump=d['jump'], color=d['color'],
                weapon=d['weapon'], fire=d['fire'], damage=d['damage'], rate=d['rate'],
                mag=d['mag'], reload=d['reload'], spread=d['spread'], pellets=d['pellets'],
                projectileSpeed=d.get('projectileSpeed', 0), ability=d['ability'], abilityDesc=d['abilityDesc'],
                secondary=d['secondary'], ex=d['ex'], exDesc=d['exDesc'], perks=d['perks'],
                voiceKey=voiceKey, flight=flight, knockback=knockback,
                sizeBytes=os.path.getsize(os.path.join(MODELS_DIR, filename)),
                modelPath='BlueArchiveModels-main/' + filename,
            )
        else:
            # Deterministic per-character identity + radical style transformation
            r = h(key + '|' + style)
            hp = int(prof['hp'] + (seed % 21) - 10 + ((r >> 3) % 11 - 5))
            speed = round(min(12.0, max(6.8, prof['speed'] + ((seed >> 7) % 9 - 4) * 0.12)), 2)
            jump = round(prof['jump'] + ((seed >> 11) % 7 - 3) * 0.1, 2)
            dmg = prof['damage'] * (1 + ((seed >> 5) % 9 - 4) * 0.03)
            color = prof['color'] if 'Battle' not in parts else PALETTES[(seed >> 2) % len(PALETTES)]
            if character_theme:
                color = character_theme['color']
            is_flight = (prof_key == 'Battle' and key in ('Arisu', 'Rio', 'Himari', 'Eimi', 'Toki', 'Yuzu')) or prof_key in ('Magical',) or (r % 17 == 0)
            perks = list(prof['perks']) + ARCH_PERKS[ai]
            if is_flight and 'ПОЛЁТ' not in perks and 'Полёт' not in perks:
                perks.append('Полёт')
            themed_base = character_theme['display'].split(' [')[0] if character_theme else key
            skin = dict(
                id='%03d' % idx, file=filename, character=key, baseName=key, style=style,
                styleLabel=prof['label'] + ((' · ' + extra) if extra else ''), extra=extra,
                display=(('%s [%s]' % (themed_base, prof['label'])) if (character_theme and prof_key != 'Default') else (character_theme['display'] if character_theme else ('%s [%s]' % (key, prof['label'])))),
                role=(character_theme['role'] if character_theme else archetype[0]) + ' / ' + prof['weapon'],
                tier=('S+' if is_flight else ('S' if (seed % 5 == 0) else 'A' if (seed % 2 == 0) else 'B')),
                hp=hp, speed=speed, jump=jump, color=color,
                weapon=prof['weapon'], fire=prof['fire'], damage=round(dmg, 1), rate=prof['rate'],
                mag=prof['mag'], reload=prof['reload'], spread=prof['spread'], pellets=prof['pellets'],
                projectileSpeed=prof['projectileSpeed'], ability=prof['ability'], abilityDesc=prof['abilityDesc'],
                secondary=prof['secondary'], ex=prof['ex'], exDesc=prof['exDesc'],
                perks=list(dict.fromkeys(perks))[:6],
                voiceKey=(character_theme['voiceKey'] if character_theme else key),
                flight=is_flight, knockback=(1.25 if is_flight else 1.0),
                sizeBytes=os.path.getsize(os.path.join(MODELS_DIR, filename)),
                modelPath='BlueArchiveModels-main/' + filename,
            )
        skins.append(skin)
        if key not in characters:
            characters[key] = dict(
                name=key, display=(character_theme['display'] if character_theme else key),
                color=(character_theme['color'] if character_theme else PALETTES[seed % len(PALETTES)]),
                voiceKey=(character_theme['voiceKey'] if character_theme else key),
                skins=[],
            )
        characters[key]['skins'].append(skin['id'])
    return skins, list(characters.values()), files

# ----------------------------------------------------------------------------
# Maps: handcrafted layout recipes (platforms, covers, ramps, pads, barrels)
# ----------------------------------------------------------------------------
def rect(x, y, z, w, h, d, color=None, kind='platform'):
    return dict(x=x, y=y, z=z, w=w, h=h, d=d, color=color, kind=kind)

def build_maps():
    maps = []
    def add(id, name, subtitle, minP, maxP, sky, ground, accent, spawnA, spawnB, spawnFfa, boxes, pads, barrels, flags=None, points=None, modes=None):
        maps.append(dict(
            id=id, name=name, subtitle=subtitle, minPlayers=minP, maxPlayers=maxP,
            sky=sky, ground=ground, accent=accent,
            spawns=dict(teamA=spawnA, teamB=spawnB, ffa=spawnFfa),
            boxes=boxes, jumpPads=pads, barrels=barrels,
            flags=flags or [], controlPoints=points or [],
            recommendedModes=modes or ['tdm', 'ffa', 'control', 'ctf', 'blitz', 'chaos', 'launch'],
        ))

    # 1. Duel Deck — 1v1 / 1v1v1 compact rooftop
    add('duel_deck', 'Duel Deck', 'Крыша для 1 на 1 · 1 на 1 на 1', 1, 3,
        '#8fd0ff', '#e8f2ff', '#4ea8ff',
        [[0,0,-14],[0,0,14]], [[0,0,14],[0,0,-14]], [[0,0,-14],[0,0,14],[-12,0,0],[12,0,0]],
        [rect(0,-0.5,0,34,1,34,'#dcecff'), rect(-11,2,-9,5,4,5,'#bcdcff'), rect(11,2,9,5,4,5,'#bcdcff'),
         rect(0,3.2,0,8,0.6,8,'#7cc4ff'), rect(-13,1.2,6,3,2.4,8,'#cfe6ff'), rect(13,1.2,-6,3,2.4,8,'#cfe6ff'),
         rect(0,0,-17,34,3,1,'#a8cfff','wall'), rect(0,0,17,34,3,1,'#a8cfff','wall'),
         rect(-17,0,0,1,3,34,'#a8cfff','wall'), rect(17,0,0,1,3,34,'#a8cfff','wall')],
        [[0,0.1,0,20],[ -11,3.6,-9,16],[11,3.6,9,16]], [[-6,0,0],[6,0,0]],
        flags=[[0,1,-12],[0,1,12]], points=[[0,0,0,6]])

    # 2. Arcade Alley — 1v1..1v1v1v1 neon courtyard
    add('arcade_alley', 'Arcade Alley', 'Неоновый аркадный дворик · до 4 игроков', 2, 4,
        '#9ec5ff', '#eaf0ff', '#ff7ac8',
        [[0,0,-16],[0,0,16]], [[0,0,16],[0,0,-16]], [[-13,0,-13],[13,0,-13],[-13,0,13],[13,0,13]],
        [rect(0,-0.5,0,40,1,40,'#e3ebff'), rect(-9,2.5,-5,6,5,4,'#b9d5ff'), rect(9,2.5,5,6,5,4,'#b9d5ff'),
         rect(0,1.5,0,10,3,3,'#ffd0ec'), rect(-15,1,10,4,2,6,'#c3dcff'), rect(15,1,-10,4,2,6,'#c3dcff'),
         rect(0,4,-13,8,0.5,6,'#8ec8ff'), rect(0,4,13,8,0.5,6,'#8ec8ff'),
         rect(0,0,-20,40,4,1,'#aec9ff','wall'), rect(0,0,20,40,4,1,'#aec9ff','wall'),
         rect(-20,0,0,1,4,40,'#aec9ff','wall'), rect(20,0,0,1,4,40,'#aec9ff','wall')],
        [[0,0.1,-10,18],[0,0.1,10,18]], [[-5,0,0],[5,0,0],[0,0,-7],[0,0,7]],
        flags=[[0,1,-16],[0,1,16]], points=[[0,0,0,7]])

    # 3. Kivotos Rooftop — 2v2
    add('kivotos_rooftop', 'Kivotos Rooftop', 'Школьная крыша · 2 на 2', 2, 4,
        '#a6d8ff', '#f0f6ff', '#59b6ff',
        [[-12,0,-16],[-6,0,-16]], [[12,0,16],[6,0,16]], [[-14,0,-14],[14,0,-14],[-14,0,14],[14,0,14],[0,0,0]],
        [rect(0,-0.5,0,44,1,44,'#eaf3ff'), rect(0,1.6,0,12,3.2,5,'#c6e0ff'),
         rect(-13,2.5,7,6,5,6,'#b7d9ff'), rect(13,2.5,-7,6,5,6,'#b7d9ff'),
         rect(-14,0,-12,4,3,4,'#d8eaff'), rect(14,0,12,4,3,4,'#d8eaff'),
         rect(0,4.2,-15,8,0.5,5,'#8ec5ff'), rect(0,4.2,15,8,0.5,5,'#8ec5ff'),
         rect(0,0,-22,44,4,1,'#a8cfff','wall'), rect(0,0,22,44,4,1,'#a8cfff','wall'),
         rect(-22,0,0,1,4,44,'#a8cfff','wall'), rect(22,0,0,1,4,44,'#a8cfff','wall')],
        [[-10,0.1,0,18],[10,0.1,0,18],[0,0.1,0,22]], [[-7,0,-12],[7,0,-12],[-7,0,12],[7,0,12]],
        flags=[[-16,1,-16],[16,1,16]], points=[[0,0,0,7],[-12,0,10,5],[12,0,-10,5]])

    # 4. Cherry Blossom Plaza — 2v2..3v3 CTF
    add('sakura_plaza', 'Cherry Blossom Plaza', 'Сакура и флаги · 2 на 2 — 3 на 3', 2, 6,
        '#ffd9ec', '#f5f0ff', '#ff8fb8',
        [[-18,0,-18],[-12,0,-20],[-20,0,-12]], [[18,0,18],[12,0,20],[20,0,12]],
        [[-18,0,-18],[18,0,-18],[-18,0,18],[18,0,18],[0,0,0]],
        [rect(0,-0.5,0,54,1,54,'#f5eafa'), rect(0,1.8,0,10,3.6,10,'#e6d4ff'),
         rect(-15,2.4,10,7,4.8,5,'#f2d4ea'), rect(15,2.4,-10,7,4.8,5,'#f2d4ea'),
         rect(-15,2.4,-10,5,4.8,7,'#f2d4ea'), rect(15,2.4,10,5,4.8,7,'#f2d4ea'),
         rect(0,4.2,-18,14,0.6,4,'#ffb6d9'), rect(0,4.2,18,14,0.6,4,'#ffb6d9'),
         rect(0,0,-27,54,4,1,'#dfc4ee','wall'), rect(0,0,27,54,4,1,'#dfc4ee','wall'),
         rect(-27,0,0,1,4,54,'#dfc4ee','wall'), rect(27,0,0,1,4,54,'#dfc4ee','wall')],
        [[0,0.1,-12,20],[0,0.1,12,20],[-12,0.1,0,18],[12,0.1,0,18]],
        [[-8,0,0],[8,0,0],[0,0,-9],[0,0,9]],
        flags=[[-21,1,-21],[21,1,21]], points=[[0,0,0,8]])

    # 5. Shrine of Light — 3v3 floating shrine
    add('shrine_of_light', 'Shrine of Light', 'Парящий храм · 3 на 3', 3, 6,
        '#c4e6ff', '#eef8ff', '#ffd47a',
        [[0,0,-22],[-6,0,-20],[6,0,-20]], [[0,0,22],[-6,0,20],[6,0,20]],
        [[0,0,-22],[0,0,22],[-18,0,0],[18,0,0],[0,0,0],[0,6,0]],
        [rect(0,-0.5,0,46,1,58,'#eaf6ff'), rect(0,3.2,0,12,0.7,12,'#ffe0a3'),
         rect(-14,1.6,-10,6,3.2,6,'#d5eaff'), rect(14,1.6,10,6,3.2,6,'#d5eaff'),
         rect(-14,1.6,10,6,3.2,6,'#d5eaff'), rect(14,1.6,-10,6,3.2,6,'#d5eaff'),
         rect(0,1.4,-15,4,2.8,8,'#c8e2ff'), rect(0,1.4,15,4,2.8,8,'#c8e2ff'),
         rect(0,5.2,0,8,0.5,8,'#ffd47a')],
        [[0,0.1,-11,22],[0,0.1,11,22],[-11,0.1,0,20],[11,0.1,0,20]],
        [[-7,0,-6],[7,0,-6],[-7,0,6],[7,0,6]],
        flags=[[0,1,-25],[0,1,25]], points=[[0,3.2,0,7],[0,0,-15,5],[0,0,15,5]])

    # 6. Gehenna Foundry — 3v3..4v4 industrial with barrels
    add('gehenna_foundry', 'Gehenna Foundry', 'Завод Геенны · взрывные бочки · 3v3–4v4', 3, 8,
        '#ffd0b8', '#eadfd8', '#ff7a52',
        [[-18,0,-22],[-10,0,-22],[0,0,-22]], [[18,0,22],[10,0,22],[0,0,22]],
        [[-20,0,-20],[20,0,-20],[-20,0,20],[20,0,20],[0,0,0]],
        [rect(0,-0.5,0,58,1,58,'#ded8d4'), rect(-12,2,0,8,4,8,'#b9a9a0'), rect(12,2,0,8,4,8,'#b9a9a0'),
         rect(0,1.5,-12,10,3,5,'#f0a07a'), rect(0,1.5,12,10,3,5,'#f0a07a'),
         rect(-18,3,-16,6,0.6,10,'#c7b4a8'), rect(18,3,16,6,0.6,10,'#c7b4a8'),
         rect(0,0,-29,58,5,1,'#9c8b84','wall'), rect(0,0,29,58,5,1,'#9c8b84','wall'),
         rect(-29,0,0,1,5,58,'#9c8b84','wall'), rect(29,0,0,1,5,58,'#9c8b84','wall')],
        [[-12,0.1,-12,20],[12,0.1,12,20],[0,0.1,0,24]],
        [[-5,0,-5],[5,0,5],[-5,0,5],[5,0,-5],[0,0,-10],[0,0,10],[-15,0,0],[15,0,0]],
        flags=[[0,1,-25],[0,1,25]], points=[[0,0,0,7],[-14,0,0,6],[14,0,0,6]])

    # 7. Millennium Skyway — 4v4 sky bridges
    add('millennium_skyway', 'Millennium Skyway', 'Небесные мосты · 4 на 4', 4, 8,
        '#90d0ff', '#e8f4ff', '#4ea8ff',
        [[-22,0,-24],[-12,0,-24],[-22,0,-16],[-12,0,-16]],
        [[22,0,24],[12,0,24],[22,0,16],[12,0,16]],
        [[-22,0,-24],[22,0,-24],[-22,0,24],[22,0,24],[0,2,0]],
        [rect(0,-0.5,0,62,1,62,'#e8f3ff'), rect(-16,2,-16,8,4,8,'#c7e3ff'), rect(16,2,16,8,4,8,'#c7e3ff'),
         rect(-16,2,16,8,4,8,'#c7e3ff'), rect(16,2,-16,8,4,8,'#c7e3ff'),
         rect(0,3.5,0,40,0.7,5,'#8ccbff'), rect(0,3.5,0,5,0.7,40,'#8ccbff'),
         rect(0,6.5,0,10,0.6,10,'#68bcff'),
         rect(0,0,-31,62,4,1,'#a6ccff','wall'), rect(0,0,31,62,4,1,'#a6ccff','wall'),
         rect(-31,0,0,1,4,62,'#a6ccff','wall'), rect(31,0,0,1,4,62,'#a6ccff','wall')],
        [[0,0.1,-16,22],[0,0.1,16,22],[-16,0.1,0,20],[16,0.1,0,20],[-10,4.1,0,18],[10,4.1,0,18]],
        [[-9,0,-9],[9,0,9],[-9,0,9],[9,0,-9]],
        flags=[[0,1,-27],[0,1,27]], points=[[0,3.5,0,8],[-16,2,-16,6],[16,2,16,6]])

    # 8. Abydos Desert Outpost — 4v4..5v5
    add('abydos_outpost', 'Abydos Desert Outpost', 'Пустынный форпост · 4v4–5v5', 4, 10,
        '#ffe0b0', '#f5e3c8', '#f0a860',
        [[-24,0,-28],[-14,0,-28],[-4,0,-28],[14,0,-28],[24,0,-28]],
        [[24,0,28],[14,0,28],[4,0,28],[-14,0,28],[-24,0,28]],
        [[-24,0,-28],[24,0,-28],[-24,0,28],[24,0,28],[0,0,0]],
        [rect(0,-0.5,0,68,1,76,'#f0ddbd'), rect(-16,2,-10,8,4,10,'#d9b98d'), rect(16,2,10,8,4,10,'#d9b98d'),
         rect(-16,2,10,8,4,10,'#d9b98d'), rect(16,2,-10,8,4,10,'#d9b98d'),
         rect(0,1.6,0,14,3.2,6,'#e3c398'), rect(0,4.4,0,8,0.6,8,'#f0b878'),
         rect(-23,1.4,0,5,2.8,16,'#d9b98d'), rect(23,1.4,0,5,2.8,16,'#d9b98d'),
         rect(0,0,-38,68,4,1,'#c9a87c','wall'), rect(0,0,38,68,4,1,'#c9a87c','wall'),
         rect(-34,0,0,1,4,76,'#c9a87c','wall'), rect(34,0,0,1,4,76,'#c9a87c','wall')],
        [[0,0.1,-18,22],[0,0.1,18,22],[-18,0.1,0,20],[18,0.1,0,20]],
        [[-8,0,-14],[8,0,14],[-8,0,14],[8,0,-14],[0,0,-8],[0,0,8]],
        flags=[[0,1,-33],[0,1,33]], points=[[0,0,0,8],[-16,0,0,6],[16,0,0,6]])

    # 9. Trinity Grand Hall — 5v5
    add('trinity_grand_hall', 'Trinity Grand Hall', 'Большой зал Тринити · 5 на 5', 5, 10,
        '#d8e2ff', '#f3f4ff', '#a38bff',
        [[-26,0,-30],[-14,0,-30],[0,0,-30],[14,0,-30],[26,0,-30]],
        [[26,0,30],[14,0,30],[0,0,30],[-14,0,30],[-26,0,30]],
        [[-26,0,-30],[26,0,-30],[-26,0,30],[26,0,30],[0,0,0]],
        [rect(0,-0.5,0,72,1,76,'#eef0ff'), rect(-20,2.2,-14,8,4.4,6,'#d6d8ff'), rect(20,2.2,14,8,4.4,6,'#d6d8ff'),
         rect(-20,2.2,14,8,4.4,6,'#d6d8ff'), rect(20,2.2,-14,8,4.4,6,'#d6d8ff'),
         rect(0,1.8,-22,14,3.6,4,'#c9ccff'), rect(0,1.8,22,14,3.6,4,'#c9ccff'),
         rect(0,3.4,0,12,0.7,12,'#b7b0ff'), rect(-26,1.6,0,5,3.2,18,'#d6d8ff'), rect(26,1.6,0,5,3.2,18,'#d6d8ff'),
         rect(0,0,-38,72,5,1,'#b8bce6','wall'), rect(0,0,38,72,5,1,'#b8bce6','wall'),
         rect(-36,0,0,1,5,76,'#b8bce6','wall'), rect(36,0,0,1,5,76,'#b8bce6','wall')],
        [[0,0.1,-20,22],[0,0.1,20,22],[-20,0.1,0,20],[20,0.1,0,20]],
        [[-10,0,-10],[10,0,10],[-10,0,10],[10,0,-10],[0,0,-15],[0,0,15]],
        flags=[[0,1,-33],[0,1,33]], points=[[0,3.4,0,8],[-20,0,0,6],[20,0,0,6]])

    # 10. Red Winter Harbor — 5v5 docks
    add('red_winter_harbor', 'Red Winter Harbor', 'Порт Красной Зимы · 5 на 5', 5, 10,
        '#c4def5', '#e6ecf2', '#e06a6a',
        [[-28,0,-32],[-16,0,-32],[-4,0,-32],[10,0,-32],[24,0,-32]],
        [[28,0,32],[16,0,32],[4,0,32],[-10,0,32],[-24,0,32]],
        [[-28,0,-32],[28,0,-32],[-28,0,32],[28,0,32],[0,0,0]],
        [rect(0,-0.5,0,76,1,80,'#dde6ef'), rect(-22,2.4,-12,9,4.8,5,'#c85f62'), rect(22,2.4,12,9,4.8,5,'#c85f62'),
         rect(-22,2.4,12,5,4.8,9,'#c85f62'), rect(22,2.4,-12,5,4.8,9,'#c85f62'),
         rect(0,1.7,0,16,3.4,6,'#b8c9da'), rect(0,4.5,-20,10,0.6,6,'#9ebad4'), rect(0,4.5,20,10,0.6,6,'#9ebad4'),
         rect(0,0,-40,76,4,1,'#9fb0c2','wall'), rect(0,0,40,76,4,1,'#9fb0c2','wall'),
         rect(-38,0,0,1,4,80,'#9fb0c2','wall'), rect(38,0,0,1,4,80,'#9fb0c2','wall')],
        [[0,0.1,-22,23],[0,0.1,22,23],[-22,0.1,0,20],[22,0.1,0,20]],
        [[-12,0,-12],[12,0,12],[-12,0,12],[12,0,-12],[0,0,-10],[0,0,10]],
        flags=[[0,1,-35],[0,1,35]], points=[[0,0,0,8],[-22,0,0,6],[22,0,0,6]])

    # 11. Valkyrie Sky Carrier — big 5v5 multi-level
    add('valkyrie_carrier', 'Valkyrie Sky Carrier', 'Авианосец Валькирии · 5 на 5', 5, 10,
        '#7fc8ff', '#dfefff', '#57a8ff',
        [[-30,0,-36],[-18,0,-36],[-6,0,-36],[6,0,-36],[18,0,-36]],
        [[30,0,36],[18,0,36],[6,0,36],[-6,0,36],[-18,0,36]],
        [[-30,0,-36],[30,0,-36],[-30,0,36],[30,0,36],[0,4,0],[0,0,0]],
        [rect(0,-0.5,0,82,1,90,'#dcecff'), rect(0,3,-24,22,6,10,'#bad9ff'), rect(0,3,24,22,6,10,'#bad9ff'),
         rect(-24,2.2,0,10,4.4,28,'#c3e0ff'), rect(24,2.2,0,10,4.4,28,'#c3e0ff'),
         rect(0,5.5,0,18,0.8,18,'#8ec6ff'), rect(-14,4,-14,6,0.7,6,'#a6d4ff'), rect(14,4,14,6,0.7,6,'#a6d4ff'),
         rect(0,0,-45,82,5,1,'#9dc4ef','wall'), rect(0,0,45,82,5,1,'#9dc4ef','wall'),
         rect(-41,0,0,1,5,90,'#9dc4ef','wall'), rect(41,0,0,1,5,90,'#9dc4ef','wall')],
        [[0,0.1,-26,24],[0,0.1,26,24],[-24,0.1,0,22],[24,0.1,0,22],[0,6.3,0,24]],
        [[-14,0,-14],[14,0,14],[-14,0,14],[14,0,-14],[0,0,-20],[0,0,20],[0,6,0]],
        flags=[[0,1,-40],[0,1,40]], points=[[0,5.5,0,8],[0,3,-24,7],[0,3,24,7]])

    # 12. Sakura Void Arena — FFA / Chaos over floating islands
    add('sakura_void', 'Sakura Void Arena', 'Острова над бездной · FFA / Хаос · падение = смерть', 2, 10,
        '#f7c8ff', '#ffd9f0', '#ff6bc8',
        [[0,0,-22],[-20,0,-12],[20,0,-12]], [[0,0,22],[-20,0,12],[20,0,12]],
        [[0,0,-22],[0,0,22],[-24,0,0],[24,0,0],[0,4,0],[-12,2,-12],[12,2,12]],
        [rect(0,-0.5,0,14,1,14,'#ffe4f7'), rect(-20,0,0,10,1,10,'#ffd4f2'), rect(20,0,0,10,1,10,'#ffd4f2'),
         rect(0,0,-22,10,1,10,'#ffd4f2'), rect(0,0,22,10,1,10,'#ffd4f2'),
         rect(-12,2.5,-12,8,0.8,8,'#ffc2ea'), rect(12,2.5,12,8,0.8,8,'#ffc2ea'),
         rect(-12,2.5,12,8,0.8,8,'#ffc2ea'), rect(12,2.5,-12,8,0.8,8,'#ffc2ea'),
         rect(0,5,0,8,0.8,8,'#ffb0e4')],
        [[0,0.1,0,22],[-20,0.1,0,20],[20,0.1,0,20]],
        [[0,0,-8],[0,0,8],[-8,0,0],[8,0,0]],
        flags=[[0,1,-22],[0,1,22]], points=[[0,0,0,7]],
        modes=['ffa', 'chaos', 'launch', 'blitz', 'tdm'])

    # ------------------------------------------------------------------------
    # Kivotos Battlegrounds–style maps (inspired by the Launch Trailer / Gehenna Square)
    # Bright blocky academy squares: symmetric 3-lane layout, team bases, central
    # monument, school wings with glowing windows, banners & low cover.
    # ------------------------------------------------------------------------
    def kbg_map(id, name, subtitle, size, sky, ground, accent, wall, wing, pillars=2, lantern=False):
        hx = size
        hz = int(size * 1.12)
        W, D = hx * 2, hz * 2
        boxes = []
        # Ground + glowing trim
        boxes.append(rect(0, -0.5, 0, W, 1, D, ground))
        boxes.append(rect(0, 0.01, 0, W - 1, 0.06, D - 1, accent, 'decor'))
        # Perimeter academy walls
        boxes.append(rect(0, 1.8, -hz, W, 4.2, 1.2, wall, 'wall'))
        boxes.append(rect(0, 1.8, hz, W, 4.2, 1.2, wall, 'wall'))
        boxes.append(rect(-hx, 1.8, 0, 1.2, 4.2, D, wall, 'wall'))
        boxes.append(rect(hx, 1.8, 0, 1.2, 4.2, D, wall, 'wall'))
        # Wall top neon trim + hanging banners (decor)
        for z in (-hz, hz):
            boxes.append(rect(0, 4.0, z, W - 1, 0.18, 1.35, accent, 'decor'))
        for x in (-hx, hx):
            boxes.append(rect(x, 4.0, 0, 1.35, 0.18, D - 1, accent, 'decor'))
        for bx in (-int(hx * 0.55), 0, int(hx * 0.55)):
            boxes.append(rect(bx, 2.3, -hz + 0.75, 2.4, 3.2, 0.12, accent, 'banner'))
            boxes.append(rect(bx, 2.3, hz - 0.75, 2.4, 3.2, 0.12, accent, 'banner'))

        # Team bases with colored floor pads
        base_z = hz - 5
        for sgn, c in ((-1, '#2c9cff'), (1, '#ff6299')):
            boxes.append(rect(0, 0.45, sgn * base_z, min(18, hx * 1.1), 0.9, 8, wing))
            boxes.append(rect(0, 0.92, sgn * base_z, min(17, hx * 1.05), 0.08, 7, c, 'decor'))
            # Base cover pillars (flanking the spawn pad without blocking it)
            for px in (-min(8, hx * 0.42), min(8, hx * 0.42)):
                boxes.append(rect(px, 2.0, sgn * (base_z - 3.0), 2.2, 3.0, 2.2, wall))
                boxes.append(rect(px, 3.55, sgn * (base_z - 3.0), 2.4, 0.14, 2.4, accent, 'decor'))

        # Central raised Square / fountain / monument (the KBG focal point)
        cs = max(8, int(hx * 0.42))
        boxes.append(rect(0, 1.0, 0, cs, 2.0, cs, wing))
        boxes.append(rect(0, 2.05, 0, cs + 0.4, 0.12, cs + 0.4, accent, 'decor'))
        boxes.append(rect(0, 2.35, 0, 1.0, 0.7, 1.0, '#ffffff', 'decor'))
        # Stepped approaches on 4 sides
        for sgn in (-1, 1):
            boxes.append(rect(0, 0.35, sgn * (cs / 2 + 1.1), cs * 0.45, 0.7, 2.2, ground))
        # Side wings of the monument have ramps rather than steps, so mid-lane stays open
        for sgn in (-1, 1):
            boxes.append(rect(sgn * (cs / 2 + 1.1), 0.25, -cs / 2 - 0.7, 2.2, 0.5, 2.2, ground))
            boxes.append(rect(sgn * (cs / 2 + 1.1), 0.25, cs / 2 + 0.7, 2.2, 0.5, 2.2, ground))

        # Two symmetric school wings with glowing windows
        wing_x = hx - 5.5
        for sgn in (-1, 1):
            boxes.append(rect(sgn * wing_x, 2.8, 0, 7, 5.6, min(18, hz * 0.72), wing))
            boxes.append(rect(sgn * wing_x, 5.65, 0, 7.4, 0.16, min(18, hz * 0.72) + 0.4, accent, 'decor'))
            # Upper balcony
            boxes.append(rect(sgn * (wing_x - sgn * 5.0), 2.6, 0, 3.2, 0.45, min(12, hz * 0.5), ground))
            # Glowing window rows facing center
            for wz in range(-int(min(7, hz * 0.28)), int(min(7, hz * 0.28)) + 1, 3):
                for wy in (2.0, 4.2):
                    boxes.append(rect(sgn * (wing_x - sgn * 3.56), wy, wz, 0.12, 1.15, 1.8, '#9be4ff', 'window'))
            if lantern:
                for lz in (-6, 0, 6):
                    boxes.append(rect(sgn * (wing_x - sgn * 4.0), 3.4, lz, 0.55, 0.8, 0.55, '#ffb36b', 'lantern'))

        # Symmetric low cover along side lanes
        for sgn in (-1, 1):
            for cz in (-int(hz * 0.42), int(hz * 0.42)):
                boxes.append(rect(sgn * int(hx * 0.30), 1.1, cz, 3.4, 2.2, 3.4, wall))
                boxes.append(rect(sgn * int(hx * 0.30), 2.25, cz, 3.6, 0.12, 3.6, accent, 'decor'))
            # Mid-lane barricade
            boxes.append(rect(sgn * int(hx * 0.22), 0.9, sgn * int(hz * 0.26), 4.2, 1.8, 1.6, ground))
            boxes.append(rect(sgn * int(hx * 0.22), 0.9, -sgn * int(hz * 0.26), 4.2, 1.8, 1.6, ground))
        # Gate pillars (colonnade)
        for i in range(pillars):
            pz = int(-hz * 0.3 + i * (hz * 0.6 / max(1, pillars - 1)))
            for sx in (-1, 1):
                boxes.append(rect(sx * int(hx * 0.68), 2.2, pz, 1.3, 4.4, 1.3, '#ffffff'))
                boxes.append(rect(sx * int(hx * 0.68), 4.45, pz, 1.5, 0.16, 1.5, accent, 'decor'))

        spawnsA = [[-4, 0.9, -base_z], [0, 0.9, -base_z], [4, 0.9, -base_z], [-3, 0.9, -base_z + 1.2], [3, 0.9, -base_z + 1.2]]
        spawnsB = [[-4, 0.9, base_z], [0, 0.9, base_z], [4, 0.9, base_z], [-3, 0.9, base_z - 1.2], [3, 0.9, base_z - 1.2]]
        spawnsFfa = [[-int(hx * 0.56), 0, -int(hz * 0.54)], [int(hx * 0.56), 0, -int(hz * 0.54)],
                     [-int(hx * 0.56), 0, int(hz * 0.54)], [int(hx * 0.56), 0, int(hz * 0.54)],
                     [0, 2.1, 4.2], [-int(hx * 0.50), 0, 0], [int(hx * 0.50), 0, 0]]
        pads = [[-int(hx * 0.55), 0, 0, 19], [int(hx * 0.55), 0, 0, 19], [0, 2.1, 0, 21]]
        barrels = [[-int(hx * 0.28), 0, 0], [int(hx * 0.28), 0, 0],
                   [-int(hx * 0.3), 0, -int(hz * 0.35)], [int(hx * 0.3), 0, int(hz * 0.35)],
                   [int(hx * 0.3), 0, -int(hz * 0.35)], [-int(hx * 0.3), 0, int(hz * 0.35)]]
        flags = [[0, 0.9, -base_z], [0, 0.9, base_z]]
        side_z = min(int(hz * 0.55), int(hz * 0.42) + 3)
        points = [[0, 2.1, 0, 6],
                  [-min(6, int(hx * 0.30)), 0, side_z, 5],
                  [min(6, int(hx * 0.30)), 0, -side_z, 5]]
        min_p = 1 if size <= 20 else (3 if size <= 26 else 4)
        max_p = 4 if size <= 20 else (8 if size <= 26 else 10)
        add(id, name, subtitle, min_p, max_p, sky, ground, accent, spawnsA, spawnsB, spawnsFfa,
            boxes, pads, barrels, flags=flags, points=points)

    # ------------------------------------------------------------------------
    # Futuristic cute academy arenas (glass, holo grids, energy bridges, towers)
    # ------------------------------------------------------------------------
    def future_map(id, name, subtitle, size, sky, ground, accent, wall, glass, towers=4):
        hx = size
        hz = int(size * 1.12)
        W, D = hx * 2, hz * 2
        boxes = []
        boxes.append(rect(0, -0.5, 0, W, 1, D, ground))
        # Holographic floor grid (decor only)
        for gx in range(-hx + 5, hx, 7):
            boxes.append(rect(gx, 0.02, 0, 0.09, 0.04, D - 2, accent, 'decor'))
        for gz in range(-hz + 5, hz, 7):
            boxes.append(rect(0, 0.02, gz, W - 2, 0.04, 0.09, accent, 'decor'))
        # Perimeter glass barriers with glowing top rail
        boxes.append(rect(0, 2.0, -hz, W, 4.0, 0.9, wall, 'wall'))
        boxes.append(rect(0, 2.0, hz, W, 4.0, 0.9, wall, 'wall'))
        boxes.append(rect(-hx, 2.0, 0, 0.9, 4.0, D, wall, 'wall'))
        boxes.append(rect(hx, 2.0, 0, 0.9, 4.0, D, wall, 'wall'))
        for z in (-hz, hz):
            boxes.append(rect(0, 4.05, z, W - 1, 0.2, 1.0, accent, 'decor'))
        for x in (-hx, hx):
            boxes.append(rect(x, 4.05, 0, 1.0, 0.2, D - 1, accent, 'decor'))
        for bx in (-int(hx * 0.5), 0, int(hx * 0.5)):
            for z in (-hz + 0.55, hz - 0.55):
                boxes.append(rect(bx, 2.2, z, 3.0, 2.8, 0.12, glass, 'window'))
                boxes.append(rect(bx, 3.7, z, 3.2, 0.16, 0.14, accent, 'decor'))

        # Team bases: glowing landing pads + energy arch frame (decor)
        base_z = hz - 5
        for sgn, c in ((-1, '#2c9cff'), (1, '#ff6299')):
            boxes.append(rect(0, 0.45, sgn * base_z, min(16, hx * 0.95), 0.9, 7, wall))
            boxes.append(rect(0, 0.94, sgn * base_z, min(15, hx * 0.9), 0.08, 6, c, 'decor'))
            for sx in (-1, 1):
                boxes.append(rect(sx * min(8, hx * 0.45), 2.6, sgn * (base_z - 3.2), 0.35, 3.4, 0.35, accent, 'decor'))
            boxes.append(rect(0, 4.3, sgn * (base_z - 3.2), min(16.4, hx * 0.98), 0.3, 0.35, accent, 'decor'))

        # Central holo core: raised dais + floating glowing crystal (decor)
        cs = max(8, int(hx * 0.40))
        boxes.append(rect(0, 0.95, 0, cs, 1.9, cs, glass))
        boxes.append(rect(0, 1.96, 0, cs + 0.5, 0.12, cs + 0.5, accent, 'decor'))
        boxes.append(rect(0, 2.75, 0, 1.4, 1.2, 1.4, '#ffffff', 'window'))
        boxes.append(rect(0, 3.55, 0, 0.7, 0.5, 0.7, accent, 'lantern'))
        for sgn in (-1, 1):
            boxes.append(rect(0, 0.35, sgn * (cs / 2 + 1.1), cs * 0.45, 0.7, 2.2, ground))
        # Two elevated energy bridges on flanks (reachable via jump pads)
        br_x = int(hx * 0.58)
        for sgn in (-1, 1):
            boxes.append(rect(sgn * br_x, 2.1, 0, 3.2, 0.4, min(14, hz * 0.62), glass))
            boxes.append(rect(sgn * br_x, 2.35, 0, 3.4, 0.1, min(14, hz * 0.62), accent, 'decor'))

        # Corner glass towers with roof platforms
        for i in range(towers):
            tx = (-1 if i % 2 == 0 else 1) * int(hx * 0.76)
            tz = (-1 if i < 2 else 1) * int(hz * 0.62)
            boxes.append(rect(tx, 2.4, tz, 4.4, 4.8, 4.4, wall))
            boxes.append(rect(tx, 4.85, tz, 4.8, 0.14, 4.8, accent, 'decor'))
            for wy in (1.6, 3.4):
                boxes.append(rect(tx - (1 if tx > 0 else -1) * 2.22, wy, tz, 0.12, 1.2, 3.4, glass, 'window'))
            boxes.append(rect(tx - (1 if tx > 0 else -1) * 2.4, 2.1, tz, 0.14, 2.6, 0.14, accent, 'decor'))

        # Low futuristic cover pods
        for sgn in (-1, 1):
            for cz in (-int(hz * 0.42), int(hz * 0.42)):
                boxes.append(rect(sgn * int(hx * 0.30), 0.9, cz, 3.0, 1.8, 2.2, wall))
                boxes.append(rect(sgn * int(hx * 0.30), 1.85, cz, 3.2, 0.12, 2.4, accent, 'decor'))
            boxes.append(rect(sgn * int(hx * 0.24), 0.75, sgn * int(hz * 0.26), 3.6, 1.5, 1.2, glass))
            boxes.append(rect(sgn * int(hx * 0.24), 0.75, -sgn * int(hz * 0.26), 3.6, 1.5, 1.2, glass))

        spawnsA = [[-4, 0.9, -base_z], [0, 0.9, -base_z], [4, 0.9, -base_z], [-3, 0.9, -base_z + 1.2], [3, 0.9, -base_z + 1.2]]
        spawnsB = [[-4, 0.9, base_z], [0, 0.9, base_z], [4, 0.9, base_z], [-3, 0.9, base_z - 1.2], [3, 0.9, base_z - 1.2]]
        spawnsFfa = [[-int(hx * 0.52), 0, -int(hz * 0.52)], [int(hx * 0.52), 0, -int(hz * 0.52)],
                     [-int(hx * 0.52), 0, int(hz * 0.52)], [int(hx * 0.52), 0, int(hz * 0.52)],
                     [0, 2.0, 4.0], [0, 2.0, -4.0]]
        pads = [[-br_x, 0, 0, 22], [br_x, 0, 0, 22], [0, 0, 0, 20]]
        barrels = [[-int(hx * 0.26), 0, 0], [int(hx * 0.26), 0, 0],
                   [-int(hx * 0.28), 0, -int(hz * 0.34)], [int(hx * 0.28), 0, int(hz * 0.34)],
                   [int(hx * 0.28), 0, -int(hz * 0.34)], [-int(hx * 0.28), 0, int(hz * 0.34)]]
        flags = [[0, 0.9, -base_z], [0, 0.9, base_z]]
        points = [[0, 2.0, 0, 6],
                  [-min(6, int(hx * 0.28)), 0, min(int(hz * 0.55), int(hz * 0.42) + 3), 5],
                  [min(6, int(hx * 0.28)), 0, -min(int(hz * 0.55), int(hz * 0.42) + 3), 5]]
        min_p = 1 if size <= 18 else (3 if size <= 24 else 4)
        max_p = 4 if size <= 18 else (8 if size <= 24 else 10)
        add(id, name, subtitle, min_p, max_p, sky, ground, accent, spawnsA, spawnsB, spawnsFfa,
            boxes, pads, barrels, flags=flags, points=points)

    future_map('millennium_lab', 'Millennium Hyper Lab',
               'Футуристичная лаборатория Миллениума · голограммы и стекло · 4v4–5v5',
               30, '#b8e8ff', '#eaf7ff', '#45e3ff', '#213a5c', '#9ce8ff')
    future_map('arisu_skyforge', 'Arisu Skyforge',
               'Небесная кузница Арис · лазерные пилоны и мосты · 4v4–5v5',
               30, '#a6dcff', '#f2edff', '#ff82d8', '#2c2a5a', '#d7c8ff')
    future_map('kivotos_orbital', 'Kivotos Orbital Ring',
               'Орбитальное кольцо Кивотоса · панорама звёзд · 4v4–5v5',
               32, '#8cc8ff', '#e5f2ff', '#66d0ff', '#182d55', '#a6e4ff')
    future_map('neon_hyperloop', 'Neon Hyperloop',
               'Неоновый гиперлуп · скоростные мосты для распрыжки · 3v3–4v4',
               24, '#b4e4ff', '#e9f4ff', '#37e6c8', '#1c3552', '#9defff')
    future_map('trinity_skygarden', 'Trinity Sky Garden',
               'Небесный сад Тринити · парящие арки и свет · 3v3–4v4',
               24, '#dce8ff', '#f7f2ff', '#b39bff', '#3b3570', '#d8ccff')
    future_map('gehenna_circuit', 'Gehenna Circuit',
               'Кибер-арена Геенны · красный неон и турнирные вышки · 4v4–5v5',
               30, '#ffd6e0', '#f7e9ec', '#ff5c8a', '#35223c', '#ffb8d0')
    future_map('schale_hangar', 'SCHALE Sky Hangar',
               'Ангар ШАЛЕ · энергетические рампы и панели · 3v3–4v4',
               24, '#bfe6ff', '#e8f2fb', '#63b4ff', '#233e64', '#b0dbff')
    future_map('holo_nexus', 'Holo Nexus',
               'Голографический Нексус · компактная арена для 1v1–2v2',
               18, '#c4efff', '#eefbff', '#5ce1ff', '#1f3c62', '#a7eeff', towers=2)

    kbg_map('gehenna_square', 'Gehenna Square', 'Карта из Launch Trailer · площадь Геенны · 4v4–5v5',
            32, '#a9d8ff', '#f4e6e6', '#ff5c7c', '#23314f', '#e8d4d6', pillars=3)
    kbg_map('trinity_courtyard', 'Trinity Courtyard', 'Двор Тринити · белые арки и розовый сад · 4v4–5v5',
            32, '#d8e4ff', '#f3f0ff', '#a58bff', '#3a3566', '#eae6ff', pillars=4)
    kbg_map('millennium_arcade', 'Millennium Game Dev Room', 'Комната разрабов Миллениума · неон и мониторы · 3v3–4v4',
            26, '#9fd6ff', '#e4f0ff', '#3ee0ff', '#1b2a4a', '#d6e8ff', pillars=2)
    kbg_map('abydos_schoolyard', 'Abydos Schoolyard', 'Школьный двор Абидоса · контейнеры и песок · 3v3–4v4',
            26, '#ffe2b8', '#f0e0c8', '#ffb45c', '#4a3d38', '#e8d4b8', pillars=2)
    kbg_map('du_crossing', 'D.U. Downtown Crossing', 'Перекрёсток D.U. · городские витрины · 4v4–5v5',
            32, '#a8d6ff', '#e6ecf4', '#4ec8ff', '#24395c', '#dfe8f4', pillars=3)
    kbg_map('schale_rooftop', 'SCHALE Rooftop', 'Крыша ШАЛЕ · вертолётная площадка · 1v1–2v2',
            20, '#b8e4ff', '#eaf4ff', '#57c6ff', '#243f66', '#dbeaff', pillars=2)
    kbg_map('hyakkiyako_street', 'Hyakkiyako Festival Street', 'Фестивальная улица Хяккияко · фонари · 3v3–4v4',
            26, '#ffcfb0', '#f8e8dc', '#ff8c5a', '#4a2638', '#f2dccf', pillars=3, lantern=True)
    kbg_map('sanctum_plaza', 'Sanctum Tower Plaza', 'Площадь Башни Святилища · парадный бой · 5v5',
            34, '#c4e2ff', '#edf5ff', '#63b8ff', '#1f3560', '#e2edff', pillars=4)
    return maps

# ----------------------------------------------------------------------------
# Modes & Team Formats
# ----------------------------------------------------------------------------
MODES = [
    dict(id='tdm', name='Сражение до очков', subtitle='Team Deathmatch · первая команда до лимита', icon='⚔',
         teamBased=True, defaultScore=30, defaultTime=420, desc='Классический командный бой. Убийства приносят очки, взрывы отбрасывают врагов и тебя.'),
    dict(id='ffa', name='Каждый за себя', subtitle='Free For All · каждый сам за себя', icon='★',
         teamBased=False, defaultScore=20, defaultTime=360, desc='Все против всех. Очки за убийства, бонусы за серии и падения в бездну.'),
    dict(id='control', name='Захват точки', subtitle='Control Point · удерживай зону', icon='◎',
         teamBased=True, defaultScore=100, defaultTime=420, desc='Захватывай светящуюся точку и удерживай её — очки капают за каждый секунды контроля.'),
    dict(id='ctf', name='Захват флага', subtitle='Capture The Flag · принеси флаг домой', icon='⚑',
         teamBased=True, defaultScore=3, defaultTime=480, desc='Подбери флаг соперника и доставь на свою базу. Флаг можно вернуть, коснувшись своего.'),
    dict(id='training', name='Тренировка', subtitle='Боты · бесконечные патроны · полигон', icon='◈',
         teamBased=False, defaultScore=0, defaultTime=0, desc='Бесконечные патроны и способности, настраиваемые боты, счётчик урона и телепорт на спавн.'),
    dict(id='blitz', name='Блиц-раунды', subtitle='Elimination Blitz · раунд до полного истребления', icon='⚡',
         teamBased=True, defaultScore=3, defaultTime=120, desc='Раунд заканчивается, когда выбита вся команда. 3 победы в раундах.跳跃 и взрывы разрешены.'),
    dict(id='chaos', name='Перегрузка', subtitle='Chaos Overload · случайные мутации', icon='☄',
         teamBased=False, defaultScore=25, defaultTime=300, desc='Каждые 20 секунд на арену падает случайная мутация: низкая гравитация, x2 отброс, турбо-перезарядка, внезапная смерть.'),
    dict(id='launch', name='Ракетная арена', subtitle='Launch Derby · сбрасывай врагов взрывами', icon='🚀',
         teamBased=False, defaultScore=15, defaultTime=300, desc='Только взрывное оружие, отброс x2. Очки за убийства и за то, что выкинул соперника за край карты.'),
    dict(id='boss', name='Битва с боссами', subtitle='Decagrammaton Raid · выбери босса и сложность', icon='👑',
         teamBased=False, defaultScore=100, defaultTime=600, desc='Сразься с любым боссом Decagrammaton, тройкой Ein/Sof/Ohr или секретным двойным боссом Arisu [Armored] + Tendou Kei. Множитель очков растёт со сложностью.'),
    dict(id='bossrush', name='Боссраш', subtitle='Все боссы Decagrammaton подряд', icon='🔥',
         teamBased=False, defaultScore=1000, defaultTime=1800, desc='Бесконечная цепочка всех 11 боссов Decagrammaton, затем Ein/Sof/Ohr и секретный двойной босс. Суммарный счёт умножается на выбранную сложность.'),
]

FORMATS = [
    dict(id='1v1', name='1 на 1', teams=2, perTeam=1, max=2, size='duel'),
    dict(id='1v1v1', name='1 на 1 на 1', teams=3, perTeam=1, max=3, size='duel'),
    dict(id='1v1v1v1', name='1 на 1 на 1 на 1', teams=4, perTeam=1, max=4, size='duel'),
    dict(id='2v2', name='2 на 2', teams=2, perTeam=2, max=4, size='small'),
    dict(id='3v3', name='3 на 3', teams=2, perTeam=3, max=6, size='medium'),
    dict(id='4v4', name='4 на 4', teams=2, perTeam=4, max=8, size='medium'),
    dict(id='5v5', name='5 на 5', teams=2, perTeam=5, max=10, size='large'),
    dict(id='ffa', name='Все против всех', teams=0, perTeam=1, max=10, size='any'),
    dict(id='training', name='Тренировка', teams=0, perTeam=1, max=1, size='any'),
]

VOICES = {}
for vk, lines in VOICE_LINES.items():
    VOICES[vk] = [dict(name=n, jp=jp, en=en, url=wiki_ogg_url('%s_%s.ogg' % (vk.replace(' ', '_'), n))) for n, jp, en in lines]

catalog = dict(
    version='1.0.0',
    title='ARCHIVE STRIKE',
    subtitle='Kivotos Hyper-Shooter',
    game_url='https://github.com/nahidacosplay2/Archive-Strike',
    modelRoot='BlueArchiveModels-main/',
    bundledVoice='Arisu_(Battle)_Gachaget.ogg',
    voices=VOICES,
    voiceResolver=dict(
        wikiAudioBase='https://bluearchive.wiki/wiki/',
        cdnBase='https://static.wikitide.net/bluearchivewiki/',
        note=' voices resolved from bluearchive.wiki audio pages via MD5-sharded static.wikitide.net ogg links; free non-commercial fan game'),
    skins=[], characters=[], maps=build_maps(), modes=MODES, formats=FORMATS,
    difficulties=DIFFICULTIES, bossFights=BOSS_FIGHTS,
    physics=dict(
        gravity=22.0, groundAccel=95.0, airAccel=42.0, maxGroundSpeed=9.0, maxBhopSpeed=17.5,
        friction=6.0, airFriction=0.02, jumpSpeed=7.6, bhopWindow=0.14, dashSpeed=20.0,
        dashDuration=0.18, explosionRadius=7.0, explosionImpulse=13.0, explosionDamage=55.0,
        playerRadius=0.42, playerHeight=1.65, eyeHeight=1.48,
    ),
)

skins, characters, files = build_skins()
catalog['skins'] = skins
catalog['characters'] = characters
catalog['stats'] = dict(models=len(files), characters=len(characters), skins=len(skins), maps=len(catalog['maps']),
                        modes=len(MODES), formats=len(FORMATS), bossFights=len(BOSS_FIGHTS),
                        difficulties=len(DIFFICULTIES),
                        bossModels=len(glob.glob(os.path.join(ROOT, 'GeneratedBosses', '*.glb'))))

for out in ['shared/catalog.json', 'web/public/catalog.json']:
    p = os.path.join(ROOT, out)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, 'w', encoding='utf-8') as f:
        json.dump(catalog, f, ensure_ascii=False, separators=(',', ':'))

# Unity C# generated static catalog (no JSON dependency at runtime)
def cs_str(s):
    return '"' + str(s).replace('\\', '\\\\').replace('"', '\\"') + '"'

def cs_arr(items):
    return 'new string[] { ' + ', '.join(cs_str(x) for x in items) + ' }'

lines = [
    '// AUTO-GENERATED by tools/generate_catalog.py — do not edit by hand.',
    'using System;',
    'namespace ArchiveStrike.Data {',
    '    public static class GeneratedCatalog {',
    '        public const int ModelCount = %d;' % len(skins),
    '        public static readonly string[] ModelFiles = new string[] {',
]
for s in skins:
    lines.append('            %s, // %s' % (cs_str(s['file']), s['id']))
lines += ['        };', '', '        public static readonly SkinEntry[] Skins = new SkinEntry[] {']
for s in skins:
    perks = ', '.join(cs_str(p) for p in s['perks'])
    fields = [
        cs_str(s['id']), cs_str(s['file']), cs_str(s['character']), cs_str(s['style']),
        cs_str(s['display']), cs_str(s['role']), cs_str(s['tier']), cs_str(s['color']),
        str(s['hp']) + 'f', '%.2ff' % s['speed'], '%.2ff' % s['jump'], '%.1ff' % s['damage'],
        cs_str(s['fire']), cs_str(s['weapon']), '%.3ff' % s['rate'], '%.4ff' % s['spread'],
        str(s['mag']), '%.2ff' % s['reload'], str(s['pellets']), '%.1ff' % s['projectileSpeed'],
        cs_str(s['ability']), cs_str(s['abilityDesc']), cs_str(s['secondary']),
        cs_str(s['ex']), cs_str(s['exDesc']), cs_str(s['voiceKey']),
        'true' if s['flight'] else 'false', '%.2ff' % s['knockback'],
        'new string[] { ' + perks + ' }', cs_str(s['modelPath']),
    ]
    lines.append('            new SkinEntry(' + ', '.join(fields) + '), // ' + s['file'])
lines += ['        };', '', '        public static SkinEntry FindSkin(string fileName) {',
          '            foreach (var s in Skins) if (s.File == fileName) return s;',
          '            return Skins[0];', '        }', '    }', '}']
unity_data = os.path.join(ROOT, 'UnityProject/Assets/Scripts/Data/GeneratedCatalog.cs')
os.makedirs(os.path.dirname(unity_data), exist_ok=True)
with open(unity_data, 'w', encoding='utf-8') as f:
    f.write('\n'.join(lines) + '\n')

# ---- Generated maps / modes / formats / voices / physics for Unity ----
def cs_f(v):
    return ('%.4ff' % float(v)).replace('ff', 'f') if abs(float(v)) > 1e-6 else '0f'

def cs_float_arr(arr):
    return 'new float[] { ' + ', '.join(cs_f(x) for x in arr) + ' }'

def cs_float_grid(grid):
    return 'new float[][] { ' + ', '.join(cs_float_arr(a) for a in grid) + ' }'

def cs_box(b):
    return 'new MapBox(%s, %s, %s, %s, %s, %s, %s, %s)' % (
        cs_f(b['x']), cs_f(b['y']), cs_f(b['z']), cs_f(b['w']), cs_f(b['h']), cs_f(b['d']),
        cs_str(b.get('color') or '#dcecff'), cs_str(b.get('kind') or 'platform'),
    )

content_lines = [
    '// AUTO-GENERATED by tools/generate_catalog.py — do not edit by hand.',
    'using System;',
    'namespace ArchiveStrike.Data {',
    '    public static class GeneratedContent {',
    '        public static readonly MapDef[] Maps = new MapDef[] {',
]
for m in catalog['maps']:
    content_lines.append('            new MapDef(%s, %s, %s, %s, %s, %s, %d, %d, %s, %s, %s, new MapBox[] { %s }, %s, %s, %s, %s),' % (
        cs_str(m['id']), cs_str(m['name']), cs_str(m['subtitle']),
        cs_str(m['sky']), cs_str(m['ground']), cs_str(m['accent']),
        m['minPlayers'], m['maxPlayers'],
        cs_float_grid(m['spawns']['teamA']), cs_float_grid(m['spawns']['teamB']), cs_float_grid(m['spawns']['ffa']),
        ', '.join(cs_box(b) for b in m['boxes']),
        cs_float_grid(m['jumpPads']), cs_float_grid(m['barrels']), cs_float_grid(m['flags']), cs_float_grid(m['controlPoints']),
    ))
content_lines += ['        };', '', '        public static readonly ModeDef[] Modes = new ModeDef[] {']
for mo in catalog['modes']:
    content_lines.append('            new ModeDef(%s, %s, %s, %s, %s, %s, %d, %d),' % (
        cs_str(mo['id']), cs_str(mo['name']), cs_str(mo['subtitle']), cs_str(mo['icon']), cs_str(mo['desc']),
        'true' if mo['teamBased'] else 'false', mo['defaultScore'], mo['defaultTime'],
    ))
content_lines += ['        };', '', '        public static readonly DifficultyDef[] Difficulties = new DifficultyDef[] {']
for d in DIFFICULTIES:
    content_lines.append('            new DifficultyDef(%s, %s, %s, %sf, %sf, %sf, %sf),' % (
        cs_str(d['id']), cs_str(d['name']), cs_str(d['color']),
        cs_f(d['mult']), cs_f(d['hp']), cs_f(d['dmg']), cs_f(d['rate']),
    ))
content_lines += ['        };', '', '        public static readonly BossFightDef[] BossFights = new BossFightDef[] {']


def cs_boss_unit(u):
    return 'new BossUnitDef(%s, %s, %s, %s, %s, %sf, %sf, %sf, %sf, %sf, %s, %sf, new string[] { %s })' % (
        cs_str(u['name']), cs_str(u['file']), cs_str(u['role']), cs_str(u['weapon']), cs_str(u['color']),
        cs_f(u['hp']), cs_f(u['damage']), cs_f(u['rate']), cs_f(u['speed']), cs_f(u['scale']),
        'true' if u['flight'] else 'false', cs_f(u['phase2At']),
        ', '.join(cs_str(x) for x in u['attacks']),
    )


for bf in BOSS_FIGHTS:
    p2 = cs_boss_unit(bf['phase2Boss']) if bf.get('phase2Boss') else 'null'
    content_lines.append('            new BossFightDef(%s, %s, %s, %s, %s, %s, %d, %s, new BossUnitDef[] { %s }, %s, %sf),' % (
        cs_str(bf['id']), cs_str(bf['name']), cs_str(bf['subtitle']), cs_str(bf['lore']),
        cs_str(bf['color']), cs_str(bf['accent']), bf['score'], 'true' if bf['secret'] else 'false',
        ', '.join(cs_boss_unit(u) for u in bf['bosses']), p2, cs_f(bf.get('phase2At', 0.5)),
    ))
content_lines += ['        };', '', '        public static readonly FormatDef[] Formats = new FormatDef[] {']
for fm in catalog['formats']:
    content_lines.append('            new FormatDef(%s, %s, %d, %d, %d, %s),' % (
        cs_str(fm['id']), cs_str(fm['name']), fm['teams'], fm['perTeam'], fm['max'], cs_str(fm['size']),
    ))
content_lines += ['        };', '', '        public static readonly VoiceLine[] Voices = new VoiceLine[] {']
for vk, lines in catalog['voices'].items():
    for ln in lines:
        content_lines.append('            new VoiceLine(%s, %s, %s, %s, %s),' % (
            cs_str(vk), cs_str(ln['name']), cs_str(ln['jp']), cs_str(ln['en']), cs_str(ln['url']),
        ))
content_lines += ['        };', '', '        public const int CharacterCount = %d;' % len(characters), '        public const float Gravity = 22f;',
                  '        public const float GroundAccel = 95f;', '        public const float AirAccel = 42f;',
                  '        public const float MaxGroundSpeed = 9f;', '        public const float MaxBhopSpeed = 17.5f;',
                  '        public const float Friction = 6f;', '        public const float AirFriction = 0.02f;',
                  '        public const float JumpSpeed = 7.6f;', '        public const float BhopWindow = 0.14f;',
                  '        public const float DashSpeed = 20f;', '        public const float ExplosionRadius = 7f;',
                  '        public const float ExplosionImpulse = 13f;', '        public const float ExplosionDamage = 55f;',
                  '        public const float PlayerRadius = 0.42f;', '        public const float PlayerHeight = 1.65f;',
                  '        public const float EyeHeight = 1.48f;', '        public const string BundledVoice = "Arisu_(Battle)_Gachaget.ogg";',
                  '        public static MapDef FindMap(string id) { foreach (var m in Maps) if (m.Id == id) return m; return Maps[0]; }',
                  '        public static ModeDef FindMode(string id) { foreach (var m in Modes) if (m.Id == id) return m; return Modes[0]; }',
                  '        public static DifficultyDef FindDifficulty(string id) { foreach (var d in Difficulties) if (d.Id == id) return d; return Difficulties[0]; }',
                  '        public static BossFightDef FindBoss(string id) { foreach (var b in BossFights) if (b.Id == id) return b; return BossFights[0]; }',
                  '        public static FormatDef FindFormat(string id) { foreach (var f in Formats) if (f.Id == id) return f; return Formats[3]; }',
                  '    }', '}']
content_path = os.path.join(ROOT, 'UnityProject/Assets/Scripts/Data/GeneratedContent.cs')
os.makedirs(os.path.dirname(content_path), exist_ok=True)
with open(content_path, 'w', encoding='utf-8') as f:
    f.write('\n'.join(content_lines) + '\n')

print('Generated catalog: %d models, %d characters, %d maps, %d modes' % (len(skins), len(characters), len(catalog['maps']), len(MODES)))
print('Sizes: catalog.json = %.1f KB, GeneratedCatalog.cs = %.1f KB' % (
    os.path.getsize(os.path.join(ROOT, 'shared/catalog.json')) / 1024,
    os.path.getsize(unity_data) / 1024))

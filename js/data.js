// Archive Strike — данные персонажей, карт и режимов
export const TEAM_COLORS = [0x2f7bff, 0xff4d6d, 0xffb020, 0x37d67a, 0xb46bff, 0xff8c42, 0x2fd4d4, 0xff6bd5, 0x9be15d, 0x5d8bff];
export const TEAM_CSS = ['#2f7bff', '#ff4d6d', '#ffb020', '#37d67a', '#b46bff', '#ff8c42', '#2fd4d4', '#ff6bd5', '#9be15d', '#5d8bff'];

export const CHARACTERS = [
 {
  id:'arisu_armed', base:'Тэндо Арису', costume:'Armed · Battle', title:'Герой Света',
  model:'Arisu (Battle).glb', hair:0xbfe6ff, outfit:0xf4f8ff, accent:0x2f7bff, halo:0x6fd3ff, skin:0xffdcc4, accessory:'cannons',
  hp:140, speed:0.92, diff:3, role:'Лазер · Полёт',
  weapon:{name:'AURORA-9 «Герой»', kind:'hitscan', dmg:24, rof:5.5, mag:40, reload:1.7, spread:0.010, pellets:1, pierce:true, auto:true, range:140, tracer:0x6fd3ff, tracerW:0.11, kick:0.010, chargeTime:0},
  ability:{name:'Реактивные крылья', type:'flight', cd:9, desc:'Включить полёт на 6 сек. Space — вверх, C — вниз'},
  ult:{name:'HERO OF LIGHT', type:'laser', desc:'Огроменный луч света: прошивает всех насквозь 3 сек'},
  passive:'В полёте ускорение выше, взрывы почти не отталкивают',
  desc:'Бронированный экзоскостюм с плечевыми лазерными пушками. Летает и плавит врагов гигантским лучом. Медленно, зато честно (нет).',
 },
 {
  id:'arisu_maid', base:'Тэндо Арису', costume:'Maid', title:'Горничная-разрушитель',
  model:'Arisu (Maid).glb', hair:0xbfe6ff, outfit:0x39415e, accent:0xffffff, halo:0x9fd8ff, skin:0xffdcc4, accessory:'maid',
  hp:100, speed:1.06, diff:2, role:'Дробовик · Хил',
  weapon:{name:'Tea Shotgun «Чаепитие»', kind:'hitscan', dmg:13, rof:1.4, mag:6, reload:1.8, spread:0.075, pellets:8, pierce:false, auto:false, range:45, tracer:0xffd166, tracerW:0.05, kick:0.045, chargeTime:0},
  ability:{name:'Cake Rush', type:'dash_heal', cd:8, desc:'Рывок вперёд и +35 HP с тортиком'},
  ult:{name:'TEA PARTY', type:'barrage', desc:'Веер взрывных чашечек по площади перед собой'},
  passive:'Бег по «горничному паркету» — чуть быстрее на земле',
  desc:'Милая горничная с дробовиком. Кормит врагов свинцом и тортиком (в лицо).',
 },
 {
  id:'arisu', base:'Тэндо Арису', costume:'Обычная', title:'Геймер Millennium',
  model:'Arisu.glb', hair:0xbfe6ff, outfit:0xffffff, accent:0xff7ac8, halo:0xffa8dd, skin:0xffdcc4, accessory:'antenna',
  hp:100, speed:1.02, diff:3, role:'Рейлган · Блинк',
  weapon:{name:'Pink Railgun MK-II', kind:'hitscan', dmg:34, rof:2.2, mag:30, reload:1.4, spread:0.004, pellets:1, pierce:true, auto:true, range:160, tracer:0xff7ac8, tracerW:0.08, kick:0.014, chargeTime:0},
  ability:{name:'Blink Step', type:'blink', cd:6, desc:'Телепорт на 9 метров вперёд'},
  ult:{name:'SUPERCHARGE', type:'railburst', desc:'5 секунд мега-рейлган: урон ×3 и пробитие сквозь стены на короткой дистанции — шутка, сквозь врагов'},
  passive:'Траектория полёта после блинка сохраняет скорость',
  desc:'Легендарный рейлган Арису одним выстрелом чистит линию. Блинк + распрыжка = смерть для campers.',
 },
 {
  id:'hoshino_battle', base:'Хосино', costume:'Battle', title:'Щит Абидоса',
  model:'Hoshino (Battle).glb', hair:0xf2a65a, outfit:0x3b4a63, accent:0xffb020, halo:0xffcf6b, skin:0xffd9b8, accessory:'shield',
  hp:180, speed:0.90, diff:1, role:'Танк · Щит',
  weapon:{name:'Scatter Authority', kind:'hitscan', dmg:16, rof:1.8, mag:5, reload:2.0, spread:0.06, pellets:6, pierce:false, auto:false, range:40, tracer:0xffb020, tracerW:0.06, kick:0.05, chargeTime:0},
  ability:{name:'Aegis Barrier', type:'shield', cd:10, desc:'Энергетический щит 160 HP на 4 сек'},
  ult:{name:'THRILL RUSH', type:'buff', desc:'Неуязвимость, скорость и урон ×1.6 на 6 сек. ВАЙБ!'},
  passive:'Входящие взрывы режут на 30%',
  desc:'Самый живучий танк в игре. Стоит в дверях — и двери закрыты. Навсегда.',
 },
 {
  id:'hoshino_swim', base:'Хосино', costume:'Swimsuit', title:'Летний азарт',
  model:'Hoshino (Swimsuit).glb', hair:0xf2a65a, outfit:0x2fd4d4, accent:0xffffff, halo:0x8ef2ff, skin:0xffd9b8, accessory:'',
  hp:110, speed:1.13, diff:2, role:'SMG · Волна',
  weapon:{name:'Water Hose SMG', kind:'hitscan', dmg:10, rof:11, mag:45, reload:1.6, spread:0.03, pellets:1, pierce:false, auto:true, range:80, tracer:0x5fe8ff, tracerW:0.045, kick:0.006, chargeTime:0, push:2.2},
  ability:{name:'Splash Dash', type:'splashdash', cd:6, desc:'Рывок вверх-вперёд — идеальный старт распрыжки'},
  ult:{name:'BIG WAVE', type:'wave', desc:'Конус воды: огромный урон и отброс всех перед собой'},
  passive:'Отдача воды разгоняет при стрельбе в пол (да, работает)' ,
  desc:'Поливает врагов водой быстрее, чем они успевают жаловаться. Ультимейт смывает команды с карт.',
 },
 {
  id:'shiroko', base:'Сироко', costume:'Обычная', title:'Волчата леса',
  model:'Shiroko.glb', hair:0xd8dee8, outfit:0x4a5568, accent:0x37d67a, halo:0xaac4de, skin:0xffe3cf, accessory:'wolfears',
  hp:95, speed:1.18, diff:2, role:'SMG · Скорость',
  weapon:{name:'WHITE FANG SMG', kind:'hitscan', dmg:11, rof:12, mag:50, reload:1.5, spread:0.022, pellets:1, pierce:false, auto:true, range:90, tracer:0xdfeaff, tracerW:0.04, kick:0.005, chargeTime:0},
  ability:{name:'Wolf Dash', type:'tripledash', cd:7, desc:'3 заряда рывка — король распрыжки'},
  ult:{name:'BIKE IMPACT', type:'meteor', desc:'Метеорный рывок: взрыв в точке приземления'},
  passive:'Скорость распрыжки сохраняется дольше всех',
  desc:'Самая быстрая в игре. Пока ты целишься — Сироко уже за твоей спиной три раза.',
 },
 {
  id:'shiroko_terror', base:'Сироко', costume:'＊Terror', title:'Чёрная волчица',
  model:'Shiroko＊Terror.glb', hair:0x8b93a5, outfit:0x1c1f26, accent:0xb46bff, halo:0xb46bff, skin:0xf2d5c8, accessory:'wolfears',
  hp:115, speed:1.08, diff:3, role:'Автомат · Тьма',
  weapon:{name:'BLACKOUT AR', kind:'hitscan', dmg:17, rof:8, mag:35, reload:1.6, spread:0.016, pellets:1, pierce:false, auto:true, range:110, tracer:0xb46bff, tracerW:0.055, kick:0.009, chargeTime:0},
  ability:{name:'Shadow Step', type:'shadowstep', cd:9, desc:'Блинк за спину ближайшего врага'},
  ult:{name:'DARK DEN', type:'blackout', desc:'Сфера тьмы вокруг: замедление и урон врагам 5 сек'},
  passive:'В тени (пока стоишь) реген 3 HP/сек',
  desc:'Тёмная версия Сироко. Блинк за спину + пулемёт = плохой день для снайперов.',
 },
 {
  id:'yuuka', base:'Хаясе Юука', costume:'Обычная', title:'Казначей Millennium',
  model:'Yuuka.glb', hair:0x5a4a8a, outfit:0x2f3a67, accent:0x7fd4ff, halo:0x9db8ff, skin:0xffe0cc,
  hp:105, speed:1.0, diff:3, role:'Снайпер · Дрон',
  weapon:{name:'Calc Sniper «Формула»', kind:'hitscan', dmg:30, rof:1.1, mag:12, reload:1.8, spread:0.001, pellets:1, pierce:true, auto:false, range:200, tracer:0x7fd4ff, tracerW:0.06, kick:0.035, chargeTime:0.55},
  ability:{name:'Sentry Drone', type:'turret', cd:14, desc:'Турель-дрон на 12 сек прикрывает позицию'},
  ult:{name:'MATH DOMAIN', type:'domain', desc:'Щиты союзникам и замедление врагов вокруг 6 сек'},
  passive:'Заряженный выстрел не теряет урон на дистанции',
  desc:'Считает всё: углы, урон, твою смерть за 3 секунды до выстрела. Дрон — её маленький помощник.',
 },
 {
  id:'yuuka_sport', base:'Хаясе Юука', costume:'Sportswear', title:'Теннисная гроза',
  model:'Yuuka (Sportswear).glb', hair:0x5a4a8a, outfit:0xe8f4ff, accent:0xff4d6d, halo:0x9db8ff, skin:0xffe0cc, accessory:'',
  hp:100, speed:1.14, diff:3, role:'Гранаты · Джамп',
  weapon:{name:'Tennis Launcher', kind:'projectile', projType:'grenade', dmg:55, rof:1.6, mag:6, reload:2.0, spread:0.01, pellets:1, pierce:false, auto:false, range:90, tracer:0xffd166, tracerW:0.09, kick:0.03, chargeTime:0, projSpeed:34, blast:4.2, bounce:2},
  ability:{name:'Super Jump', type:'superjump', cd:6, desc:'Подброс + рывок. Rocket-jump без урона!'},
  ult:{name:'VOLLEY STORM', type:'volley', desc:'Шквал из 7 взрывных мячей веером'},
  passive:'Свои гранаты отталкивают сильнее: буст по вертикали',
  desc:'Кидает взрывные мячи и прыгает до небес. Гранатомёт = двойной прыжок для бедных.',
 },
 {
  id:'mika', base:'Мисономика · Мика', costume:'Обычная', title:'Крылья суда',
  model:'Mika.glb', hair:0xff9ecd, outfit:0xffffff, accent:0xffb6d5, halo:0xffd1e8, skin:0xffe3d3, accessory:'wings',
  hp:115, speed:1.02, diff:2, role:'Болты · Глайд',
  weapon:{name:'Holy Arbalest', kind:'projectile', projType:'bolt', dmg:38, rof:2.6, mag:10, reload:1.7, spread:0.004, pellets:1, pierce:false, auto:true, range:130, tracer:0xff9ecd, tracerW:0.07, kick:0.016, chargeTime:0, projSpeed:75, blast:3.0, bounce:0},
  ability:{name:'Feather Glide', type:'glide', cd:8, desc:'Планирование 4 сек: медленное падение, полный контроль'},
  ult:{name:'JUDGMENT', type:'judgment', desc:'4 луча суда бьют по ближайшим врагам с неба'},
  passive:'Снижение урона от падения нет — и не надо, она летает',
  desc:'Стреляет световыми болтами и парит над полем боя как ангел с арбалетом.',
 },
 {
  id:'mika_swim', base:'Мика', costume:'Swimsuit', title:'Летняя святая',
  model:'Mika (Swimsuit).glb', hair:0xff9ecd, outfit:0xff8fb3, accent:0xffffff, halo:0xffd1e8, skin:0xffe3d3, accessory:'wings',
  hp:100, speed:1.12, diff:2, role:'SMG · Поддержка',
  weapon:{name:'Summer Sidewinder', kind:'hitscan', dmg:12, rof:10, mag:48, reload:1.5, spread:0.026, pellets:1, pierce:false, auto:true, range:85, tracer:0xffb6d5, tracerW:0.045, kick:0.006, chargeTime:0},
  ability:{name:'Feather Rush', type:'featherdash', cd:7, desc:'Двойной рывок и +20 HP перьями'},
  ult:{name:'BEACH BLESSING', type:'healnova', desc:'Исцелить союзников и ускорить команду на 5 сек'},
  passive:'Лёгкий реген вне боя 2 HP/сек',
  desc:'Самая дружелюбная убийца на пляже. Лечит своих — и топит чужих из SMG.',
 },
 {
  id:'hina', base:'Голубь Хина · Hina', costume:'Обычная', title:'Артиллерия Гэхэнны',
  model:'Hina.glb', hair:0xe8ecf4, outfit:0x23272f, accent:0xff4d6d, halo:0xcfd8ea, skin:0xfbe7da, accessory:'',
  hp:95, speed:0.98, diff:3, role:'Артиллерия · Рокет-джамп',
  weapon:{name:'Howitzer «Привет»', kind:'projectile', projType:'rocket', dmg:70, rof:1.1, mag:4, reload:2.2, spread:0.002, pellets:1, pierce:false, auto:false, range:140, tracer:0xff9a3d, tracerW:0.11, kick:0.05, chargeTime:0, projSpeed:48, blast:5.2, bounce:0, selfBlastBoost:true},
  ability:{name:'Smoke Blink', type:'smokeblink', cd:8, desc:'Блинк в дыму на 10 метров'},
  ult:{name:'BOMBARDMENT', type:'bombardment', desc:'6 взрывов вокруг точки прицеливания'},
  passive:'Снаряды бьют больнее в упор (×1.3 в радиусе 3м от себя — осторожно)',
  desc:'Медленная, злая пушка. Рокет-джамп на её снарядах — главный способ полёта в игре.',
 },
 {
  id:'hina_dress', base:'Хина', costume:'Dress', title:'Леди капитуляции',
  model:'Hina (Dress).glb', hair:0xe8ecf4, outfit:0x3a151d, accent:0xffb3c1, halo:0xcfd8ea, skin:0xfbe7da, accessory:'dress',
  hp:105, speed:1.04, diff:4, role:'Снайпер · Slow-mo',
  weapon:{name:'Élégance Sniper', kind:'hitscan', dmg:42, rof:0.9, mag:8, reload:2.0, spread:0.0005, pellets:1, pierce:true, auto:false, range:220, tracer:0xffb3c1, tracerW:0.07, kick:0.04, chargeTime:0.8},
  ability:{name:'Perfect Dodge', type:'perfectdodge', cd:9, desc:'Рывок + 40% сопротивления на 2 сек'},
  ult:{name:'GRAND ÉLÉGANCE', type:'elegance', desc:'Скорость ×1.5, скорострельность ×2, воскрешение... нет, неуязвимость 1 сек в начале'},
  passive:'Снайперский выстрел с зарядом ×1 даёт +30% урона (идеальное попадание)',
  desc:'Один выстрел — один труп, если зарядила полностью. Элегантна даже когда взрывает полкарты.',
 },
 {
  id:'tsurugi', base:'Цуруги', costume:'Обычная', title:'Клинок Фудзи',
  model:'Tsurugi.glb', hair:0x3d4a6b, outfit:0x22304d, accent:0x7fd4ff, halo:0x8fb8ff, skin:0xffe0cc, accessory:'katana',
  hp:110, speed:1.15, diff:3, role:'Сюрикэны · Катана',
  weapon:{name:'Shuriken SMG «Hundred»', kind:'hitscan', dmg:12, rof:9, mag:44, reload:1.5, spread:0.02, pellets:1, pierce:false, auto:true, range:85, tracer:0x9fd8ff, tracerW:0.045, kick:0.006, chargeTime:0},
  ability:{name:'Iaido Slash', type:'iaido', cd:8, desc:'Режущий рывок сквозь врагов на пути'},
  ult:{name:'THOUSAND BLADES', type:'thousand', desc:'Серия телепорт-рубок по ближайшим врагам'},
  passive:'F — удар катаной: 45 урона и сильный отброс',
  desc:'Ниндзя с пулемётом сюрикэнов. Режет рывками, добивает катаной. Очень быстрая нарезка.',
 },
];

function skinFix(){ return 0xffe0cc; }

export const MODES = [
 {id:'dm', name:'Бой насмерть', short:'DM', desc:'FFA: каждый сам за себя. Первый до лимита фрагов побеждает.', teams:false, ffa:true},
 {id:'tdm', name:'Командный бой', short:'TDM', desc:'Команды сражаются до общего лимита фрагов.', teams:true, ffa:false},
 {id:'dom', name:'Захват точек', short:'DOM', desc:'Удерживай точки A/B/C. Захваченная точка приносит очки каждые 6 сек.', teams:true, ffa:false},
 {id:'ctf', name:'Захват флага', short:'CTF', desc:'Укради флаг врага и донеси до своей базы. 2 очка за захват.', teams:true, ffa:false},
 {id:'orb', name:'Ядро Силы', short:'ORB', desc:'Подбери светящееся Ядро и удерживай: +очки в секунду. Смерть = Ядро выпадает.', teams:true, ffa:true},
 {id:'train', name:'Тренировка', short:'TRAIN', desc:'Бесконечная песочница с ботами и манекенами. Настройки — всякие.', teams:true, ffa:true},
];

export const FORMATS = [
 {id:'ffa2', label:'1 на 1', kind:'ffa', count:2, slots:2},
 {id:'ffa3', label:'1 на 1 на 1', kind:'ffa', count:3, slots:3},
 {id:'ffa4', label:'1×4 (все против всех)', kind:'ffa', count:4, slots:4},
 {id:'ffa8', label:'FFA ×8', kind:'ffa', count:8, slots:8},
 {id:'t2', label:'2 на 2', kind:'team', per:2, slots:4},
 {id:'t3', label:'3 на 3', kind:'team', per:3, slots:6},
 {id:'t4', label:'4 на 4', kind:'team', per:4, slots:8},
 {id:'t5', label:'5 на 5', kind:'team', per:5, slots:10},
];

export const MAPS = [
 {id:'duel', name:'Двор Шале', sub:'1v1 · крошечная арена', tier:0, size:'36×36', players:'2–4', sky:0x8fd4ff, fog:0xbfe6ff, ground:0xdfe9f5, accent:0x2f7bff, buildings:0xf4f8ff, desc:'Компактная арена для дуэлей. Центр — платформа, по краям башенки для снайперов.'},
 {id:'trinity', name:'Сад Тринити', sub:'2v2–3v3 · уютный сад', tier:1, size:'46×46', players:'4–6', sky:0xaee3ff, fog:0xd6f0ff, ground:0xbfe3b0, accent:0xff9ecd, buildings:0xfff2fa, desc:'Живые изгороди, фонтан в центре и крыша-терраса. Идеальна для точек.'},
 {id:'millennium', name:'Квартал Millennium', sub:'3v3–4v4 · городской бой', tier:1, size:'58×58', players:'6–8', sky:0x7fc4ff, fog:0xaedcff, ground:0xb9c8dc, accent:0x2f7bff, buildings:0xeaf2ff, desc:'Улицы, магазины и центральная площадь. Много вертикали и перекрёстков.'},
 {id:'gehenna', name:'Неон-крыши Гэхэнны', sub:'4v4 · вертикаль и прыжки', tier:2, size:'62×62', players:'6–10', sky:0x5a5fc9, fog:0x8f8fe0, ground:0x3c4166, accent:0xff4d9d, buildings:0x2c2f4d, desc:'Ночной мегаполис: крыши, неон, трамплины. Распрыжка решает всё.'},
 {id:'abyss', name:'Пустыня Абидоса', sub:'5v5 · большая карта, CTF', tier:3, size:'74×74', players:'8–10', sky:0xffd9a0, fog:0xffe3bb, ground:0xf3cf96, accent:0xffb020, buildings:0xffe9c4, desc:'Пески, оазис в центре и две базы по краям. Для флага и дальних перестрелок.'},
 {id:'redwinter', name:'Снежный полигон Red Winter', sub:'5v5 · холм и башни', tier:3, size:'70×70', players:'8–10', sky:0xbfe0ff, fog:0xe6f2ff, ground:0xf4f9ff, accent:0xff5a5a, buildings:0xdfe9f5, desc:'Снег, холм Синего архива в центре и сторожевые вышки по флангам.'},
];

export function suggestMapId(totalPlayers, modeId){
  if(totalPlayers<=2) return 'duel';
  if(totalPlayers<=4) return modeId==='ctf' ? 'trinity' : 'duel';
  if(totalPlayers<=6) return 'trinity';
  if(totalPlayers<=8) return modeId==='ctf' ? 'abyss' : 'millennium';
  if(modeId==='ctf') return 'abyss';
  return (Math.random()<0.5?'redwinter':'abyss');
}

export const BOT_NAMES = ['Сироко-бот','Хосино-бот','Юука-бот','Мика-бот','Хина-бот','Цуруги-бот','Арису-бот','Сейя-бот','Иори-бот','Маки-бот','Казуса-бот','Ному-бот','Пеко-бот','Момо-бот'];
export const CHAR_BY_ID = Object.fromEntries(CHARACTERS.map(c=>[c.id,c]));

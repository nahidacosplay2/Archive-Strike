# Archive Strike — Unity проект

Unity-версия того же шутера, что и играбельная веб-сборка в `../web/` (там движок Three.js + те же GLB-модели из репозитория). В Unity перенесены: распрыжка и инерционное движение, 14 персонажей с вариантами стилей (Arisu Armed/Maid и др.), оружие (включая лазер Арису и полёт), боты на NavMesh, режимы (TDM/FFA/CTF/Domination/King/Training), форматы 1v1–5v5, комнаты по коду (Netcode).

## Как открыть

1. Поставь **Unity Hub** и редактор **2022.3.62f3 LTS** (версия из `ProjectSettings/ProjectVersion.txt`).
2. В Hub: **Add > Add project from disk** → выбери папку `unity/` этого репозитория.
3. Unity импортирует пакеты из `Packages/manifest.json`:
   - Universal RP 14.0.9 — рендер;
   - Netcode for GameObjects 1.8.0 — онлайн (хост + NetworkManager в сцене);
   - glTFast — импорт GLB-моделей из `../BlueArchiveModels-main/`;
   - AI Navigation (NavMesh) — боты.
4. Открой меню **Archive Strike** в редакторе:
   - **Build Preview Scene (Arisu Armed)** — подиум с моделью Арису (Battle) из репозитория;
   - **Build Duel Map (1v1..FFA4)** — маленькая дуэльная карта (та же раскладка, что в веб-версии);
   - **Build Academy Map (2v2..5v5)** — большая карта академии.
5. Запeки NavMesh: окно **Navigation > Bake** (для карт от билдера).
6. Играбельный прототип управления: повесь `BhopPlayer` + `CharacterController` + камеру на игрока, назначь `CharacterData` ассет (создаётся через `CharacterData.Catalog()` или меню Create > Archive Strike > Character), для врагов — `BotAI` + `FighterHealth`.

## Что где лежит

| Файл | Что делает |
|---|---|
| `Assets/Scripts/CharacterData.cs` | 14 бойцов: HP/скорость/прыжок, оружие, способность Q, EX на X, флаг полёта, модель GLB |
| `Assets/Scripts/BhopPlayer.cs` | Quake-движение: распрыжка, стрейф-ускорение, полёт Арису, дэш Q, граната E, EX X, пады |
| `Assets/Scripts/Weapons.cs` | Hitscan/снаряды/взрывы (отброс = rocket jump), лазер Arisu/Toki (LineRenderer), мега-луч EX, FighterHealth |
| `Assets/Scripts/BotAI.cs` | NavMesh-боты: путь к цели, стрейф, банни-хоп, способности/EX, сложность |
| `Assets/Scripts/MatchManager.cs` | Режимы и счёт, респауны, код комнаты KB-####, быстрый матч |
| `Assets/Editor/ArchiveStrikeBuilder.cs` | Билдер превью и карт (спавны, пады, боксы как в веб-версии) |

## Онлайн

Netcode: одна сцена, `NetworkManager` (Start Host/Client), хост симулирует ботов и счёт, клиенты шлют состояния — та же схема, что в веб-версии с релей-сервером `../server/`. Для лобби с кодом комнаты смотри `MatchManager.GenerateRoomCode()`.

## Честно о статусе

Готовая играбельная сборка — веб-версия в `../web/` (она же деплоится на GitHub Pages). Unity-проект — исходники и билдер для дальнейшей работы в редакторе: механики 1:1, сцены генерируются билдером при открытии (бинарные .unity специально не коммитятся — Unity пересоздаст их на вашей машине).

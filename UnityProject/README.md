# ARCHIVE STRIKE — Unity 2022.3 LTS

Открой эту папку в Unity 2022.3 LTS → **Archive Strike → 1. Import All 289 Models + Voices** → **Play**.

- Сцена: `Assets/Scenes/Bootstrap.unity` (один объект `ArchiveStrikeRoot` с `ArchiveStrikeApp`; всё остальное строится в рантайме).
- Модели: `BlueArchiveModels-main/*.glb` загружаются через официальный `glTFast` со скелетной анимацией (`Normal_Idle`, `Normal_Walk`, `Normal_Attack`, `Exs`).
- Меню, HUD, комната, выбор из 289 скинов, **28 карт, 10 режимов, 13 босс-боёв, 8 сложностей рейда** (8 в стиле Kivotos Battlegrounds / Gehenna Square + 8 футуристических + 12 классических), меню MUI-4 в стиле светлого футуризма, 8 режимов и 9 форматов — всё реализовано на UGUI в `Assets/Scripts/UI/UIBuilder.cs`.
- Сетевой клиент: `Assets/Scripts/Net/WebSocketClient.cs` (System.Net.WebSockets), протокол в `../shared/protocol.md`.
- Каталог сгенерирован из твоих моделей: `Assets/Scripts/Data/GeneratedCatalog.cs` и `GeneratedContent.cs`.

Подробная инструкция, управление и хостинг: `../README.md`.

import { GameEngine } from './engine.js';
import { UI } from './ui.js';

function setLoading(pct, text) {
  const fill = document.getElementById('loading-fill');
  const label = document.getElementById('loading-percent');
  const sub = document.getElementById('loading-sub');
  if (fill) fill.style.width = pct + '%';
  if (label) label.textContent = Math.round(pct) + '%';
  if (sub && text) sub.textContent = text;
}

async function loadCatalog() {
  const candidates = ['./catalog.json', '../shared/catalog.json'];
  for (const url of candidates) {
    try {
      const r = await fetch(url);
      if (r.ok) return await r.json();
    } catch (_) {}
  }
  throw new Error('Не удалось загрузить catalog.json');
}

async function boot() {
  try {
    setLoading(20, 'Читаю каталог 289 моделей…');
    const catalog = await loadCatalog();
    setLoading(55, 'Запускаю движок Кивотоса…');
    const canvas = document.getElementById('game-canvas');
    const engine = new GameEngine(canvas, catalog, null);
    const ui = new UI(engine, catalog);
    engine.ui = ui;
    window.ARCHIVE_STRIKE = { engine, ui, catalog };
    setLoading(100, 'Готово! Добро пожаловать, Сенсей ✦');
    ui.openMainMenu();
    setTimeout(() => document.getElementById('loading-screen').classList.add('hidden'), 350);
  } catch (e) {
    setLoading(100, 'Ошибка: ' + e.message);
    console.error(e);
  }
}
boot();

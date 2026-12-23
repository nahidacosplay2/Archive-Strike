// Blue Archive–styled menus: main hub, 289-skin character select + 3D preview,
// room creation, quickplay, settings, bot configuration.
import * as THREE from 'three';
import { spawnModel } from './models.js';
import { sfx, playVoice } from './audio.js';

const $ = (s, root = document) => root.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export class UI {
  constructor(engine, catalog) {
    this.engine = engine;
    this.catalog = catalog;
    this.root = document.getElementById('ui-root');
    this.selectedSkin = catalog.skins.find(s => s.file === 'Arisu (Battle).glb') || catalog.skins[0];
    this.setup = {
      mode: 'tdm', format: '2v2', map: 'gehenna_square', time: 420, score: 30,
      bots: 3, botTeam: 'enemy', botDifficulty: 1, private: false, password: '',
    };
    this.preview = null;
    this.addBackground();
  }

  addBackground() {
    const bg = document.createElement('div');
    bg.className = 'menu-bg';
    bg.innerHTML = `<div class="menu-grid"></div><div class="menu-stars">${Array.from({ length: 22 }, (_, i) =>
      `<span class="menu-star" style="left:${(i * 37 + 11) % 97}%;top:${(i * 23 + 7) % 88}%;animation-delay:${(i % 7) * .6}s">${i % 3 === 0 ? '✦' : '✧'}</span>`).join('')}</div>`;
    this.root.appendChild(bg);
    this.bg = bg;
  }
  setBg(visible) { this.bg.style.display = visible ? '' : 'none'; }
  closeOverlays() {
    if (this.roomRefresh) { clearInterval(this.roomRefresh); this.roomRefresh = null; }
    for (const el of this.root.querySelectorAll('.overlay')) el.remove();
    this.stopPreview();
    this.setBg(false);
  }
  updateNetStatus(online) {
    const pill = $('#net-pill');
    if (!pill) return;
    pill.classList.toggle('offline', !online);
    pill.innerHTML = `<span class="dot"></span>${online ? 'ОНЛАЙН · Сервер Кивотоса' : 'ЛОКАЛЬНО · Сервер не подключён'}`;
  }

  toast(msg) { this.engine.toast(msg); }

  // -------------------------------------------------------------- Main Menu
  openMainMenu() {
    this.closeOverlays();
    this.setBg(true);
    const s = this.selectedSkin;
    const st = this.catalog.stats;
    const wrap = document.createElement('div');
    wrap.className = 'shell';
    wrap.innerHTML = `
      <div class="topbar">
        <div class="brand"><div class="mini-halo">AS</div><div><h1>ARCHIVE STRIKE</h1><div class="tag">Kivotos Hyper-Shooter · Blue Archive fan game</div></div></div>
        <div class="top-actions">
          <div class="pill" id="net-pill"><span class="dot"></span>Подключение…</div>
          <button class="pill" data-go="rooms">🚪 Комнаты</button>
          <button class="pill" data-go="settings">⚙ Настройки</button>
        </div>
      </div>
      <div class="hub">
        <div class="panel">
          <div class="section-title"><h2>✦ Начать бой</h2><span class="hint">Динамика Ultrakill × Kivotos Battlegrounds</span></div>
          <div class="hero-card">
            <div class="hero-avatar" id="hero-avatar"><span style="font-size:28px;font-weight:900;color:#fff">${esc(s.character[0])}</span></div>
            <div class="hero-info">
              <h3>${esc(s.display)} <span class="tier-badge">${esc(s.tier)}</span></h3>
              <div class="role">${esc(s.role)}</div>
              <div class="desc">${esc(s.weapon)} · ${esc(s.ex)}<br>${esc(s.perks.slice(0, 3).join(' · '))}</div>
              <div style="margin-top:10px;display:flex;gap:8px">
                <button class="btn btn-soft btn-sm" data-go="characters">Сменить персонажа</button>
                <button class="btn btn-soft btn-sm" data-act="voice">♪ Голос</button>
              </div>
            </div>
          </div>
          <div class="play-grid">
            <div class="play-tile wide" data-act="quick"><span class="ico">⚡</span><div class="t">БЫСТРАЯ ИГРА · РАНДОМ</div><div class="s">Мгновенный подбор режима, карты и формата · онлайн или с ботами</div></div>
            <div class="play-tile" data-go="setup"><span class="ico">⚔</span><div class="t">Настроить матч</div><div class="s">Карта, режим, 1v1 → 5v5, время, очки, боты в свою или чужую команду</div></div>
            <div class="play-tile" data-go="rooms"><span class="ico">🚪</span><div class="t">Комната по коду</div><div class="s">Создай закрытую комнату с паролем или входи по коду друга</div></div>
            <div class="play-tile" data-act="local"><span class="ico">💻</span><div class="t">Локально с ботами</div><div class="s">Без интернета: распрыжка, ракетные прыжки, взрывы и_ARG боты</div></div>
            <div class="play-tile" data-act="training"><span class="ico">◈</span><div class="t">Тренировка</div><div class="s">Полигон: бесконечные патроны, настрой ботов, отрабатывай bhop и полёт</div></div>
          </div>
          <div class="stat-row">
            <div class="stat-box"><div class="n">${st.models}</div><div class="l">твоих моделей GLB</div></div>
            <div class="stat-box"><div class="n">${st.characters}</div><div class="l">персонажей</div></div>
            <div class="stat-box"><div class="n">${st.maps}</div><div class="l">карт</div></div>
            <div class="stat-box"><div class="n">${st.modes}</div><div class="l">режимов</div></div>
            <div class="stat-box"><div class="n">${st.formats}</div><div class="l">форматов</div></div>
          </div>
        </div>
        <div class="panel">
          <div class="section-title"><h2>✧ Как играть</h2><span class="hint">обновление 1.0</span></div>
          <div class="ability-box" style="margin-top:0">
            <div class="ab-t">🚀 Движение & Физика</div>
            <div class="ab-d"><b>SPACE</b> на приземлении = распрыжка (bhop) с разгоном до 17.5 м/с · <b>Shift</b> рывок · <b>Ctrl</b> скольжение · взрывы (<b>E</b>, бочки, ракеты) отталкивают тебя и врагов: ракетный прыжок и полёт по арене! Прыжковые площадки разбрасывают по карте.</div>
          </div>
          <div class="ability-box">
            <div class="ab-t">⚡ Арис [Armored] — дисбаланс</div>
            <div class="ab-d">Полёт (зажми SPACE в воздухе) + удерживай <b>ПКМ</b>: зарядка 0.7с → ОГРОМНЫЙ сквозной лазерный луч 160 урона/сек, пробивает стены и отбрасывает всех. Арис [Горничная] — тройной рывок и рельсовая пика: другой стиль, другая игра!</div>
          </div>
          <div class="ability-box">
            <div class="ab-t">🎮 Управление</div>
            <div class="ab-d">WASD · Мышь · ЛКМ огонь · ПКМ EX · Q способность · E взрыв · V удар-отброс · R перезарядка · T вид от 3-го лица (видна твоя моделька!) · M звук · ESC пауза</div>
          </div>
          <div class="ability-box">
            <div class="ab-t">🌐 Онлайн на бесплатном хостинге</div>
            <div class="ab-d">Сервер-ретранслятор на Node.js (Render / Fly.io бесплатно) + клиент на Unity и в браузере. Если сервер не запущен — игра работает локально с ботами.</div>
          </div>
          <div class="footer-note">Фан-игра, полностью бесплатна, без монетизации. Все 289 моделей загружаются из вашей папки <b>BlueArchiveModels-main</b>. Голоса — с bluearchive.wiki (ogg). Не является официальным продуктом Nexon.</div>
        </div>
      </div>`;
    this.root.appendChild(wrap);
    this.updateNetStatus(this.engine.net.isOnline);
    wrap.addEventListener('click', e => {
      const go = e.target.closest('[data-go]')?.dataset.go;
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (go) { sfx.ui(); this['open' + go[0].toUpperCase() + go.slice(1)](); }
      if (!act) return;
      sfx.ui();
      if (act === 'voice') playVoice(this.catalog, s.voiceKey, 'Gachaget', t => this.toast('♪ ' + t));
      if (act === 'local') this.engine.startMatch({ ...this.setup, skin: s.id }, null);
      if (act === 'training') this.engine.startMatch({ ...this.setup, mode: 'training', format: 'training', bots: Math.max(2, this.setup.bots), botTeam: 'enemy', skin: s.id }, null);
      if (act === 'quick') {
        const m = this.catalog.modes[Math.floor(Math.random() * 5)];
        const f = this.catalog.formats[Math.floor(Math.random() * 8)];
        const maps = this.suggestMaps(f);
        const map = maps[Math.floor(Math.random() * maps.length)];
        if (this.engine.net.isOnline) this.engine.net.quickplay({ mode: m.id, format: f.id, map: map.id, skin: s.id });
        setTimeout(() => this.engine.startMatch({
          mode: m.id, format: f.id, map: map.id, skin: s.id, time: m.defaultTime, score: m.defaultScore,
          bots: f.id === '1v1' ? 1 : Math.min(4, f.max - 1), botTeam: 'enemy', botDifficulty: 1,
        }, null), this.engine.net.isOnline ? 1200 : 0);
      }
    });
  }
  openCharacters() { this.openCharacterSelect(); }
  openSetup() { this.openPlaySetup(); }
  openRooms() { this.openRoomBrowser(); }
  openSettings() { this.openSettingsScreen(); }

  // ------------------------------------------------------- Character select
  openCharacterSelect() {
    this.closeOverlays();
    this.setBg(true);
    const ov = document.createElement('div');
    ov.className = 'overlay';
    ov.innerHTML = `
      <div class="overlay-head">
        <h2>✦ Выбор персонажа и стиля · ${this.catalog.stats.models} моделей</h2>
        <div style="display:flex;gap:8px;align-items:center">
          <button class="btn btn-primary" data-act="confirm">В бой с этим персонажем →</button>
          <button class="btn btn-soft" data-act="back">← Назад</button>
        </div>
      </div>
      <div class="overlay-body">
        <div class="col">
          <div class="search-row"><input class="input" id="char-search" placeholder="Поиск: Arisu, Maid, Armored, Swimsuit…" /></div>
          <div class="chips" id="style-chips"></div>
          <div class="char-list" id="char-list"></div>
        </div>
        <div class="preview-stage" id="preview-stage">
          <div class="preview-badge" id="preview-badge">✦ Загрузка модели…</div>
          <div class="preview-hint">Твоя оригинальная GLB-модель · вращай мышью</div>
        </div>
        <div class="col">
          <div class="panel detail-card" id="detail-card"></div>
          <button class="btn btn-soft" data-act="voice">♪ Прослушать голос</button>
          <button class="btn btn-primary" data-act="confirm">Выбрать и играть</button>
        </div>
      </div>`;
    this.root.appendChild(ov);
    this.ov = ov;
    this.styleFilter = 'Все';
    const styles = ['Все', 'Default', 'Battle', 'Maid', 'Swimsuit', 'New Year', 'Dress', 'Bunny Girl', 'Sportswear', 'Magical', 'Idol', 'Camping', 'Hot Spring'];
    $('#style-chips', ov).innerHTML = styles.map(st => `<div class="chip ${st === 'Все' ? 'active' : ''}" data-style="${st}">${st}</div>`).join('');
    this.startPreview($('#preview-stage', ov));
    const render = () => {
      const q = $('#char-search', ov).value.toLowerCase();
      const list = this.catalog.skins.filter(s => {
        if (this.styleFilter !== 'Все' && s.style !== this.styleFilter) return false;
        return !q || (s.display + ' ' + s.file + ' ' + s.role + ' ' + s.perks.join(' ')).toLowerCase().includes(q);
      });
      $('#char-list', ov).innerHTML = list.slice(0, 180).map(s => `
        <div class="char-item ${s.id === this.selectedSkin.id ? 'active' : ''}" data-id="${s.id}">
          <div class="char-swatch" style="background:${s.color}">${esc(s.character[0])}</div>
          <div><div class="ci-name">${esc(s.display)}</div><div class="ci-sub">${esc(s.weapon)} · ${esc(s.style)}</div></div>
          <div class="ci-tier">${esc(s.tier)}</div>
        </div>`).join('') || '<div style="font-size:12px;color:#6d8db1;padding:16px">Ничего не найдено</div>';
    };
    const select = id => {
      const s = this.catalog.skins.find(x => x.id === id);
      if (!s) return;
      sfx.ui();
      this.selectedSkin = s;
      this.showPreviewModel(s);
      this.renderDetail(s);
      render();
    };
    $('#char-search', ov).addEventListener('input', render);
    $('#style-chips', ov).addEventListener('click', e => {
      const c = e.target.closest('[data-style]');
      if (!c) return;
      sfx.ui();
      this.styleFilter = c.dataset.style;
      $('#style-chips', ov).querySelectorAll('.chip').forEach(x => x.classList.toggle('active', x === c));
      render();
    });
    $('#char-list', ov).addEventListener('click', e => {
      const it = e.target.closest('[data-id]');
      if (it) select(it.dataset.id);
    });
    ov.addEventListener('click', e => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (!act) return;
      sfx.ui();
      if (act === 'confirm') this.openPlaySetup();
      if (act === 'back') this.openMainMenu();
      if (act === 'voice') playVoice(this.catalog, this.selectedSkin.voiceKey, 'Gachaget', t => this.toast('♪ ' + t));
    });
    render();
    this.showPreviewModel(this.selectedSkin);
    this.renderDetail(this.selectedSkin);
  }

  renderDetail(s) {
    const el = $('#detail-card', this.ov);
    if (!el) return;
    el.innerHTML = `
      <h3>${esc(s.display)} <span class="tier-badge">${esc(s.tier)}</span></h3>
      <div style="font-size:11px;color:#3ea4ff;font-weight:800">${esc(s.role)}</div>
      <div style="font-size:10px;color:#6d8db1;margin:4px 0 10px">Модель: ${esc(s.file)}</div>
      <div class="kv"><span>❤ HP</span><b>${s.hp}</b></div>
      <div class="kv"><span>⚡ Скорость</span><b>${s.speed} м/с</b></div>
      <div class="kv"><span>🔫 Оружие</span><b>${esc(s.weapon)}</b></div>
      <div class="kv"><span>💥 Урон / темп</span><b>${s.damage} × ${(1 / s.rate).toFixed(1)}/с</b></div>
      <div class="kv"><span>✦ Отброс</span><b>×${s.knockback}</b></div>
      <div class="ability-box"><div class="ab-t">Q · ${esc(s.ability)}</div><div class="ab-d">${esc(s.abilityDesc)}</div></div>
      <div class="ability-box"><div class="ab-t">ПКМ · ${esc(s.ex)}</div><div class="ab-d">${esc(s.exDesc)}</div></div>
      <div class="perk-list">${s.perks.map(p => `<span class="perk ${/Полёт|ЛАЗЕР|ПОЛЁТ|Гигантск/.test(p) ? 'gold' : ''}">${esc(p)}</span>`).join('')}</div>`;
  }

  startPreview(stage) {
    this.stopPreview();
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.setSize(stage.clientWidth, stage.clientHeight);
    stage.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0xb8dcff, 1.7));
    const dl = new THREE.DirectionalLight(0xffffff, 1.3);
    dl.position.set(3, 6, 4);
    scene.add(dl);
    const cam = new THREE.PerspectiveCamera(36, stage.clientWidth / stage.clientHeight, 0.1, 20);
    cam.position.set(0, 1.15, 3.4);
    cam.lookAt(0, 0.95, 0);
    const ped = new THREE.Mesh(
      new THREE.CylinderGeometry(0.85, 0.98, 0.12, 32),
      new THREE.MeshStandardMaterial({ color: 0x66c2ff, emissive: 0x3ea4ff, emissiveIntensity: 0.25 })
    );
    ped.position.y = -0.06;
    scene.add(ped);
    this.preview = { renderer, scene, cam, stage, inst: null, rot: 0, drag: false, lastX: 0, alive: true };
    const dragMove = e => {
      if (!this.preview || !this.preview.drag) return;
      this.preview.rot += (e.clientX - this.preview.lastX) * 0.012;
      this.preview.lastX = e.clientX;
    };
    renderer.domElement.addEventListener('mousedown', e => { this.preview.drag = true; this.preview.lastX = e.clientX; });
    window.addEventListener('mouseup', () => { if (this.preview) this.preview.drag = false; });
    window.addEventListener('mousemove', dragMove);
    const tick = () => {
      if (!this.preview || !this.preview.alive) return;
      requestAnimationFrame(tick);
      if (!this.preview.drag) this.preview.rot += 0.006;
      if (this.preview.inst) {
        this.preview.inst.root.rotation.y = this.preview.rot;
        this.preview.inst.update(1 / 60, { speed: 0 });
      }
      this.preview.renderer.render(this.preview.scene, this.preview.cam);
    };
    tick();
  }
  async showPreviewModel(s) {
    const p = this.preview;
    if (!p) return;
    const badge = $('#preview-badge', p.stage);
    if (badge) badge.textContent = '✦ ' + s.display;
    const inst = await spawnModel(s.file);
    if (!this.preview || this.preview !== p) { inst.dispose(); return; }
    if (p.inst) { p.scene.remove(p.inst.root); p.inst.dispose(); }
    p.inst = inst;
    p.scene.add(inst.root);
  }
  stopPreview() {
    if (!this.preview) return;
    this.preview.alive = false;
    try { this.preview.renderer.dispose(); this.preview.renderer.domElement.remove(); } catch (_) {}
    this.preview = null;
  }

  // ------------------------------------------------------------ Play setup
  suggestMaps(format) {
    const f = this.catalog.formats.find(x => x.id === format);
    const max = f ? f.max : 4;
    let good = this.catalog.maps.filter(m => m.minPlayers <= max && m.maxPlayers >= max);
    if (!good.length) good = this.catalog.maps.filter(m => m.minPlayers <= max && m.maxPlayers >= Math.min(max, 3));
    return good.length ? good : this.catalog.maps;
  }

  openPlaySetup() {
    this.closeOverlays();
    this.setBg(true);
    const s = { ...this.setup, skin: this.selectedSkin.id };
    const ov = document.createElement('div');
    ov.className = 'overlay';
    ov.innerHTML = `
      <div class="overlay-head">
        <h2>✦ Настройка матча</h2>
        <div style="display:flex;gap:8px">
          <button class="btn btn-soft" data-act="back">← Назад</button>
        </div>
      </div>
      <div class="overlay-body" style="grid-template-columns: 1fr 1.25fr 1fr">
        <div class="col panel">
          <div class="section-title"><h2>Режим</h2><span class="hint">8 режимов</span></div>
          <div class="card-list" id="mode-list"></div>
          <div class="section-title" style="margin-top:8px"><h2>Формат команд</h2></div>
          <div class="chips" id="format-chips"></div>
        </div>
        <div class="col panel">
          <div class="section-title"><h2>Карта</h2><span class="hint">подбор по числу игроков</span></div>
          <div class="card-list" id="map-list"></div>
        </div>
        <div class="col panel">
          <div class="section-title"><h2>Параметры</h2></div>
          <div class="setup-grid">
            <div class="field"><label>Время (сек, 0 = ∞)</label><input class="input" type="number" id="cfg-time" value="${s.time}" min="0" max="3600" step="60"></div>
            <div class="field"><label>Лимит очков</label><input class="input" type="number" id="cfg-score" value="${s.score}" min="0" max="500"></div>
            <div class="field"><label>Ботов</label><input class="input" type="number" id="cfg-bots" value="${s.bots}" min="0" max="12"></div>
            <div class="field"><label>Сложность ботов</label><select class="select" id="cfg-diff"><option value="0">Лёгкая</option><option value="1" selected>Обычная</option><option value="2">Сложная</option><option value="3">Хаос</option></select></div>
          </div>
          <div class="field" style="margin-top:8px"><label>Куда добавлять ботов</label>
            <select class="select" id="cfg-botteam"><option value="enemy">Против меня</option><option value="ally">В мою команду</option><option value="mixed">Распределить по командам</option></select>
          </div>
          <div class="toggle-row" style="margin-top:8px"><span>🔒 Закрытая комната (по коду)</span><div class="switch" id="cfg-private"></div></div>
          <div class="field" id="pw-field" style="margin-top:8px;display:none"><label>Пароль комнаты (необязательно)</label><input class="input" id="cfg-password" placeholder="Код доступа"></div>
          <div style="margin-top:auto;display:flex;flex-direction:column;gap:8px">
            <button class="btn btn-primary" data-act="local">▶ Начать локально / с ботами</button>
            <button class="btn btn-pink" data-act="room">🚪 Создать комнату онлайн</button>
            <div style="font-size:10px;color:#6d8db1;text-align:center">Онлайн-комната работает при подключённом сервере; иначе игра запускается локально.</div>
          </div>
        </div>
      </div>`;
    this.root.appendChild(ov);
    this.ov = ov;
    const read = () => {
      this.setup = {
        ...this.setup,
        time: Number($('#cfg-time', ov).value) || 0,
        score: Number($('#cfg-score', ov).value) || 0,
        bots: Number($('#cfg-bots', ov).value) || 0,
        botDifficulty: Number($('#cfg-diff', ov).value),
        botTeam: $('#cfg-botteam', ov).value,
        private: $('#cfg-private', ov).classList.contains('on'),
        password: $('#cfg-password', ov).value,
        skin: this.selectedSkin.id,
      };
      s.mode = this.setup.mode; s.format = this.setup.format; s.map = this.setup.map;
      return { ...s, ...this.setup };
    };
    const renderModes = () => {
      $('#mode-list', ov).innerHTML = this.catalog.modes.map(m => `
        <div class="pick-card ${m.id === s.mode ? 'active' : ''}" data-mode="${m.id}">
          <div class="pc-t">${m.icon} ${esc(m.name)}</div><div class="pc-s">${esc(m.subtitle)}</div>
        </div>`).join('');
    };
    const renderFormats = () => {
      $('#format-chips', ov).innerHTML = this.catalog.formats.map(f => `
        <div class="chip ${f.id === s.format ? 'active' : ''}" data-format="${f.id}">${esc(f.name)}</div>`).join('');
    };
    const renderMaps = () => {
      const maps = this.suggestMaps(s.format);
      $('#map-list', ov).innerHTML = maps.map(m => `
        <div class="pick-card ${m.id === s.map ? 'active' : ''}" data-map="${m.id}">
          <div class="pc-t" style="color:${m.accent}">◈ ${esc(m.name)}</div>
          <div class="pc-s">${esc(m.subtitle)}<br>Игроков: ${m.minPlayers}–${m.maxPlayers}</div>
        </div>`).join('');
    };
    renderModes(); renderFormats(); renderMaps();
    $('#mode-list', ov).addEventListener('click', e => {
      const c = e.target.closest('[data-mode]'); if (!c) return;
      sfx.ui(); const m = this.catalog.modes.find(x => x.id === c.dataset.mode);
      s.mode = m.id; this.setup.mode = m.id; this.setup.time = m.defaultTime; this.setup.score = m.defaultScore;
      $('#cfg-time', ov).value = m.defaultTime; $('#cfg-score', ov).value = m.defaultScore;
      renderModes();
    });
    $('#format-chips', ov).addEventListener('click', e => {
      const c = e.target.closest('[data-format]'); if (!c) return;
      sfx.ui(); s.format = c.dataset.format; this.setup.format = s.format;
      const maps = this.suggestMaps(s.format);
      if (!maps.find(m => m.id === s.map)) s.map = maps[0].id;
      this.setup.map = s.map;
      renderFormats(); renderMaps();
    });
    $('#map-list', ov).addEventListener('click', e => {
      const c = e.target.closest('[data-map]'); if (!c) return;
      sfx.ui(); s.map = c.dataset.map; this.setup.map = s.map; renderMaps();
    });
    $('#cfg-private', ov).addEventListener('click', e => {
      e.target.classList.toggle('on');
      $('#pw-field', ov).style.display = e.target.classList.contains('on') ? '' : 'none';
    });
    ov.addEventListener('click', e => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (!act) return;
      sfx.ui();
      const cfg = read();
      if (act === 'back') this.openMainMenu();
      if (act === 'local') this.engine.startMatch(cfg, null);
      if (act === 'room') {
        if (this.engine.net.isOnline) this.engine.net.createRoom(cfg);
        else this.toast('Сервер не подключён — запускаю локальную игру');
        if (!this.engine.net.isOnline) this.engine.startMatch(cfg, null);
      }
    });
  }

  // ---------------------------------------------------------- Room browser
  openRoomBrowser() {
    this.closeOverlays();
    this.setBg(true);
    const ov = document.createElement('div');
    ov.className = 'overlay';
    ov.innerHTML = `
      <div class="overlay-head"><h2>🚪 Комнаты Кивотоса</h2><button class="btn btn-soft" data-act="back">← Назад</button></div>
      <div class="overlay-body" style="grid-template-columns: 1fr 1fr">
        <div class="col panel">
          <div class="section-title"><h2>Войти по коду</h2><span class="hint">6 символов</span></div>
          <div class="search-row"><input class="input" id="join-code" placeholder="Например: K7X9QP" maxlength="8" style="text-transform:uppercase;letter-spacing:3px;font-size:18px" /></div>
          <input class="input" id="join-pw" placeholder="Пароль (если комната закрытая)" />
          <button class="btn btn-primary" data-act="join">Войти в комнату</button>
          <div class="section-title" style="margin-top:14px"><h2>Создать комнату</h2></div>
          <button class="btn btn-pink" data-act="create">✦ Создать с настройками карты / режима / времени</button>
          <button class="btn btn-soft" data-act="quick">⚡ Быстрая игра (рандом)</button>
          <div class="footer-note">Закрытая комната: вход только по коду, можно поставить пароль. Хост выбирает карту, время, лимит очков и ботов. Боты добавляются в любую команду.</div>
        </div>
        <div class="col panel">
          <div class="section-title"><h2>Открытые комнаты</h2><span class="hint" id="room-count">0</span></div>
          <div id="room-list" style="display:flex;flex-direction:column;gap:8px;overflow:auto"></div>
        </div>
      </div>`;
    this.root.appendChild(ov);
    this.roomRefresh = setInterval(() => this.renderRoomList(), 2000);
    this.renderRoomList();
    ov.addEventListener('click', e => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      const jc = e.target.closest('[data-join]')?.dataset.join;
      if (jc) { sfx.ui(); this.engine.net.joinRoom(jc, ''); return; }
      if (!act) return;
      sfx.ui();
      if (act === 'back') { clearInterval(this.roomRefresh); this.openMainMenu(); }
      if (act === 'join') this.engine.net.joinRoom($('#join-code', ov).value.trim().toUpperCase(), $('#join-pw', ov).value);
      if (act === 'create') { clearInterval(this.roomRefresh); this.openPlaySetup(); }
      if (act === 'quick') {
        const m = this.catalog.modes[Math.floor(Math.random() * 5)];
        const f = this.catalog.formats[Math.floor(Math.random() * 8)];
        this.engine.net.quickplay({ mode: m.id, format: f.id, skin: this.selectedSkin.id });
        this.toast('Поиск матча…');
      }
    });
  }
  renderRoomList() {
    const el = document.getElementById('room-list');
    if (!el) return;
    const rooms = this.engine.net.rooms || [];
    const count = document.getElementById('room-count');
    if (count) count.textContent = rooms.length + ' комнат';
    el.innerHTML = rooms.length ? rooms.map(r => `
      <div class="room-row">
        <div class="r-code">${esc(r.code)}</div>
        <div class="r-info"><div class="rt">${esc(r.cfg?.mode || 'tdm')} · ${esc(r.cfg?.format || '2v2')} ${r.cfg?.private ? '🔒' : ''}</div>
          <div class="rs">${esc(r.cfg?.map || '')} · игроков: ${r.players ? r.players.length : 0}/${r.max || 10}</div></div>
        <button class="btn btn-primary btn-sm" data-join="${esc(r.code)}">Войти</button>
      </div>`).join('') : '<div style="font-size:12px;color:#6d8db1;padding:18px;text-align:center">Открытых комнат пока нет. Создай свою или играй локально с ботами!</div>';
  }

  // -------------------------------------------------------------- Settings
  openSettingsScreen() {
    this.closeOverlays();
    this.setBg(true);
    const ov = document.createElement('div');
    ov.className = 'overlay';
    ov.innerHTML = `
      <div class="overlay-head"><h2>⚙ Настройки</h2><button class="btn btn-soft" data-act="back">← Назад</button></div>
      <div class="overlay-body" style="grid-template-columns: 1fr 1fr">
        <div class="col panel">
          <div class="section-title"><h2>Сеть и профиль</h2></div>
          <div class="field"><label>Имя игрока</label><input class="input" id="set-name" value="${esc(this.engine.net.playerName)}"></div>
          <div class="field"><label>Адрес WebSocket-сервера (бесплатный Render / Fly.io / localhost)</label>
            <input class="input" id="set-server" value="${esc(this.engine.net.serverUrl)}" placeholder="wss://archive-strike.onrender.com"></div>
          <button class="btn btn-primary" data-act="save">Сохранить и подключиться</button>
          <div class="toggle-row" style="margin-top:8px"><span>🔊 Звук и голоса</span><div class="switch ${!sfx.isMuted() ? 'on' : ''}" id="set-sound"></div></div>
          <div class="footer-note">Без сервера игра полностью работает локально: одиночная игра, боты в любую команду, распрыжка и все режимы.</div>
        </div>
        <div class="col panel">
          <div class="section-title"><h2>Управление и фишки</h2></div>
          <div class="ability-box" style="margin-top:0"><div class="ab-d">
            <b>WASD</b> — движение · <b>SPACE</b> — прыжок / bhop / полёт Арис<br>
            <b>Shift</b> — рывок · <b>Ctrl</b> — скольжение · <b>ЛКМ</b> — стрельба<br>
            <b>ПКМ</b> — EX-способность (у Арис [Armored] удерживать для лазера)<br>
            <b>Q</b> — способность · <b>E</b> — взрывная граната (ракетный прыжок)<br>
            <b>V</b> — ближний удар-отброс · <b>R</b> — перезарядка · <b>T</b> — 3-е лицо<br>
            <b>M</b> — звук · <b>ESC</b> — пауза
          </div></div>
          <div class="ability-box"><div class="ab-t">🌐 Как выложить на бесплатный хостинг</div><div class="ab-d">
            1) GitHub Pages: Workflow <b>.github/workflows/deploy.yml</b> публикует браузерную сборку из <b>web/public</b>.<br>
            2) Render / Fly.io: <b>server/render.yaml</b> или <b>server/fly.toml</b> поднимает WebSocket-сервер бесплатно.<br>
            3) Вставь адрес сервера выше — и Unity-клиент, и браузер играют вместе онлайн.
          </div></div>
          <div class="ability-box"><div class="ab-t">✦ Информация</div><div class="ab-d">
            Все 289 GLB из <b>BlueArchiveModels-main</b> используются напрямую. Голоса: <b>bluearchive.wiki</b> (free ogg, некоммерческий фан-проект).<br>
            Репозиторий: github.com/nahidacosplay2/Archive-Strike
          </div></div>
        </div>
      </div>`;
    this.root.appendChild(ov);
    $('#set-sound', ov).addEventListener('click', e => {
      sfx.setMuted(!sfx.isMuted());
      e.target.classList.toggle('on', !sfx.isMuted());
    });
    ov.addEventListener('click', e => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (!act) return;
      sfx.ui();
      if (act === 'back') this.openMainMenu();
      if (act === 'save') {
        this.engine.net.setName($('#set-name', ov).value);
        this.engine.net.setServer($('#set-server', ov).value);
        this.toast('Настройки сохранены');
        setTimeout(() => this.openMainMenu(), 400);
      }
    });
  }
}

// Core game loop: Three.js renderer, first-person view, input, actors, modes, net sync.
import * as THREE from 'three';
import { buildMap } from './maps.js';
import { Actor } from './actors.js';
import { BotBrain } from './bots.js';
import { CombatSystem } from './combat.js';
import { ModeController } from './modes.js';
import { BossController } from './bosses.js';
import { NetClient } from './net.js';
import { sfx, playVoice } from './audio.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export class GameEngine {
  constructor(canvas, catalog, ui) {
    this.canvas = canvas;
    this.catalog = catalog;
    this.ui = ui;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(88, window.innerWidth / window.innerHeight, 0.05, 400);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;

    this.state = 'menu'; // menu | playing | ended
    this.actors = [];
    this.bots = [];
    this.map = null;
    this.mode = null;
    this.cfg = null;
    this.room = null;
    this.local = null;
    this.time = 0;
    this.shakeAmt = 0;
    this.thirdPerson = false;
    this.chaosLowGrav = false;
    this.chaosKnockback = false;
    this.chaosRapid = false;
    this.hudTimer = 0;
    this.paused = false;
    this.input = { forward: 0, right: 0, jump: false, dash: false, fire: false, ex: false };
    this.keys = {};
    this.net = new NetClient(this);
    this.combat = new CombatSystem(this);
    this.viewmodel = this.buildViewmodel();
    this.camera.add(this.viewmodel);
    this.scene.add(this.camera);
    this.hud = document.getElementById('hud-root');
    this.bindEvents();
    this.net.connect();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  buildViewmodel() {
    const g = new THREE.Group();
    g.position.set(0.34, -0.28, -0.56);
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.13, 0.52),
      new THREE.MeshStandardMaterial({ color: 0x5cc2ff, metalness: 0.35, roughness: 0.35 })
    );
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.032, 0.44, 10),
      new THREE.MeshStandardMaterial({ color: 0xe8f6ff, metalness: 0.6, roughness: 0.25 })
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.01, -0.42);
    const accent = new THREE.Mesh(
      new THREE.BoxGeometry(0.125, 0.035, 0.22),
      new THREE.MeshStandardMaterial({ color: 0xff8dc4, emissive: 0xff69b4, emissiveIntensity: 0.35 })
    );
    accent.position.set(0, 0.07, -0.05);
    const flash = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xfff2a8, transparent: true, opacity: 0 })
    );
    flash.position.set(0, 0.01, -0.66);
    g.add(body, barrel, accent, flash);
    g.visible = false;
    this.vmFlash = flash;
    this.vmBody = body;
    return g;
  }

  bindEvents() {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement !== this.canvas && this.state === 'playing' && !this.paused) {
        this.showPause(true);
      }
    });
    document.addEventListener('mousemove', e => {
      if (document.pointerLockElement === this.canvas && this.local && !this.paused) {
        const sens = 0.0022;
        this.local.yaw -= e.movementX * sens;
        this.local.pitch = THREE.MathUtils.clamp(this.local.pitch - e.movementY * sens, -1.48, 1.48);
      }
    });
    window.addEventListener('keydown', e => {
      const k = e.code;
      this.keys[k] = true;
      if (this.state !== 'playing' || this.paused) return;
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown'].includes(k)) e.preventDefault();
      if (k === 'KeyR' && this.local) this.startReload();
      if (k === 'KeyQ' && this.local) { this.combat.useAbility(this.local); this.net.send({ t: 'ability', id: this.local.id }); }
      if (k === 'KeyE' && this.local) { this.combat.fireSecondary(this.local); this.net.send({ t: 'secondary', id: this.local.id }); }
      if (k === 'KeyT') { this.thirdPerson = !this.thirdPerson; this.toast(this.thirdPerson ? 'Вид от третьего лица: твоя моделька!' : 'Вид от первого лица'); }
      if (k === 'KeyV' && this.local) { // point-blank knockback punch
        const dir = this.local.aimDir();
        this.combat.explode(this.local.eye().addScaledVector(dir, 1.5), 3.2, 18, 13 * this.local.skin.knockback, this.local, this.local.skin.color);
      }
      if (k === 'Escape') this.showPause(true);
      if (k === 'KeyM') { sfx.setMuted(!sfx.isMuted()); this.toast(sfx.isMuted() ? 'Звук выключен' : 'Звук включён'); }
    });
    window.addEventListener('keyup', e => { this.keys[e.code] = false; });
    this.canvas.addEventListener('mousedown', e => {
      if (this.state !== 'playing' || this.paused) return;
      if (document.pointerLockElement !== this.canvas) { this.canvas.requestPointerLock(); return; }
      if (e.button === 0) this.input.fire = true;
      if (e.button === 2) {
        this.input.ex = true;
        if (this.local && !(this.local.skin.ex.includes('ЛАЗЕР'))) {
          this.combat.startEx(this.local, false);
        }
      }
    });
    window.addEventListener('mouseup', e => {
      if (e.button === 0) this.input.fire = false;
      if (e.button === 2) {
        this.input.ex = false;
        if (this.local) { this.local.laserActive = false; this.local.laserCharge = 0; }
      }
    });
    this.canvas.addEventListener('contextmenu', e => e.preventDefault());
  }

  teamColor(team) {
    const colors = [0x2c9cff, 0xff6299, 0x7be08f, 0xffc65c, 0xb684ff];
    return colors[(team + 5) % colors.length] || 0x2c9cff;
  }
  isFriendly(a, b) {
    if (!a || !b || a === b) return false;
    if (this.mode && !this.mode.def.teamBased) return false;
    return a.team === b.team;
  }

  startReload() {
    const a = this.local;
    if (!a || a.reloading || a.ammo >= a.skin.mag) return;
    a.reloading = true;
    a.reloadT = a.skin.reload;
    sfx.reload();
  }

  spawnFor(actor, format) {
    const spawns = this.map.spawns;
    const fmt = format || this.cfg.format;
    if (fmt === 'training') return spawns.ffa[0];
    if (fmt === 'ffa' || this.mode.def.id === 'ffa' || this.mode.def.id === 'chaos' || this.mode.def.id === 'launch') {
      return spawns.ffa[Math.floor(Math.random() * spawns.ffa.length)];
    }
    const list = actor.team === 0 ? spawns.teamA : spawns.teamB;
    const p = list[Math.floor(Math.random() * list.length)];
    return [p[0] + (Math.random() - 0.5) * 2, p[1], p[2] + (Math.random() - 0.5) * 2];
  }

  /** Start a local or room match */
  startMatch(cfg, room = null) {
    this.cfg = { ...cfg };
    this.room = room;
    const mapDef = this.catalog.maps.find(m => m.id === cfg.map) || this.catalog.maps[0];
    const modeDef = this.catalog.modes.find(m => m.id === cfg.mode) || this.catalog.modes[0];
    this.cfg.modeDef = modeDef;

    if (this.map) this.map.dispose();
    this.combat.clear();
    for (const a of this.actors) a.dispose();
    this.actors = []; this.bots = [];
    this.map = buildMap(this.scene, mapDef, this.combat.fx);
    this.mode = (modeDef.id === 'boss' || modeDef.id === 'bossrush')
      ? new BossController(this, this.cfg)
      : new ModeController(this, modeDef, this.cfg);

    const format = this.catalog.formats.find(f => f.id === cfg.format) || this.catalog.formats[0];
    const skin = this.catalog.skins.find(s => s.id === cfg.skin) || this.catalog.skins.find(s => s.file === 'Arisu (Battle).glb') || this.catalog.skins[0];
    this.selectedSkin = skin;

    // Local player
    const localSpawn = this.spawnFor({ team: 0 }, cfg.format);
    const local = new Actor(this, {
      id: this.net.id || 'local', name: this.net.playerName, skin,
      team: (format.teams === 0) ? 0 : 0, isLocal: true, spawn: localSpawn,
    });
    this.local = local;
    this.actors.push(local);

    // Remote players (from room) or bots
    const remotePlayers = room && room.players ? room.players.filter(p => p.id !== local.id) : [];
    for (const rp of remotePlayers) {
      const rskin = this.catalog.skins.find(s => s.id === rp.skin) || this.catalog.skins[0];
      const a = new Actor(this, { id: rp.id, name: rp.name, skin: rskin, team: rp.team || 0, spawn: this.spawnFor({ team: rp.team || 0 }, cfg.format) });
      this.actors.push(a);
    }

    const targetBots = Number(cfg.bots || 0);
    const botSkinPool = this.catalog.skins.filter(s => s.sizeBytes < 5_000_000);
    for (let i = 0; i < targetBots; i++) {
      const bTeam = cfg.botTeam === 'ally' ? 0 : (cfg.botTeam === 'enemy' ? (format.teams === 0 ? -1 : 1) : (format.teams === 0 ? -1 : i % 2 === 0 ? 1 : 0));
      const bs = botSkinPool[(i * 37 + Math.floor(Math.random() * 50)) % botSkinPool.length];
      const bot = new Actor(this, {
        id: 'bot-' + i, name: 'Бот ' + bs.character, skin: bs, team: bTeam >= 0 ? bTeam : i,
        isBot: true, spawn: this.spawnFor({ team: bTeam }, cfg.format),
      });
      this.bots.push(new BotBrain(bot, this, Number(cfg.botDifficulty ?? 1)));
      this.actors.push(bot);
    }

    this.state = 'playing';
    this.paused = false;
    this.ui.closeOverlays();
    this.hud.innerHTML = this.buildHudHtml();
    this.viewmodel.visible = true;
    this.vmBody.material.color.set(skin.color);
    this.canvas.requestPointerLock();
    this.voiceFor(local);
    sfx.objective();
    this.toast(`Арена: ${mapDef.name} · ${modeDef.name}`);
  }

  startRoomMatch(room, self) {
    const cfg = room.cfg || {};
    cfg.skin = self && self.skin ? self.skin : cfg.skin;
    this.startMatch(cfg, room);
  }

  applySnapshot(msg) {
    if (this.state !== 'playing') return;
    for (const ps of msg.players || []) {
      let a = this.actors.find(x => x.id === ps.id);
      if (!a) {
        const skin = this.catalog.skins.find(s => s.id === ps.skin) || this.catalog.skins[0];
        a = new Actor(this, { id: ps.id, name: ps.name, skin, team: ps.team || 0, spawn: ps.p });
        this.actors.push(a);
      }
      if (a === this.local) continue;
      a.pos.set(ps.p[0], ps.p[1], ps.p[2]);
      a.vel.set(ps.v[0], ps.v[1], ps.v[2]);
      a.yaw = ps.y; a.pitch = ps.pt || 0;
      a.hp = ps.hp; a.alive = ps.al;
      a.modelGroup.visible = a.alive;
      if (ps.fx) { a.fireAnim = 0.12; sfx.shoot(a.skin.fire); this.combat.spawnTracer(a.eye(), a.eye().addScaledVector(a.aimDir(), 40), a.skin.color, 0.03, 0.08); }
    }
    if (msg.scores) { this.mode.scoreA = msg.scores[0]; this.mode.scoreB = msg.scores[1]; }
  }

  onKill(killer, victim, kind) {
    if (this.mode && this.mode.onKill) this.mode.onKill(killer, victim, kind);
  }

  voiceFor(actor) {
    if (!actor || !actor.isLocal) return;
    const vk = actor.skin.voiceKey || actor.skin.character;
    const lines = this.catalog.voices[vk];
    const line = lines ? lines[Math.floor(Math.random() * lines.length)].name : 'Gachaget';
    playVoice(this.catalog, vk, line, en => this.showVoice(actor.skin.display, en));
  }

  showVoice(name, text) {
    const el = document.getElementById('hud-voice');
    if (!el) return;
    el.innerHTML = `<span class="sp">✦ ${name}</span>${text}`;
    el.classList.add('show');
    clearTimeout(this.voiceTimeout);
    this.voiceTimeout = setTimeout(() => el.classList.remove('show'), 3600);
  }

  showAbility(name, cd) {
    this.toast(`✦ ${name} · перезарядка ${cd.toFixed(1)}с`);
  }

  addKillFeed(text, color = '#ffffff') {
    const el = document.getElementById('hud-killfeed');
    if (!el) return;
    const d = document.createElement('div');
    d.className = 'kf-item';
    d.style.borderColor = color;
    d.textContent = text;
    el.appendChild(d);
    setTimeout(() => d.remove(), 4500);
  }

  killBanner(main, sub) {
    const b = document.createElement('div');
    b.className = 'kill-banner';
    b.innerHTML = `<div class="kb-main">${main}</div><div class="kb-sub">${sub || ''}</div>`;
    document.getElementById('hud-root').appendChild(b);
    setTimeout(() => b.remove(), 1600);
  }

  toast(text) {
    const root = document.getElementById('toast-root');
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = text;
    root.appendChild(el);
    setTimeout(() => el.remove(), 3200);
  }

  onHitMarker() {
    const ch = document.getElementById('hud-crosshair');
    if (!ch) return;
    ch.classList.add('hit');
    sfx.hit();
    clearTimeout(this.hitTimer);
    this.hitTimer = setTimeout(() => ch.classList.remove('hit'), 90);
  }

  damageFlash() {
    const el = document.getElementById('damage-flash');
    if (!el) return;
    el.style.opacity = '1';
    clearTimeout(this.dmgTimer);
    this.dmgTimer = setTimeout(() => { el.style.opacity = '0'; }, 150);
  }

  shake(amt) { this.shakeAmt = Math.min(1.25, this.shakeAmt + amt); }

  onNetStatus(online) {
    this.ui.updateNetStatus(online);
  }

  showPause(show) {
    if (this.state !== 'playing') return;
    this.paused = show;
    const old = document.getElementById('hud-pause');
    if (old) old.remove();
    if (!show) { this.canvas.requestPointerLock(); return; }
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    const div = document.createElement('div');
    div.id = 'hud-pause';
    div.className = 'hud-pause';
    div.innerHTML = `<div class="pause-card">
      <h2>⏸ ПАУЗА</h2>
      <div style="font-size:11px;color:#6d8db1;margin-bottom:14px">${this.map ? this.map.world.name || '' : ''} ${this.cfg ? this.cfg.modeDef.name : ''}</div>
      <button class="btn btn-primary" data-act="resume">Продолжить</button>
      <button class="btn btn-soft" data-act="respawn">Переродиться / Сменить персонажа</button>
      <button class="btn btn-soft" data-act="sound">Звук: ${sfx.isMuted() ? 'выкл' : 'вкл'}</button>
      <button class="btn btn-dark" data-act="quit">Выйти в меню</button>
    </div>`;
    div.addEventListener('click', e => {
      const act = e.target.dataset.act;
      if (!act) return;
      sfx.ui();
      if (act === 'resume') this.showPause(false);
      if (act === 'sound') { sfx.setMuted(!sfx.isMuted()); this.showPause(true); }
      if (act === 'respawn' || act === 'quit') {
        this.net.leaveRoom();
        this.endMatch(-1, null, act === 'respawn');
      }
    });
    document.getElementById('hud-root').appendChild(div);
  }

  endMatch(team, playerName, backToCharacter = false, extra = null) {
    this.state = 'ended';
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    const old = document.getElementById('hud-pause');
    if (old) old.remove();
    const br = extra && extra.bossResult;
    const winner = br
      ? (br.rush ? 'БОССРАШ ПРОЙДЕН!' : 'БОСС ПОВЕРЖЕН!')
      : (playerName ? `ПОБЕДИТЕЛЬ: ${playerName}` : (team === 0 ? 'ПОБЕДА КОМАНДЫ A' : team === 1 ? 'ПОБЕДА КОМАНДЫ B' : 'НИЧЬЯ'));
    this.killBanner(br ? 'DECAGRAMMATON CLEAR' : 'МАТЧ ОКОНЧЕН', winner);
    const local = this.local;
    const card = document.createElement('div');
    card.className = 'hud-pause';
    card.style.zIndex = '80';
    const bossBlock = br ? `
      <div class="boss-result" style="background:linear-gradient(135deg,#0b356c,#1c74d6);color:#fff;border-radius:16px;padding:16px;margin:14px 0;text-align:center;border:2px solid #8fe8ff">
        <div style="font-size:10px;letter-spacing:2px;font-weight:900;color:#9eeaff">DECAGRAMMATON RAID RESULT</div>
        <div style="font-size:24px;font-weight:900;margin:4px 0">ИТОГОВЫЙ СЧЁТ: ${br.final.toLocaleString('ru-RU')}</div>
        <div class="stat-row" style="margin-top:8px">
          <div class="stat-box"><div class="n">${br.base}</div><div class="l">Базовый счёт</div></div>
          <div class="stat-box"><div class="n" style="color:${br.color}">${br.difficulty} ×${br.mult}</div><div class="l">Сложность</div></div>
          <div class="stat-box"><div class="n">${br.bossesDefeated}/${br.totalBosses}</div><div class="l">Боссов</div></div>
          <div class="stat-box"><div class="n">${Math.floor(br.elapsed)}с</div><div class="l">Время</div></div>
        </div>
        <div style="font-size:10px;color:#c9ecff;margin-top:8px">Базовый счёт × множитель сложности = финальный результат · рекорд сохраняется в этой сессии</div>
      </div>` : '';
    card.innerHTML = `<div class="pause-card" style="min-width:${br ? 520 : 340}px">
      <h2>✦ ${winner}</h2>
      ${bossBlock}
      <div class="stat-row">
        <div class="stat-box"><div class="n">${local ? local.kills : 0}</div><div class="l">Убийства</div></div>
        <div class="stat-box"><div class="n">${local ? local.deaths : 0}</div><div class="l">Смерти</div></div>
        <div class="stat-box"><div class="n">${Math.round(local ? local.damageDone : 0)}</div><div class="l">Урон</div></div>
      </div>
      <button class="btn btn-primary" data-act="again">Ещё раз</button>
      <button class="btn btn-soft" data-act="menu">${backToCharacter ? 'Сменить персонажа' : 'Главное меню'}</button>
    </div>`;
    card.addEventListener('click', e => {
      const act = e.target.dataset.act;
      if (!act) return;
      sfx.ui();
      card.remove();
      this.hud.innerHTML = '';
      this.viewmodel.visible = false;
      this.state = 'menu';
      if (act === 'again') this.startMatch(this.cfg, this.room);
      else if (backToCharacter) this.ui.openCharacterSelect();
      else this.ui.openMainMenu();
    });
    document.getElementById('hud-root').appendChild(card);
  }

  buildHudHtml() {
    const c = this.cfg;
    return `
      <div class="damage-flash" id="damage-flash"></div>
      <div class="hud-hint"><b>WASD</b> движение · <b>SPACE</b> bhop${this.local.skin.flight ? ' / полёт' : ''}<br>
      <b>ЛКМ</b> огонь · <b>ПКМ</b> EX-способность · <b>Q</b> рывок · <b>E</b> взрывчатка<br>
      <b>V</b> удар-отброс · <b>R</b> перезарядка · <b>T</b> вид 3-го лица · <b>ESC</b> пауза</div>
      <div class="hud-top">
        <div class="score-team a" id="score-a">0</div>
        <div class="score-meta"><span class="timer" id="hud-timer">--:--</span>${c.modeDef.name} · ${c.format === 'ffa' || c.format === 'training' ? 'FFA' : c.format.toUpperCase()}</div>
        <div class="score-mid">VS</div>
        <div class="score-team b" id="score-b">0</div>
      </div>
      ${this.mode && this.mode.fight ? `<div class="boss-hud" id="boss-hud">
        <div class="boss-hud-title" id="boss-hud-title">👑 ${this.mode.fight.name} · ${this.mode.diff.name} ×${this.mode.diff.mult}</div>
        <div id="boss-hud-bars"></div>
      </div>` : ''}
      <div class="hud-killfeed" id="hud-killfeed"></div>
      <div class="hud-crosshair" id="hud-crosshair"><div class="dot"></div></div>
      <canvas class="hud-minimap" id="hud-minimap" width="152" height="152"></canvas>
      <div class="hud-team-list" id="hud-team-list"></div>
      <div class="hud-voice" id="hud-voice"></div>
      <div class="hud-bottom">
        <div class="hp-block">
          <div class="hp-line"><span>HP · ${this.local.skin.display}</span><b id="hud-hp">${this.local.hp}</b></div>
          <div class="hp-bar"><div id="hud-hp-fill" style="width:100%"></div></div>
          <div class="shield-bar"><div id="hud-shield-fill" style="width:0%"></div></div>
        </div>
        <div class="abilities">
          <div class="ab-slot" id="ab-q"><div class="key">Q</div><div class="nm">Рывок</div><div class="cd"><div></div></div></div>
          <div class="ab-slot" id="ab-e"><div class="key">E</div><div class="nm">Взрыв</div><div class="cd"><div></div></div></div>
          <div class="ab-slot" id="ab-ex"><div class="key">ПКМ</div><div class="nm">EX</div><div class="cd"><div></div></div></div>
        </div>
        <div class="ammo-block">
          <div class="weapon-name">${this.local.skin.weapon}</div>
          <div class="ammo"><b id="hud-ammo">${this.local.ammo}</b> <span>/ ${this.local.skin.mag}</span></div>
        </div>
      </div>
      <div class="speed-meter">СКОРОСТЬ <b id="hud-speed">0.0</b> м/с <span id="hud-fuel"></span></div>
    `;
  }

  updateHud(dt) {
    const a = this.local;
    if (!a || this.state !== 'playing') return;
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    set('hud-hp', Math.max(0, Math.ceil(a.hp)));
    const hf = document.getElementById('hud-hp-fill');
    if (hf) hf.style.width = Math.max(0, 100 * a.hp / a.maxHp) + '%';
    const sf = document.getElementById('hud-shield-fill');
    if (sf) sf.style.width = (100 * a.shield / 60) + '%';
    set('hud-ammo', a.reloading ? '⟳' : a.ammo);
    set('hud-speed', Math.hypot(a.vel.x, a.vel.z).toFixed(1));
    set('hud-fuel', a.skin.flight ? ` · ТОПЛИВО ${Math.round(a.fuel)}%` : '');
    if (this.mode) {
      set('score-a', Math.floor(this.mode.scoreA));
      set('score-b', Math.floor(this.mode.scoreB));
      const t = this.mode.timeLeft;
      set('hud-timer', t > 9000 ? '∞' : `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`);
    }
    const cds = [['ab-q', a.cdAbility, 3.2], ['ab-e', a.cdSecondary, 4.5], ['ab-ex', a.cdEx, 8.5]];
    for (const [id, cd, max] of cds) {
      const el = document.getElementById(id);
      if (!el) continue;
      el.querySelector('.cd > div').style.width = (100 * (1 - Math.min(1, cd / max))) + '%';
      el.classList.toggle('ready', cd <= 0.01);
    }
    if (this.mode && this.mode.fight) {
      const title = document.getElementById('boss-hud-title');
      if (title) title.textContent = `👑 ${this.mode.fight.name} · ${this.mode.diff.name} ×${this.mode.diff.mult} · побеждено ${this.mode.bossesDefeated}/${this.mode.queue.length}`;
      const bars = document.getElementById('boss-hud-bars');
      if (bars) {
        bars.innerHTML = this.mode.units.map(b => {
          const pct = Math.max(0, 100 * b.hp / b.maxHp);
          const phase = b.hp <= b.maxHp * 0.5 ? ' · ФАЗА 2' : '';
          return `<div class="boss-unit-row"><div class="boss-unit-name">${b.name}${phase} <b>${Math.ceil(Math.max(0, b.hp))}/${b.maxHp}</b></div>
            <div class="boss-unit-bar"><div style="width:${pct}%;background:${b.skin.color}"></div></div></div>`;
        }).join('');
      }
    }
    const tl = document.getElementById('hud-team-list');
    if (tl) {
      tl.innerHTML = this.actors.slice(0, 10).map(x =>
        `<div class="pl" style="color:${x.alive ? '#163b66' : '#a0b4cc'}"><span style="color:#${this.teamColor(x.team).toString(16).padStart(6,'0')}">●</span> <span style="flex:1">${x.name.slice(0, 14)}</span><b>${x.kills}/${x.deaths}</b></div>`
      ).join('');
    }
    this.drawMinimap();
  }

  drawMinimap() {
    const cv = document.getElementById('hud-minimap');
    if (!cv || !this.local) return;
    const ctx = cv.getContext('2d');
    const W = 152, scale = 1.65;
    ctx.clearRect(0, 0, W, W);
    ctx.fillStyle = 'rgba(230,244,255,.75)';
    ctx.fillRect(0, 0, W, W);
    const toX = x => W / 2 + x * scale;
    const toY = z => W / 2 + z * scale;
    for (const b of this.map.colliders) {
      if (b.max.y - b.min.y > 1.5 && b.min.y < 1) {
        ctx.fillStyle = 'rgba(120,180,235,.45)';
        ctx.fillRect(toX(b.min.x), toY(b.min.z), (b.max.x - b.min.x) * scale, (b.max.z - b.min.z) * scale);
      }
    }
    for (const cp of this.map.pointObjs) {
      ctx.strokeStyle = cp.owner === 0 ? '#2c9cff' : cp.owner === 1 ? '#ff6299' : '#7dd2ff';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(toX(cp.x), toY(cp.z), cp.r * scale, 0, Math.PI * 2); ctx.stroke();
    }
    for (const a of this.actors) {
      if (!a.alive) continue;
      ctx.fillStyle = a.isLocal ? '#0a3b7a' : '#' + this.teamColor(a.team).toString(16).padStart(6, '0');
      ctx.beginPath(); ctx.arc(toX(a.pos.x), toY(a.pos.z), a.isLocal ? 4 : 3, 0, Math.PI * 2); ctx.fill();
    }
  }

  getLocalInput() {
    if (!this.local || this.paused) return { forward: 0, right: 0, jump: false, dash: false };
    return {
      forward: (this.keys.KeyW || this.keys.ArrowUp ? 1 : 0) - (this.keys.KeyS || this.keys.ArrowDown ? 1 : 0),
      right: (this.keys.KeyD ? 1 : 0) - (this.keys.KeyA ? 1 : 0),
      jump: !!this.keys.Space,
      dash: !!(this.keys.ShiftLeft || this.keys.ShiftRight),
      crouch: !!this.keys.ControlLeft,
    };
  }

  loop(now) {
    requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, (now - (this.lastNow || now)) / 1000);
    this.lastNow = now;
    this.time += dt;

    if (this.state === 'playing' && !this.paused && this.map) {
      const inp = this.getLocalInput();
      const local = this.local;
      local.physics(dt, inp);
      if (this.input.fire) this.combat.firePrimary(local);
      if (this.input.ex && local.skin.ex.includes('ЛАЗЕР')) {
        if (local.laserCharge > 0) {
          local.laserCharge -= dt;
          if (local.laserCharge <= 0) { local.laserActive = true; sfx.laserFire(); this.shake(0.55); this.showVoice(local.skin.display, '«ХИПЕР-ЛАЗЕР, ОГОНЬ!»'); }
        } else if (local.laserActive) {
          // Giant continuous piercing beam — Arisu Armored's signature!
          const dir = local.aimDir();
          const origin = local.eye().addScaledVector(dir, 0.8);
          const end = origin.clone().addScaledVector(dir, 110);
          const wallDist = this.combat.rayMap(origin, dir, 110);
          this.combat.spawnBeam(origin, origin.clone().addScaledVector(dir, wallDist), '#5ee1ff', 1.05, 0.07);
          this.combat.spawnBeam(origin, origin.clone().addScaledVector(dir, wallDist), '#ffffff', 0.42, 0.07);
          for (const target of this.actors) {
            if (!target.alive || target === local || this.isFriendly(local, target)) continue;
            const h = this.combat.rayActor(origin, dir, target, wallDist, 1.15);
            if (h) {
              target.takeDamage(165 * dt, local, 'laser');
              target.applyImpulse(dir.clone().multiplyScalar(19 * dt * 6).add(V(0, 2 * dt * 6, 0)));
              this.onHitMarker();
            }
          }
          local.applyImpulse(dir.clone().multiplyScalar(-2.8 * dt));
          local.cdEx = Math.max(local.cdEx, 0.05);
          if (this.net.isOnline && Math.random() < 0.25) this.net.send({ t: 'laser', id: local.id, d: [dir.x, dir.y, dir.z] });
        }
      }
      if (local.laserActive && local.cdEx < 0.05) { local.laserActive = false; local.cdEx = 6.0; }

      for (const brain of this.bots) {
        const bi = brain.update(dt);
        brain.a.physics(dt, bi);
        if (bi.reload) { brain.a.reloading = true; brain.a.reloadT = brain.a.skin.reload; }
        if (bi.fire) this.combat.firePrimary(brain.a);
        if (bi.ex) this.combat.startEx(brain.a, false);
        if (bi.secondary) this.combat.fireSecondary(brain.a);
        if (bi.dash && brain.a.cdAbility <= 0) this.combat.useAbility(brain.a);
      }
      for (const a of this.actors) {
        if (!a.alive) {
          if (a.isLocal && this.mode.def.id !== 'blitz') {
            a.respawnTimer -= dt;
            if (a.respawnTimer <= 0) a.respawn(this.spawnFor(a, this.cfg.format));
          } else if (a.isBot && this.mode.def.id !== 'blitz') {
            a.respawnTimer -= dt;
            if (a.respawnTimer <= 0) a.respawn(this.spawnFor(a, this.cfg.format));
          }
        }
        a.updateVisual(dt, this.thirdPerson);
      }
      this.combat.update(dt);
      this.mode.update(dt);
      this.map.update(dt, this.time);

      // Camera (FP or TP)
      const eye = local.eye();
      if (this.thirdPerson) {
        const back = V(Math.sin(local.yaw), 0, Math.cos(local.yaw)).multiplyScalar(3.2);
        this.camera.position.copy(eye).add(back).add(V(0, 0.55, 0));
        this.camera.lookAt(eye.addScaledVector(local.aimDir(), 4));
        this.viewmodel.visible = false;
      } else {
        this.camera.position.copy(eye);
        this.camera.rotation.set(0, 0, 0, 'YXZ');
        this.camera.rotation.y = local.yaw;
        this.camera.rotation.x = local.pitch;
        this.viewmodel.visible = true;
        this.viewmodel.position.set(0.34 + Math.sin(this.time * 8) * Math.min(0.012, Math.hypot(local.vel.x, local.vel.z) * 0.0012), -0.28 + Math.cos(this.time * 16) * Math.min(0.01, Math.hypot(local.vel.x, local.vel.z) * 0.001), -0.56 + (local.fireAnim > 0 ? 0.06 : 0));
        this.viewmodel.rotation.x = local.fireAnim > 0 ? -0.12 : 0;
        this.vmFlash.material.opacity = local.fireAnim > 0.09 ? 0.95 : 0;
      }
      if (this.shakeAmt > 0.001) {
        this.camera.position.x += (Math.random() - 0.5) * this.shakeAmt * 0.3;
        this.camera.position.y += (Math.random() - 0.5) * this.shakeAmt * 0.3;
        this.shakeAmt = Math.max(0, this.shakeAmt - dt * 2.6);
      }
      // Net snapshot at 20 Hz
      this.hudTimer += dt;
      if (this.hudTimer > 0.05) {
        this.hudTimer = 0;
        this.updateHud(dt);
        if (this.net.isOnline) {
          this.net.send({
            t: 'state',
            p: [local.pos.x, local.pos.y, local.pos.z],
            v: [local.vel.x, local.vel.y, local.vel.z],
            y: local.yaw, pt: local.pitch, hp: local.hp, al: local.alive,
          });
        }
      }
    } else if (this.state === 'menu') {
      // Gentle rotating showcase backdrop behind menus
      this.camera.position.set(Math.sin(this.time * 0.12) * 18, 9, Math.cos(this.time * 0.12) * 18);
      this.camera.lookAt(0, 3, 0);
    }
    this.renderer.render(this.scene, this.camera);
  }
}

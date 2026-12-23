// Decagrammaton Boss Battle & Boss Rush: 11 mecha bosses, Ein/Sof/Ohr trio,
// secret Arisu [Armored] + Tendou Kei phase-2 fight, 8 raid difficulties.
import * as THREE from 'three';
import { Actor } from './actors.js';
import { BotBrain } from './bots.js';
import { sfx } from './audio.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export class BossBrain {
  constructor(actor, unit, controller, difficulty) {
    this.a = actor;
    this.unit = unit;
    this.ctrl = controller;
    this.diff = difficulty;
    this.atkTimer = 2.0 + Math.random() * 1.2;
    this.atkIndex = 0;
    this.enraged = false;
    this.telegraphs = [];
  }

  get player() { return this.ctrl.game.local; }

  update(dt) {
    const a = this.a, p = this.player;
    if (!a.alive || !p || !p.alive) return;
    const g = this.ctrl.game;
    const enraged = this.enraged || a.hp < a.maxHp * 0.5;
    const rate = this.diff.rate * (enraged ? 1.45 : 1.0);

    // Hover / stalk toward player with gentle bobbing
    const to = p.pos.clone().sub(a.pos);
    const flat = V(to.x, 0, to.z);
    const dist = flat.length();
    if (dist > 0.1) {
      const dir = flat.clone().normalize();
      const desired = Math.max(5.5, Math.min(18, dist));
      const move = dist > desired ? 1 : dist < desired - 3 ? -0.6 : 0;
      const strafe = V(-dir.z, 0, dir.x).multiplyScalar(Math.sin(g.time * 0.9 + a.id.length) * 0.55);
      a.vel.copy(dir.multiplyScalar(move * this.unit.speed).add(strafe));
      a.pos.addScaledVector(a.vel, dt);
      a.yaw = Math.atan2(-to.x, -to.z);
      a.pitch = 0;
    }
    const hover = this.unit.flight ? (2.4 + Math.sin(g.time * 1.7 + a.id.length) * 0.45) : 0;
    a.pos.y += (hover - a.pos.y) * Math.min(1, dt * 3);
    if (a.halo) a.halo.position.y = 2.05 * this.unit.scale + 0.35;

    // Update pending delayed telegraphs
    for (let i = this.telegraphs.length - 1; i >= 0; i--) {
      const t = this.telegraphs[i];
      t.left -= dt;
      if (t.mesh) {
        const s = 1 + (1 - Math.max(0, t.left) / t.total) * t.grow;
        t.mesh.scale.setScalar(s);
        if (t.mesh.material) t.mesh.material.opacity = 0.35 + 0.45 * (1 - Math.max(0, t.left) / t.total);
      }
      if (t.left <= 0) {
        this.telegraphs.splice(i, 1);
        if (t.mesh) { g.scene.remove(t.mesh); t.mesh.geometry.dispose(); t.mesh.material.dispose(); }
        t.fire();
      }
    }

    this.atkTimer -= dt * rate;
    if (this.atkTimer <= 0) {
      const attacks = this.unit.attacks.length ? this.unit.attacks : ['nova'];
      const kind = attacks[this.atkIndex++ % attacks.length];
      this.attack(kind, enraged);
      this.atkTimer = (enraged ? 1.45 : 2.2) + Math.random() * 0.7;
    }
  }

  attack(kind, enraged) {
    const g = this.ctrl.game;
    const a = this.a, p = this.player;
    const dmg = this.unit.damage * this.diff.dmg * (enraged ? 1.25 : 1.0);
    const col = this.unit.color;
    sfx.objective();

    if (kind === 'nova') {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.2, 0.10, 8, 40),
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending })
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.set(a.pos.x, a.pos.y + 0.25, a.pos.z);
      ring.scale.setScalar(1);
      g.scene.add(ring);
      this.telegraphs.push({
        mesh: ring, left: 0.55, total: 0.55, grow: 8,
        fire: () => {
          g.combat.explode(a.pos.clone().add(V(0, 0.8, 0)), enraged ? 11 : 9, dmg * 1.5, 24, a, col);
          g.shake(0.5);
          sfx.explosion();
        },
      });
    } else if (kind === 'orbs') {
      const count = enraged ? 6 : 4;
      for (let i = 0; i < count; i++) {
        const dir = p.eye().clone().sub(a.eye()).normalize();
        dir.x += (i - (count - 1) / 2) * 0.09;
        dir.y += (Math.random() - 0.5) * 0.08;
        dir.normalize();
        g.combat.spawnProjectile(a, {
          pos: a.eye().addScaledVector(dir, 1.0 * this.unit.scale),
          vel: dir.multiplyScalar(20 + this.diff.rate * 4),
          damage: dmg, radius: 3.2, impulse: 12, explosive: true, homing: true,
          color: col, life: 4.5,
        });
      }
    } else if (kind === 'beam') {
      const origin = a.eye().clone();
      const target = p.eye().clone();
      const dir = target.clone().sub(origin).normalize();
      const warn = g.combat.spawnBeam(origin, origin.clone().addScaledVector(dir, 120), '#ff5e8a', 0.10, 0.65);
      setTimeout(() => {
        if (!a.alive || !p.alive || !g.mode || g.state !== 'playing') return;
        const nowDir = p.eye().clone().sub(a.eye()).normalize();
        const from = a.eye().clone();
        const end = from.clone().addScaledVector(nowDir, 120);
        g.combat.spawnBeam(from, end, col, enraged ? 1.5 : 1.1, 0.42);
        g.combat.spawnBeam(from, end, '#ffffff', 0.45, 0.35);
        const toPlayer = p.eye().clone().sub(from);
        const along = toPlayer.dot(nowDir);
        if (along > 0 && along < 120) {
          const perp = toPlayer.clone().addScaledVector(nowDir, -along).length();
          if (perp < 1.7) {
            p.takeDamage(dmg * 1.35, a, 'beam');
            p.applyImpulse(nowDir.clone().multiplyScalar(16).add(V(0, 3, 0)));
          }
        }
        g.shake(0.45);
        sfx.laserFire();
      }, 650);
      return warn;
    } else if (kind === 'meteor') {
      const count = enraged ? 5 : 3;
      for (let i = 0; i < count; i++) {
        const pos = p.pos.clone().add(V((Math.random() - 0.5) * 10, 0, (Math.random() - 0.5) * 10));
        pos.y = 0.08;
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(1.6, 2.1, 28),
          new THREE.MeshBasicMaterial({ color: '#ff6b4a', transparent: true, opacity: 0.65, side: THREE.DoubleSide })
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.copy(pos);
        g.scene.add(ring);
        this.telegraphs.push({
          mesh: ring, left: 1.0 + i * 0.14, total: 1.0 + i * 0.14, grow: 0.1,
          fire: () => {
            g.combat.explode(pos.clone().add(V(0, 0.4, 0)), 5.2, dmg, 20, a, '#ff704a');
            g.shake(0.28);
          },
        });
      }
    } else if (kind === 'summon') {
      this.ctrl.spawnMinions(2);
      g.toast(a.name + ' призвал(а) охранных ботов!');
    }
  }
}

export class BossController {
  constructor(game, cfg) {
    this.game = game;
    this.cfg = cfg;
    this.def = { id: cfg.mode || 'boss', teamBased: false };
    this.diff = game.catalog.difficulties.find(d => d.id === cfg.difficulty) ||
                game.catalog.difficulties[0];
    this.rush = cfg.mode === 'bossrush';
    this.queue = this.rush ? game.catalog.bossFights.map(f => f.id) : [cfg.bossFight || 'binah'];
    this.index = 0;
    this.fight = null;
    this.units = [];
    this.brains = [];
    this.minions = [];
    this.scoreA = 0;
    this.scoreB = 0;
    this.timeLeft = cfg.time > 0 ? cfg.time : 9999;
    this.scoreLimit = 0;
    this.finished = false;
    this.phase2Spawned = false;
    this.intermission = 0;
    this.baseScore = 0;
    this.bossesDefeated = 0;
    this.startedAt = performance.now();
    this.spawnFight();
  }

  get id() { return this.rush ? 'bossrush' : 'boss'; }

  spawnFight() {
    const fight = this.game.catalog.bossFights.find(f => f.id === this.queue[this.index]);
    if (!fight) { this.finish(); return; }
    this.fight = fight;
    this.units = [];
    this.brains = [];
    this.phase2Spawned = false;
    const n = fight.bosses.length;
    fight.bosses.forEach((u, i) => {
      const spread = n === 1 ? 0 : (i - (n - 1) / 2) * 5.5;
      this.units.push(this.spawnUnit(u, spread, fight));
    });
    this.game.killBanner(fight.name.toUpperCase(), fight.subtitle);
    this.game.toast(`Сложность: ${this.diff.name} · множитель ×${this.diff.mult}`);
  }

  spawnUnit(u, xOff = 0, fight = this.fight) {
    const g = this.game;
    const scale = u.scale || 2.8;
    const skin = {
      id: 'boss_' + u.name.replace(/\W+/g, '_'),
      file: u.file, character: u.name[0], style: 'Boss', display: u.name,
      role: u.role, tier: 'BOSS', color: u.color,
      hp: Math.round(u.hp * this.diff.hpMult), speed: u.speed, jump: 7.6,
      weapon: u.weapon, fire: 'projectile', damage: u.damage * this.diff.dmgMult,
      rate: u.rate, spread: 0, mag: 999, reload: 0.1, pellets: 1, projectileSpeed: 22,
      ability: 'Boss Attack', abilityDesc: u.role, secondary: 'Shockwave',
      ex: 'Decagrammaton Protocol', exDesc: fight ? fight.lore : '',
      voiceKey: 'Arisu', flight: u.flight, knockback: 2.0, perks: [], sizeBytes: 0,
    };
    const spawn = [xOff, u.flight ? 2.4 : 0, -4];
    const actor = new Actor(g, {
      id: 'boss-' + Math.random().toString(36).slice(2, 8),
      name: u.name, skin, team: 1, spawn, yaw: 0, isBoss: true,
    });
    actor.bossScale = scale;
    actor.scale = scale;
    actor.botSkill = true;
    g.actors.push(actor);
    const brain = new BossBrain(actor, u, this, this.diff);
    this.brains.push(brain);
    return actor;
  }

  spawnMinions(count) {
    const g = this.game;
    const pool = g.catalog.skins.filter(s => s.sizeBytes < 3_000_000);
    for (let i = 0; i < count; i++) {
      const s = pool[Math.floor(Math.random() * pool.length)] || g.catalog.skins[0];
      const anchor = this.brains[0] ? this.brains[0].a.pos : V(0, 0, -6);
      const a = new Actor(g, {
        id: 'minion-' + Math.random().toString(36).slice(2, 8),
        name: 'Охранник ' + s.character, skin: s, team: 1,
        spawn: [anchor.x + (Math.random() - 0.5) * 8, 0, anchor.z + (Math.random() - 0.5) * 6],
        isBot: true,
      });
      a.minion = true;
      g.actors.push(a);
      const brain = new BotBrain(a, g, 2);
      brain.minion = true;
      g.bots.push(brain);
      this.minions.push(a);
    }
  }

  objectiveForBot() { return null; }

  onKill(killer, victim, kind) {
    if (!victim.isBoss) return;
    this.baseScore += this.fight ? this.fight.score : 100;
    this.bossesDefeated++;
    this.game.killBanner('БОСС ПОВЕРЖЕН', victim.name + ' · +' + this.fight.score + ' базовых очков');
    this.game.addKillFeed('👑 ' + victim.name + ' повержен!', this.fight.accent);
    sfx.kill();
  }

  update(dt) {
    if (this.finished) return;
    if (this.cfg.time > 0) {
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      if (this.timeLeft <= 0) { this.finish(); return; }
    }
    if (this.intermission > 0) {
      this.intermission -= dt;
      if (this.intermission <= 0) {
        this.index++;
        if (this.index >= this.queue.length) this.finish();
        else this.spawnFight();
      }
      return;
    }
    for (const b of this.brains) b.update(dt);

    // Phase 2: secret fight summons Tendou Kei when Arisu [Armored] hits 50% HP
    if (this.fight && this.fight.phase2Boss && !this.phase2Spawned) {
      const main = this.units[0];
      if (main && main.alive && main.hp <= main.maxHp * this.fight.phase2At) {
        this.phase2Spawned = true;
        const kei = this.spawnUnit(this.fight.phase2Boss, 5.0, this.fight);
        this.units.push(kei);
        for (const b of this.brains) if (b.a === main) b.enraged = true;
        this.game.killBanner('ФАЗА 2 · TENDOU KEI', 'Помощница присоединилась к Арис [Armored]!');
        this.game.toast('СЕКРЕТНАЯ ФАЗА: Tendou Kei на арене!');
        sfx.objective();
      }
    }

    // All bosses dead -> next fight or victory
    if (this.units.length && this.units.every(u => !u.alive)) {
      this.game.killBanner('ПОБЕДА В БОЮ', this.fight.name + ' · очищено!');
      this.intermission = 2.6;
    }
  }

  finish() {
    if (this.finished) return;
    this.finished = true;
    const local = this.game.local;
    const elapsed = Math.max(1, (performance.now() - this.startedAt) / 1000);
    const killBonus = local ? local.kills * 12 : 0;
    const timeBonus = Math.max(0, Math.round(600 - elapsed * 1.2));
    const noDeathBonus = (local && local.deaths === 0) ? Math.round(this.baseScore * 0.15) : 0;
    const subtotal = this.baseScore + killBonus + timeBonus + noDeathBonus;
    const finalScore = Math.round(subtotal * this.diff.mult);
    this.game.endMatch(0, null, false, {
      bossResult: {
        difficulty: this.diff.name, mult: this.diff.mult, color: this.diff.color,
        base: subtotal, final: finalScore,
        bossesDefeated: this.bossesDefeated, totalBosses: this.queue.length,
        elapsed, kills: local ? local.kills : 0, deaths: local ? local.deaths : 0,
        damage: local ? Math.round(local.damageDone) : 0,
        rush: this.rush,
      },
    });
  }
}

// 8 game modes: TDM, FFA, Control, CTF, Training, Blitz, Chaos Overload, Launch Derby.
import * as THREE from 'three';
import { sfx } from './audio.js';

export class ModeController {
  constructor(game, modeDef, cfg) {
    this.game = game;
    this.def = modeDef;
    this.cfg = cfg;
    this.scoreA = 0;
    this.scoreB = 0;
    this.timeLeft = cfg.time > 0 ? cfg.time : 9999;
    this.scoreLimit = cfg.score || modeDef.defaultScore;
    this.round = 1;
    this.mutationTimer = 20;
    this.mutation = '';
    this.flagCarriers = {}; // actorId -> team flag index
    this.flagHome = game.map.flagObjs.map(f => ({ x: f.x, y: f.y, z: f.z }));
    this.flagAtHome = [true, true];
    this.finished = false;
    this.winner = null;
  }

  get id() { return this.def.id; }

  objectiveForBot(actor, enemy) {
    const m = this.game.mode;
    if (m.def.id === 'ctf') {
      const homeIdx = actor.team === 0 ? 0 : 1;
      const flags = this.game.map.flagObjs;
      const carrying = Object.entries(this.flagCarriers).find(([id, fi]) => Number(id) === actor.id);
      if (carrying) {
        const h = this.flagHome[homeIdx];
        return new THREE.Vector3(h.x, h.y, h.z);
      }
      const enemyFlag = flags[1 - homeIdx];
      if (enemyFlag && this.flagAtHome[1 - homeIdx]) return new THREE.Vector3(enemyFlag.x, enemyFlag.y, enemyFlag.z);
    }
    if (m.def.id === 'control') {
      const cp = this.game.map.pointObjs[0];
      if (cp) return new THREE.Vector3(cp.x, cp.y, cp.z);
    }
    return null;
  }

  onKill(killer, victim, kind) {
    const g = this.game;
    const id = this.def.id;
    if (id === 'tdm') {
      if (killer) {
        if (killer.team === 0) this.scoreA++;
        else if (killer.team === 1) this.scoreB++;
      } else if (victim.team === 0) this.scoreB++;
      else if (victim.team === 1) this.scoreA++;
      this.checkScore();
    } else if (id === 'ffa' || id === 'chaos' || id === 'training') {
      // score tracked per-actor
      this.checkPlayerScore();
    } else if (id === 'launch') {
      if (killer) killer.score += (kind === 'void' ? 2 : 1);
      if (kind === 'void') g.toast('СБРОС В БЕЗДНУ! +2 очка');
      this.checkPlayerScore();
    } else if (id === 'blitz') {
      const aliveA = g.actors.filter(a => a.team === 0 && a.alive).length;
      const aliveB = g.actors.filter(a => a.team === 1 && a.alive).length;
      if (aliveA === 0 || aliveB === 0) {
        const winner = aliveA > 0 ? 0 : 1;
        if (winner === 0) this.scoreA++; else this.scoreB++;
        sfx.objective();
        g.killBanner(winner === 0 ? 'РАУНД: КОМАНДА A' : 'РАУНД: КОМАНДА B', `Счёт ${this.scoreA} : ${this.scoreB}`);
        this.round++;
        this.checkScore();
        if (!this.finished) {
          setTimeout(() => {
            for (const a of g.actors) a.respawn(g.spawnFor(a));
          }, 2200);
        }
      }
    }
  }

  checkScore() {
    if (this.finished) return;
    const limit = this.scoreLimit || 20;
    if (this.scoreA >= limit || this.scoreB >= limit) {
      this.finish(this.scoreA >= this.scoreB ? 0 : 1);
    }
  }
  checkPlayerScore() {
    if (this.finished || !this.scoreLimit) return;
    const top = this.game.actors.reduce((best, a) => (!best || a.score > best.score ? a : best), null);
    if (top && top.score >= this.scoreLimit) this.finish(top.team, top.name);
  }
  finish(team, playerName = null) {
    this.finished = true;
    this.game.endMatch(team, playerName);
  }

  update(dt) {
    const g = this.game;
    if (this.finished) return;
    if (this.cfg.time > 0) {
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      if (this.timeLeft <= 0) {
        if (this.def.id === 'tdm' || this.def.id === 'blitz') this.finish(this.scoreA >= this.scoreB ? 0 : 1);
        else {
          const top = g.actors.reduce((best, a) => (!best || a.score > best.score ? a : best), null);
          this.finish(top ? top.team : -1, top ? top.name : null);
        }
        return;
      }
    }

    // Training: infinite ammo
    if (this.def.id === 'training') {
      for (const a of g.actors) if (a.isLocal) { a.ammo = a.skin.mag; a.reloading = false; }
    }

    // Chaos Overload mutations
    if (this.def.id === 'chaos') {
      this.mutationTimer -= dt;
      if (this.mutationTimer <= 0) {
        this.mutationTimer = 20;
        g.chaosLowGrav = false; g.chaosKnockback = false; g.chaosRapid = false;
        const pool = [
          ['Низкая гравитация', () => { g.chaosLowGrav = true; }],
          ['Отброс x2', () => { g.chaosKnockback = true; }],
          ['Турбо-перезарядка', () => { g.chaosRapid = true; }],
          ['МЕГА-ВЗРЫВЫ', () => { g.chaosKnockback = true; g.chaosRapid = true; }],
        ];
        const pick = pool[Math.floor(Math.random() * pool.length)];
        this.mutation = pick[0];
        pick[1]();
        sfx.objective();
        g.killBanner('МУТАЦИЯ: ' + this.mutation.toUpperCase(), 'Арена перегружена!');
      }
    }

    // Control point
    if (this.def.id === 'control') {
      for (const cp of g.map.pointObjs) {
        let aCount = 0, bCount = 0;
        for (const a of g.actors) {
          if (!a.alive) continue;
          if (Math.hypot(a.pos.x - cp.x, a.pos.z - cp.z) < cp.r && Math.abs(a.pos.y - cp.y) < 5) {
            if (a.team === 0) aCount++;
            else if (a.team === 1) bCount++;
          }
        }
        const prev = cp.owner;
        if (aCount > bCount) cp.progress = Math.min(1, cp.progress + dt * 0.5);
        else if (bCount > aCount) cp.progress = Math.max(-1, cp.progress - dt * 0.5);
        if (cp.progress >= 1) cp.owner = 0;
        else if (cp.progress <= -1) cp.owner = 1;
        if (cp.owner !== prev && cp.owner >= 0) { sfx.objective(); g.toast('Точка захвачена: ' + (cp.owner === 0 ? 'КОМАНДА A' : 'КОМАНДА B')); }
        if (cp.owner === 0) this.scoreA += dt * 3;
        if (cp.owner === 1) this.scoreB += dt * 3;
        this.scoreA = Math.floor(this.scoreA * 10) / 10;
        this.scoreB = Math.floor(this.scoreB * 10) / 10;
      }
      this.checkScore();
    }

    // Capture the flag
    if (this.def.id === 'ctf') {
      const flags = g.map.flagObjs;
      for (const a of g.actors) {
        if (!a.alive) continue;
        const carrying = this.flagCarriers[a.id];
        if (carrying !== undefined) {
          const home = this.flagHome[1 - carrying];
          if (Math.hypot(a.pos.x - home.x, a.pos.z - home.z) < 3.2) {
            delete this.flagCarriers[a.id];
            this.flagAtHome[carrying] = true;
            if (a.team === 0) this.scoreA++; else this.scoreB++;
            a.score++;
            sfx.objective();
            g.killBanner('ФЛАГ ДОСТАВЛЕН!', a.name + ' принёс флаг');
            this.checkScore();
          }
        } else {
          for (let fi = 0; fi < flags.length; fi++) {
            const f = flags[fi];
            if (fi === a.team) {
              // Return own dropped flag
              if (!this.flagAtHome[fi] && Math.hypot(a.pos.x - f.x, a.pos.z - f.z) < 2.2) {
                this.flagAtHome[fi] = true;
                for (const [id, carried] of Object.entries(this.flagCarriers)) {
                  if (carried === fi) delete this.flagCarriers[Number(id)];
                }
                g.toast('Свой флаг возвращён!');
              }
            } else if (this.flagAtHome[fi] && Math.hypot(a.pos.x - f.x, a.pos.z - f.z) < 2.2) {
              this.flagAtHome[fi] = false;
              this.flagCarriers[a.id] = fi;
              sfx.objective();
              g.toast(a.name + ' взял(а) флаг соперника!');
            }
          }
        }
      }
      for (const [id, fi] of Object.entries(this.flagCarriers)) {
        const a = g.actors.find(x => x.id === Number(id));
        if (a) {
          const f = flags[fi];
          f.mesh.position.set(a.pos.x, a.pos.y + 2.1, a.pos.z);
        }
      }
      flags.forEach((f, i) => {
        if (this.flagAtHome[i]) f.mesh.position.set(f.x, f.y - 1, f.z);
      });
    }
  }
}

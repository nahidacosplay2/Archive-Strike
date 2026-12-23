// Weapons, abilities, giant laser beams, explosions & radial knockback physics.
import * as THREE from 'three';
import { sfx } from './audio.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export class CombatSystem {
  constructor(game) {
    this.game = game;
    this.scene = game.scene;
    this.fx = new THREE.Group();
    this.scene.add(this.fx);
    this.projectiles = [];
    this.beams = [];
    this.effects = [];
    this.time = 0;
  }

  /** Ray vs map colliders -> nearest distance */
  rayMap(origin, dir, maxDist) {
    let best = maxDist;
    let hit = false;
    for (const b of this.game.map.colliders) {
      // Slab method
      let tmin = 0, tmax = best;
      for (const axis of ['x', 'y', 'z']) {
        const d = dir[axis];
        const o = origin[axis];
        if (Math.abs(d) < 1e-6) {
          if (o < b.min[axis] || o > b.max[axis]) { tmin = 1e9; break; }
        } else {
          let t1 = (b.min[axis] - o) / d;
          let t2 = (b.max[axis] - o) / d;
          if (t1 > t2) [t1, t2] = [t2, t1];
          tmin = Math.max(tmin, t1);
          tmax = Math.min(tmax, t2);
          if (tmin > tmax) { tmin = 1e9; break; }
        }
      }
      if (tmin < best && tmin >= 0) { best = tmin; hit = true; }
    }
    return hit ? best : maxDist;
  }

  /** Ray vs actor capsule (approx cylinder) */
  rayActor(origin, dir, actor, maxDist, radius = 0.55) {
    const sc = actor.bossScale || 1;
    const r = radius * Math.max(1, sc * 0.72);
    const base = actor.pos.clone();
    const center = V(base.x, base.y + 0.9 * sc, base.z);
    const oc = origin.clone().sub(center);
    const a = dir.dot(dir);
    const b = 2 * oc.dot(dir);
    const c = oc.dot(oc) - r * r;
    const disc = b * b - 4 * a * c;
    if (disc < 0) return null;
    const t = (-b - Math.sqrt(disc)) / (2 * a);
    if (t < 0 || t > maxDist) return null;
    const p = origin.clone().addScaledVector(dir, t);
    if (p.y < base.y - 0.1 || p.y > base.y + 1.8 * sc) return null;
    return { t, point: p };
  }

  hitscan(actor, dir, damage, spread, pierce = false, knockback = 1.0, color = '#8ee2ff') {
    const origin = actor.eye();
    const d = dir.clone();
    if (spread > 0) {
      d.x += (Math.random() - 0.5) * spread * 2;
      d.y += (Math.random() - 0.5) * spread * 2;
      d.z += (Math.random() - 0.5) * spread * 2;
      d.normalize();
    }
    const maxDist = 120;
    const wallDist = this.rayMap(origin, d, maxDist);
    let end = origin.clone().addScaledVector(d, wallDist);
    const hits = [];
    for (const target of this.game.actors) {
      if (target === actor || !target.alive) continue;
      if (this.game.isFriendly(actor, target)) continue;
      const h = this.rayActor(origin, d, target, wallDist);
      if (h) hits.push({ target, ...h });
    }
    hits.sort((a, b) => a.t - b.t);
    const limit = pierce ? hits.length : Math.min(1, hits.length);
    for (let i = 0; i < limit; i++) {
      const h = hits[i];
      const falloff = pierce ? (1 - i * 0.1) : 1;
      h.target.takeDamage(damage * falloff, actor, 'shot');
      h.target.applyImpulse(d.clone().multiplyScalar(2.4 * knockback * actor.skin.knockback));
      this.spawnHitSpark(h.point, color);
      if (actor.isLocal) this.game.onHitMarker();
    }
    this.spawnTracer(origin.clone().addScaledVector(d, 0.5), end, color, pierce ? 0.06 : 0.025);
    return hits.length;
  }

  firePrimary(actor) {
    const s = actor.skin;
    if (actor.ammo <= 0 || actor.reloading || actor.fireCooldown > 0 || !actor.alive) return;
    // Launch Derby forces explosives
    const forced = this.game.mode.id === 'launch';
    actor.ammo--;
    actor.fireCooldown = s.rate * (this.game.chaosRapid ? 0.6 : 1);
    actor.fireAnim = 0.14;
    if (actor.isLocal) sfx.shoot(forced ? 'projectile' : s.fire);
    const dir = actor.aimDir();
    const dmgMult = this.game.mode.id === 'chaos' ? 1.15 : 1;

    if (forced || s.fire === 'projectile' || s.fire === 'homing') {
      const n = forced ? 1 : s.pellets;
      for (let i = 0; i < n; i++) {
        const d = dir.clone();
        const sp = s.spread + (forced ? 0.01 : 0);
        d.x += (Math.random() - 0.5) * sp * 2;
        d.y += (Math.random() - 0.5) * sp * 2;
        d.z += (Math.random() - 0.5) * sp * 2;
        d.normalize();
        this.spawnProjectile(actor, {
          pos: actor.eye().addScaledVector(d, 0.7),
          vel: d.multiplyScalar(forced ? 32 : Math.max(18, s.projectileSpeed || 28)),
          damage: (forced ? 48 : s.damage) * dmgMult,
          radius: forced ? 6.5 : (s.fire === 'homing' ? 2.6 : 3.0),
          impulse: forced ? 15 : 9,
          homing: s.fire === 'homing',
          explosive: true,
          color: s.color,
          life: 3.0,
        });
      }
    } else if (s.fire === 'beam') {
      this.hitscan(actor, dir, s.damage * dmgMult, s.spread, false, 1.1, s.color);
      // Beam fires persistent visual
      this.spawnBeam(actor.eye().addScaledVector(dir, 0.6), actor.eye().addScaledVector(dir, 45), s.color, 0.055, 0.09);
    } else if (s.fire === 'pierce') {
      this.hitscan(actor, dir, s.damage * dmgMult, s.spread, true, 1.35, s.color);
      this.spawnBeam(actor.eye().addScaledVector(dir, 0.6), actor.eye().addScaledVector(dir, 60), s.color, 0.12, 0.2);
      actor.applyImpulse(dir.clone().multiplyScalar(-3.2)); // recoil knockback for rail-jump!
    } else {
      for (let i = 0; i < s.pellets; i++) {
        this.hitscan(actor, dir, s.damage * dmgMult, s.spread, false, actor.skin.knockback, s.color);
      }
      if (s.pellets >= 6) actor.applyImpulse(dir.clone().multiplyScalar(-2.0));
    }
    if (actor.isLocal) this.game.net.send({ t: 'fire', id: actor.id, d: [dir.x, dir.y, dir.z], a: actor.ammo });
  }

  fireSecondary(actor) {
    if (!actor.alive || actor.cdSecondary > 0) return;
    actor.cdSecondary = actor.skin.knockback > 1.3 ? 3.2 : 4.5;
    const dir = actor.aimDir();
    sfx.shoot('projectile');
    this.spawnProjectile(actor, {
      pos: actor.eye().addScaledVector(dir, 0.8),
      vel: dir.multiplyScalar(22).add(V(0, 3, 0)),
      damage: 42, radius: 6.0, impulse: 14 * actor.skin.knockback,
      explosive: true, color: actor.skin.color, life: 3.5,
    });
    if (actor.isLocal) this.game.showAbility('Граната', actor.cdSecondary);
  }

  /** EX ability — Arisu Armored gets the huge continuous laser + flight */
  startEx(actor, holding = false) {
    if (!actor.alive || actor.cdEx > 0) return;
    const s = actor.skin;
    const isHyperLaser = s.ex.includes('ЛАЗЕР') || (s.character === 'Arisu' && s.style === 'Battle');
    if (isHyperLaser) {
      if (!holding) return;
      if (actor.laserCharge <= 0) { actor.laserCharge = 0.7; sfx.laserCharge(); this.game.showVoice(actor, 'Lobby_2_3'); }
      return;
    }
    actor.cdEx = 8.5;
    if (actor.isLocal) this.game.showVoice(actor, 'Gachaget');
    if (s.heal || s.ex.includes('Чайный') || s.ex.includes('перерыв') || s.ex.includes('Овации')) {
      actor.hp = Math.min(actor.maxHp, actor.hp + 45);
      actor.speedBoost = 5;
      this.explode(actor.pos.clone().add(V(0, 0.8, 0)), 6, 22, 13 * s.knockback, actor, s.color);
    } else if (s.ex.includes('залп') || s.ex.includes('Рой') || s.ex.includes('дождь') || s.ex.includes('Супернова')) {
      const dir = actor.aimDir();
      for (let i = 0; i < 6; i++) {
        const d = dir.clone().add(V((Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.5)).normalize();
        this.spawnProjectile(actor, { pos: actor.eye().addScaledVector(d, 0.7), vel: d.multiplyScalar(30), damage: 34, radius: 4.5, impulse: 11 * s.knockback, explosive: true, homing: true, color: s.color, life: 3 });
      }
      actor.applyImpulse(dir.clone().multiplyScalar(-7));
    } else if (s.ex.includes('Сквозной') || s.ex.includes('Пробой') || s.ex.includes('Режиссёр')) {
      const dir = actor.aimDir();
      this.spawnBeam(actor.eye(), actor.eye().addScaledVector(dir, 100), s.color, 0.55, 0.55);
      this.hitscan(actor, dir, 130, 0, true, 2.2, s.color);
      actor.applyImpulse(dir.clone().multiplyScalar(-6));
    } else {
      this.explode(actor.pos.clone().add(V(0, 0.5, 0)), 8.5, 65, 17 * s.knockback, actor, s.color);
    }
    if (actor.isLocal) this.game.showAbility(s.ex.slice(0, 14), actor.cdEx);
    this.game.net.send({ t: 'ex', id: actor.id });
  }

  /** Q ability: dash / heal / flight boost / teleport */
  useAbility(actor) {
    if (!actor.alive || actor.cdAbility > 0) return;
    const s = actor.skin;
    actor.cdAbility = 3.2;
    const dir = actor.aimDir();
    const flat = V(dir.x, 0, dir.z).normalize();
    if (s.flight) {
      // Arisu Armored: burst flight thrusters
      actor.vel.y = Math.max(actor.vel.y, 10.5);
      actor.applyImpulse(flat.multiplyScalar(11));
      actor.fuel = Math.min(100, actor.fuel + 45);
      this.spawnBurst(actor.pos.clone().add(V(0, 0.4, 0)), '#7ce4ff', 1.4);
    } else if (s.perks.some(p => p.toLowerCase().includes('лечен') || p.toLowerCase().includes('ремонт') || p.toLowerCase().includes('аур'))) {
      actor.hp = Math.min(actor.maxHp, actor.hp + 32);
      actor.shield = Math.min(60, actor.shield + 25);
      this.spawnBurst(actor.pos.clone().add(V(0, 0.8, 0)), '#8affd0', 1.6);
    } else if (s.perks.some(p => p.toLowerCase().includes('телепорт'))) {
      const dest = actor.pos.clone().addScaledVector(flat, 8);
      actor.pos.copy(dest);
      this.explode(actor.pos.clone(), 3, 12, 7, actor, s.color);
    } else {
      actor.applyImpulse(flat.multiplyScalar(16));
      actor.vel.y = Math.max(actor.vel.y, 2.2);
      this.spawnBurst(actor.pos.clone().add(V(0, 0.5, 0)), s.color, 1.1);
    }
    sfx.dash();
    if (actor.isLocal) this.game.showAbility(s.ability.slice(0, 14), actor.cdAbility);
  }

  explode(pos, radius, damage, impulse, owner, color = '#ff9b5c') {
    sfx.explosion();
    this.spawnExplosion(pos, radius, color);
    this.game.shake(Math.min(1.0, radius / 9));
    // Chain-detonate barrels
    for (const b of this.game.map.barrelObjs) {
      if (b.alive && b.pos.distanceTo(pos) < radius * 1.15) {
        b.alive = false;
        b.mesh.visible = false;
        setTimeout(() => this.explode(b.pos.clone(), 7.2, 55, 16, owner, '#ff6b4a'), 65);
      }
    }
    for (const a of this.game.actors) {
      if (!a.alive) continue;
      const center = a.pos.clone().add(V(0, 0.85, 0));
      const delta = center.sub(pos);
      const dist = Math.max(0.25, delta.length());
      if (dist > radius) continue;
      const f = 1 - dist / radius;
      const dir = delta.normalize();
      if (dir.lengthSq() < 0.01) dir.set(0, 1, 0);
      const kb = impulse * f * (this.game.chaosKnockback ? 2.0 : 1.0) * (owner ? owner.skin.knockback : 1);
      a.applyImpulse(dir.multiplyScalar(kb).add(V(0, 2.4 * f, 0)));
      if (a !== owner || dist > 1.2) {
        const dmg = damage * f * (this.game.mode.id === 'chaos' ? 1.2 : 1);
        a.takeDamage(dmg, owner || a, 'explosion');
      }
    }
    if (this.game.net.isOnline) {
      this.game.net.send({ t: 'boom', p: [pos.x, pos.y, pos.z], r: radius, c: color });
    }
  }

  spawnProjectile(actor, cfg) {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 10, 8),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(cfg.color) })
    );
    mesh.position.copy(cfg.pos);
    this.fx.add(mesh);
    this.projectiles.push({ ...cfg, owner: actor, mesh, age: 0 });
  }

  spawnTracer(a, b, color, width = 0.03, life = 0.08) {
    const dir = b.clone().sub(a);
    const len = dir.length();
    if (len < 0.05) return;
    const m = new THREE.Mesh(
      new THREE.CylinderGeometry(width, width, len, 6),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color), transparent: true, opacity: 0.85 })
    );
    m.position.copy(a).addScaledVector(dir, 0.5);
    m.quaternion.setFromUnitVectors(V(0, 1, 0), dir.normalize());
    this.fx.add(m);
    this.effects.push({ mesh: m, life, max: life, shrink: false });
  }

  spawnBeam(a, b, color, width = 0.3, life = 0.2) {
    this.spawnTracer(a, b, color, width, life);
    const glow = new THREE.Mesh(
      new THREE.CylinderGeometry(width * 2.6, width * 2.6, b.distanceTo(a), 8),
      new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffffff'), transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    glow.position.copy(a).add(b).multiplyScalar(0.5);
    glow.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
    this.fx.add(glow);
    this.effects.push({ mesh: glow, life, max: life, shrink: false });
  }

  spawnExplosion(pos, radius, color = '#ff9b5c') {
    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.4, 16, 12),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    ball.position.copy(pos);
    this.fx.add(ball);
    this.effects.push({ mesh: ball, life: 0.34, max: 0.34, grow: radius * 1.35 });
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.5, 0.09, 8, 28),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 })
    );
    ring.position.copy(pos);
    ring.rotation.x = Math.PI / 2;
    this.fx.add(ring);
    this.effects.push({ mesh: ring, life: 0.38, max: 0.38, grow: radius * 2.5 });
  }

  spawnBurst(pos, color, scale = 1) {
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(0.3 * scale, 10, 8),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color), transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    m.position.copy(pos);
    this.fx.add(m);
    this.effects.push({ mesh: m, life: 0.25, max: 0.25, grow: 3 * scale });
  }

  spawnHitSpark(pos, color) {
    this.spawnBurst(pos, color, 0.55);
  }

  update(dt) {
    this.time += dt;
    // Projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.age += dt;
      if (p.homing) {
        let best = null, bd = 30;
        for (const a of this.game.actors) {
          if (!a.alive || a === p.owner || this.game.isFriendly(p.owner, a)) continue;
          const d = a.pos.clone().add(V(0, 0.9, 0)).sub(p.pos);
          if (d.length() < bd) { bd = d.length(); best = d.normalize(); }
        }
        if (best) p.vel.addScaledVector(best, 34 * dt).normalize().multiplyScalar(Math.max(24, p.vel.length()));
      }
      p.vel.y -= (p.homing ? 2.5 : 9.0) * dt;
      const prev = p.pos.clone();
      p.pos.addScaledVector(p.vel, dt);
      p.mesh.position.copy(p.pos);
      // Trail
      this.spawnTracer(prev, p.pos, p.color, 0.045, 0.11);
      const wallDist = this.rayMap(prev, p.pos.clone().sub(prev).normalize(), prev.distanceTo(p.pos) + 0.25);
      let boom = wallDist < prev.distanceTo(p.pos) + 0.22;
      if (!boom) {
        for (const a of this.game.actors) {
          if (!a.alive || a === p.owner) continue;
          if (this.game.isFriendly(p.owner, a)) continue;
          const c = a.pos.clone().add(V(0, 0.85, 0));
          if (c.distanceTo(p.pos) < 0.85) { boom = true; break; }
        }
      }
      if (boom || p.age > p.life || p.pos.y < -20) {
        if (p.explosive && boom) this.explode(p.pos, p.radius, p.damage, p.impulse, p.owner, p.color);
        this.fx.remove(p.mesh);
        p.mesh.geometry.dispose(); p.mesh.material.dispose();
        this.projectiles.splice(i, 1);
      }
    }
    // Visual effects
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const e = this.effects[i];
      e.life -= dt;
      const t = Math.max(0, e.life / e.max);
      if (e.mesh.material) e.mesh.material.opacity *= (0.92 + 0.08 * t);
      if (e.grow) e.mesh.scale.setScalar(1 + (1 - t) * e.grow);
      if (e.life <= 0) {
        this.fx.remove(e.mesh);
        e.mesh.geometry.dispose(); e.mesh.material.dispose();
        this.effects.splice(i, 1);
      }
    }
  }

  clear() {
    for (const p of this.projectiles) { this.fx.remove(p.mesh); }
    for (const e of this.effects) { this.fx.remove(e.mesh); }
    this.projectiles = []; this.effects = [];
  }
}

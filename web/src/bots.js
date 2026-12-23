// Dynamic, chaotic bot AI — strafes, bunny-hops, rocket-jumps, fires EX abilities.
import * as THREE from 'three';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export class BotBrain {
  constructor(actor, game, difficulty = 1) {
    this.a = actor;
    this.game = game;
    this.difficulty = difficulty; // 0 easy, 1 normal, 2 hard, 3 chaos
    this.strafeDir = Math.random() < 0.5 ? 1 : -1;
    this.strafeTimer = 0;
    this.jumpTimer = 0;
    this.abilityTimer = 1 + Math.random() * 2;
    this.think = 0;
    this.target = null;
  }

  update(dt) {
    const a = this.a;
    if (!a.alive) return { forward: 0, right: 0, jump: false, dash: false, fire: false, ex: false, secondary: false };
    this.think -= dt;
    this.strafeTimer -= dt;
    this.jumpTimer -= dt;
    this.abilityTimer -= dt;

    // Pick nearest living enemy
    let best = null, bd = 1e9;
    for (const other of this.game.actors) {
      if (!other.alive || other === a || this.game.isFriendly(a, other)) continue;
      const d = a.pos.distanceTo(other.pos);
      if (d < bd) { bd = d; best = other; }
    }
    this.target = best;
    let forward = 0, right = 0, jump = false, dash = false, fire = false, ex = false, secondary = false;

    // Objective steering
    let goal = best ? best.pos.clone() : null;
    if (this.game.mode.id === 'ctf' || this.game.mode.id === 'control') {
      const obj = this.game.mode.objectiveForBot(a, best);
      if (obj) goal = obj;
    }
    if (!goal) {
      const sp = this.game.map.spawns.ffa[Math.floor(Math.random() * this.game.map.spawns.ffa.length)];
      goal = V(sp[0], sp[1], sp[2]);
    }

    if (goal) {
      const d = goal.clone().sub(a.pos);
      const flat = V(d.x, 0, d.z);
      const dist = flat.length();
      const desiredYaw = Math.atan2(-flat.x, -flat.z);
      let diff = desiredYaw - a.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      a.yaw += diff * Math.min(1, dt * (4 + this.difficulty * 1.6));
      a.pitch = THREE.MathUtils.clamp(Math.atan2(d.y + 0.9, dist), -0.9, 0.9);

      if (dist > 4.5) forward = 1;
      else if (dist < 2.2) forward = -0.4;
      if (this.strafeTimer <= 0) { this.strafeDir = -this.strafeDir; this.strafeTimer = 0.8 + Math.random() * 1.5; }
      right = this.strafeDir * 0.85;
    }

    // Bunny-hop & flight
    if (this.jumpTimer <= 0 && (forward > 0 || a.skin.flight || this.game.mode.id === 'sakura_void')) {
      jump = true;
      this.jumpTimer = 0.35 + Math.random() * 0.5;
    }
    if (a.skin.flight && a.fuel > 20 && a.pos.y < 5) jump = true;

    // Shooting with accuracy based on difficulty
    if (best && bd < 55) {
      fire = true;
      const aim = best.pos.clone().add(V(0, 1.0, 0)).sub(a.eye()).normalize();
      const err = (3 - this.difficulty) * 0.025 + (bd > 25 ? 0.02 : 0);
      aim.x += (Math.random() - 0.5) * err;
      aim.y += (Math.random() - 0.5) * err;
      aim.z += (Math.random() - 0.5) * err;
      a.yaw = Math.atan2(-aim.x, -aim.z);
      a.pitch = Math.asin(THREE.MathUtils.clamp(aim.y, -1, 1));
    }

    // Abilities & explosives (including self-knockback jumps!)
    if (this.abilityTimer <= 0 && best) {
      this.abilityTimer = 2.2 + Math.random() * 2.5;
      if (a.cdEx <= 0 && bd < 24 && Math.random() < 0.45) ex = true;
      else if (a.cdAbility <= 0) { dash = true; }
      else if (a.cdSecondary <= 0 && bd < 28 && Math.random() < 0.55) secondary = true;
    }
    // Self rocket-jump when low or stuck
    if (a.grounded && a.vel.y < 0.5 && a.cdSecondary <= 0 && Math.random() < 0.002 * (this.difficulty + 1)) {
      a.pitch = -1.2; secondary = true;
    }

    return { forward, right, jump, dash, fire, ex, secondary, reload: a.ammo <= 0 };
  }
}

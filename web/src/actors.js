// Actors: physics (bunny-hop, air-strafe, explosion knockback, flight), damage, GLB rendering
import * as THREE from 'three';
import { spawnModel } from './models.js';
import { sfx } from './audio.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export class Actor {
  constructor(game, cfg) {
    this.game = game;
    this.id = cfg.id;
    this.name = cfg.name || 'Student';
    this.skin = cfg.skin;
    this.team = cfg.team ?? 0;
    this.isLocal = !!cfg.isLocal;
    this.isBot = !!cfg.isBot;
    this.isBoss = !!cfg.isBoss;
    this.bossScale = cfg.scale || 1;
    this.pos = V(...(cfg.spawn || [0, 0, 0]));
    this.vel = V();
    this.yaw = cfg.yaw || 0;
    this.pitch = 0;
    this.maxHp = this.skin.hp;
    this.hp = this.maxHp;
    this.shield = (this.skin.perks || []).some(p => p.includes('Щит')) ? 35 : 0;
    this.alive = true;
    this.ammo = this.skin.mag;
    this.reloading = false;
    this.reloadT = 0;
    this.fireCooldown = 0;
    this.fireAnim = 0;
    this.cdSecondary = 0;
    this.cdAbility = 0;
    this.cdEx = 0;
    this.laserCharge = 0;
    this.laserActive = false;
    this.fuel = 100;
    this.grounded = false;
    this.bhopTimer = 0;
    this.jumpHeld = false;
    this.wish = V();
    this.speedBoost = 0;
    this.dash = 0;
    this.respawnTimer = 0;
    this.kills = 0;
    this.deaths = 0;
    this.score = 0;
    this.streak = 0;
    this.damageDone = 0;
    this.modelInst = null;
    this.modelGroup = new THREE.Group();
    game.scene.add(this.modelGroup);
    this.loadVisual();
  }

  async loadVisual() {
    const inst = await spawnModel(this.skin.file, { onProgress: () => {} });
    if (!this.alive && !this.modelInst) { inst.dispose(); return; }
    if (this.bossScale > 1) inst.root.scale.multiplyScalar(this.bossScale);
    this.modelInst = inst;
    this.modelGroup.add(inst.root);
    // Team-colored halo ring above head (larger glowing source circle for bosses)
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.28 * (this.isBoss ? 1.6 : 1), 0.045 * (this.isBoss ? 1.5 : 1), 6, 24),
      new THREE.MeshBasicMaterial({ color: this.isBoss ? this.skin.color : this.game.teamColor(this.team), transparent: true, opacity: 0.9 })
    );
    halo.rotation.x = Math.PI / 2;
    halo.position.y = this.isBoss ? 2.05 * this.bossScale + 0.35 : 1.84;
    this.modelGroup.add(halo);
    this.halo = halo;
    if (this.isBoss) {
      const aura = new THREE.Mesh(
        new THREE.TorusGeometry(1.5, 0.055, 8, 40),
        new THREE.MeshBasicMaterial({ color: this.skin.color, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending })
      );
      aura.rotation.x = Math.PI / 2;
      aura.position.y = 0.12;
      aura.name = 'BossAura';
      this.modelGroup.add(aura);
    }
  }

  eye() { return V(this.pos.x, this.pos.y + 1.48 * this.bossScale, this.pos.z); }
  aimDir() {
    const cp = Math.cos(this.pitch);
    return V(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp).normalize();
  }

  applyImpulse(v) {
    this.vel.add(v);
    this.grounded = false;
    if (v.length() > 2) this.bhopTimer = 0.14;
  }

  takeDamage(dmg, source, kind = 'shot') {
    if (!this.alive || dmg <= 0) return;
    if (this.game.mode.id === 'training' && this.isLocal && kind === 'self') return;
    let remain = dmg;
    if (this.shield > 0) {
      const absorbed = Math.min(this.shield, remain);
      this.shield -= absorbed;
      remain -= absorbed;
    }
    this.hp -= remain;
    if (this.isLocal) {
      this.game.damageFlash();
      sfx.damage();
    }
    if (source && source !== this) source.damageDone += dmg;
    if (this.hp <= 0) {
      this.die(source, kind);
    }
  }

  die(source, kind) {
    if (!this.alive) return;
    this.alive = false;
    this.deaths++;
    this.respawnTimer = this.game.mode.id === 'blitz' ? 999 : (this.game.mode.id === 'training' ? 2.0 : 2.4);
    this.modelGroup.visible = false;
    this.game.combat.spawnExplosion(this.pos.clone().add(V(0, 0.8, 0)), 3.2, this.skin.color);
    if (source && source !== this) {
      source.kills++;
      source.streak++;
      source.score += 1;
      if (source.isLocal) {
        sfx.kill();
        this.game.killBanner(this.name, source.streak >= 3 ? `СЕРИЯ x${source.streak}!` : 'ЕЛИМИНАЦИЯ');
      }
      if (this.game.isFriendly(source, this)) this.game.addKillFeed(`${source.name} ✕ ${this.name} (friendly)`, '#ffb36b');
      else this.game.addKillFeed(`${source.name} ✕ ${this.name}`, source.skin.color);
      this.game.onKill(source, this, kind);
    } else {
      this.game.addKillFeed(`${this.name} вылетел(а)`, '#ff8d8d');
      this.game.onKill(null, this, kind);
    }
  }

  respawn(spawnPos) {
    this.alive = true;
    this.hp = this.maxHp;
    this.shield = (this.skin.perks || []).some(p => p.includes('Щит')) ? 35 : 0;
    this.ammo = this.skin.mag;
    this.reloading = false;
    this.cdSecondary = 0; this.cdAbility = 0; this.cdEx = 0;
    this.fuel = 100; this.vel.set(0, 0, 0); this.streak = 0;
    if (spawnPos) this.pos.set(spawnPos[0], spawnPos[1], spawnPos[2]);
    this.modelGroup.visible = true;
    this.game.voiceFor(this);
  }

  /** Quake/Ultrakill-flavoured movement with bunny-hopping & explosive surfing */
  physics(dt, input) {
    const P = this.game.catalog.physics;
    const speedCap = Math.min(P.maxBhopSpeed, P.maxGroundSpeed + this.bhopTimer * 40 + (this.speedBoost > 0 ? 3.2 : 0));
    const accel = this.grounded ? P.groundAccel : P.airAccel;
    const s = this.skin;
    const mult = this.speedBoost > 0 ? 1.28 : 1.0;

    // Wish direction from yaw + input
    const fwd = V(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = V(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    this.wish = fwd.multiplyScalar(input.forward).add(right.multiplyScalar(input.right));
    if (this.wish.lengthSq() > 1) this.wish.normalize();

    if (this.grounded && this.dash <= 0) {
      // Ground friction
      const sp = Math.hypot(this.vel.x, this.vel.z);
      if (sp > 0) {
        const drop = Math.max(sp, 2.4) * P.friction * dt;
        const k = Math.max(0, sp - drop) / sp;
        this.vel.x *= k; this.vel.z *= k;
      }
    } else {
      this.vel.x *= (1 - P.airFriction * dt);
      this.vel.z *= (1 - P.airFriction * dt);
    }

    // Air-strafe acceleration preserving momentum
    const current = this.vel.x * this.wish.x + this.vel.z * this.wish.z;
    const addSpeed = speedCap * mult - current;
    if (addSpeed > 0 && this.wish.lengthSq() > 0) {
      const aSpeed = Math.min(accel * dt * mult, addSpeed);
      this.vel.x += this.wish.x * aSpeed;
      this.vel.z += this.wish.z * aSpeed;
    }

    // Dash / slide impulse
    if (input.dash && this.dash <= 0 && this.cdAbility > 0.3) {
      const d = this.wish.lengthSq() > 0.1 ? this.wish.clone() : V(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      this.applyImpulse(d.multiplyScalar(P.dashSpeed - Math.hypot(this.vel.x, this.vel.z) * 0.35));
      this.dash = 0.18;
      this.cdAbility = 1.4;
      sfx.dash();
    }

    // Jump / bunny-hop / flight
    const jumpBase = s.jump || P.jumpSpeed;
    if (input.jump && this.grounded) {
      this.vel.y = jumpBase;
      this.grounded = false;
      this.bhopTimer = P.bhopWindow;
      sfx.jump();
    } else if (!input.jump && this.jumpHeld && !this.grounded && this.vel.y > 3) {
      this.vel.y *= 0.55; // variable jump height
    }
    this.jumpHeld = input.jump;

    const canFly = s.flight || s.perks.some(p => p.toLowerCase().includes('полёт'));
    if (canFly && input.jump && !this.grounded && this.fuel > 0) {
      this.vel.y += 26 * dt;
      this.fuel = Math.max(0, this.fuel - 28 * dt);
      const dir = this.aimDir();
      this.vel.addScaledVector(V(dir.x, 0, dir.z), 6 * dt);
    } else if (this.grounded) {
      this.fuel = Math.min(100, this.fuel + 45 * dt);
    }

    // Gravity (reduced in chaos low-grav mutation)
    this.vel.y -= (P.gravity * (this.game.chaosLowGrav ? 0.42 : 1)) * dt;
    this.vel.y = Math.max(-42, this.vel.y);

    // Move & resolve collisions axis by axis
    const radius = P.playerRadius, height = P.playerHeight;
    const cols = this.game.map.colliders;
    const resolve = (axis) => {
      const prev = this.pos[axis];
      this.pos[axis] += this.vel[axis] * dt;
      for (const b of cols) {
        if (this.pos.x + radius <= b.min.x || this.pos.x - radius >= b.max.x) continue;
        if (this.pos.z + radius <= b.min.z || this.pos.z - radius >= b.max.z) continue;
        if (this.pos.y + height <= b.min.y || this.pos.y >= b.max.y) continue;
        // Step-up small ledges
        if (axis !== 'y' && b.max.y - this.pos.y <= 0.36 && b.max.y - this.pos.y > 0) {
          this.pos.y = b.max.y + 0.001;
          this.grounded = true;
          continue;
        }
        if (axis === 'y') {
          if (this.vel.y <= 0 && prev >= b.max.y - 0.12) {
            this.pos.y = b.max.y;
            if (!this.grounded && this.bhopTimer > 0 && input.jump) {
              // Perfect bunny-hop: preserve + slightly boost speed
              const h = Math.hypot(this.vel.x, this.vel.z);
              if (h > 2) {
                const k = Math.min(1.08, (h + 0.55) / h);
                this.vel.x *= k; this.vel.z *= k;
              }
              this.vel.y = jumpBase;
              this.bhopTimer = P.bhopWindow;
              sfx.jump();
            } else {
              this.vel.y = 0;
              this.grounded = true;
            }
          } else if (this.vel.y > 0 && prev + height <= b.min.y + 0.12) {
            this.pos.y = b.min.y - height - 0.001;
            this.vel.y = 0;
          }
        } else if (axis === 'x') {
          this.pos.x = this.vel.x > 0 ? b.min.x - radius - 0.001 : b.max.x + radius + 0.001;
          this.vel.x = 0;
        } else if (axis === 'z') {
          this.pos.z = this.vel.z > 0 ? b.min.z - radius - 0.001 : b.max.z + radius + 0.001;
          this.vel.z = 0;
        }
      }
    };
    this.grounded = false;
    resolve('y'); resolve('x'); resolve('z');

    // Jump pads
    for (const p of this.game.map.padMeshes) {
      if (Math.hypot(this.pos.x - p.x, this.pos.z - p.z) < 1.5 && Math.abs(this.pos.y - p.y) < 0.8 && this.vel.y < 4) {
        this.vel.y = p.power;
        this.grounded = false;
        this.bhopTimer = 0.14;
        sfx.jump();
      }
    }

    // Void fall death
    if (this.pos.y < -13) {
      this.takeDamage(9999, null, 'void');
    }

    // Timers
    this.bhopTimer = Math.max(0, this.bhopTimer - dt);
    this.dash = Math.max(0, this.dash - dt);
    this.speedBoost = Math.max(0, this.speedBoost - dt);
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.fireAnim = Math.max(0, this.fireAnim - dt);
    this.cdSecondary = Math.max(0, this.cdSecondary - dt);
    this.cdAbility = Math.max(0, this.cdAbility - dt);
    this.cdEx = Math.max(0, this.cdEx - dt);
    if (this.reloading) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) { this.reloading = false; this.ammo = this.skin.mag; }
    }
  }

  updateVisual(dt, thirdPerson) {
    if (!this.alive) return;
    this.modelGroup.visible = !this.isLocal || thirdPerson;
    this.modelGroup.position.copy(this.pos);
    this.modelGroup.rotation.y = this.yaw;
    if (this.modelInst) {
      const speed = Math.hypot(this.vel.x, this.vel.z);
      this.modelInst.update(dt, { speed, flying: !this.grounded && this.vel.y > 1 });
    }
    if (this.halo) this.halo.rotation.z += dt * 1.4;
  }

  dispose() {
    if (this.modelInst) this.modelInst.dispose();
    this.game.scene.remove(this.modelGroup);
  }
}

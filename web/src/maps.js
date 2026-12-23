// Builds the 12 handcrafted maps from shared/catalog.json
import * as THREE from 'three';

function mat(hex, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(hex || '#dcecff'),
    roughness: opts.roughness ?? 0.68,
    metalness: opts.metalness ?? 0.05,
    emissive: opts.emissive ? new THREE.Color(opts.emissive) : new THREE.Color(0x000000),
    emissiveIntensity: opts.emissiveIntensity ?? 0.25,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
  });
}

export function buildMap(scene, mapDef, effectsGroup) {
  const world = new THREE.Group();
  scene.add(world);
  scene.background = new THREE.Color(mapDef.sky);
  scene.fog = new THREE.Fog(mapDef.sky, 45, 165);

  // Bright blue-archive lighting
  scene.add(new THREE.HemisphereLight(0xffffff, new THREE.Color(mapDef.ground), 1.45));
  const sun = new THREE.DirectionalLight(0xfff6e8, 1.25);
  sun.position.set(34, 62, 24);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -55; sun.shadow.camera.right = 55;
  sun.shadow.camera.top = 55; sun.shadow.camera.bottom = -55;
  sun.shadow.camera.far = 160;
  sun.shadow.bias = -0.0008;
  scene.add(sun);

  const colliders = [];
  const padMeshes = [];
  const barrelObjs = [];
  const pointObjs = [];

  // Decorative sky rings / floating stars
  const deco = new THREE.Group();
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const r = 38 + (i % 4) * 12;
    const star = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.55 + (i % 3) * 0.25),
      mat(i % 3 === 0 ? mapDef.accent : '#ffffff', { emissive: mapDef.accent, emissiveIntensity: 0.45, roughness: 0.3 })
    );
    star.position.set(Math.cos(a) * r, 12 + (i % 7) * 3.5, Math.sin(a) * r);
    deco.add(star);
  }
  world.add(deco);

  // Solid geometry + KBG-style architectural decoration (windows, banners, neon trims)
  const DECOR_KINDS = new Set(['decor', 'banner', 'window', 'lantern', 'stripe', 'sign']);
  for (const b of mapDef.boxes) {
    const isDecor = DECOR_KINDS.has(b.kind);
    const isWall = b.kind === 'wall';
    let material;
    if (b.kind === 'window') {
      material = mat(b.color || '#9be4ff', { emissive: b.color || '#7ce4ff', emissiveIntensity: 1.5, roughness: 0.15 });
    } else if (b.kind === 'lantern') {
      material = mat(b.color || '#ffb36b', { emissive: '#ff9d4a', emissiveIntensity: 1.7, roughness: 0.3 });
    } else if (b.kind === 'banner') {
      material = mat(b.color || mapDef.accent, { emissive: b.color || mapDef.accent, emissiveIntensity: 0.45, roughness: 0.5 });
    } else if (isDecor) {
      material = mat(b.color || mapDef.accent, { emissive: b.color || mapDef.accent, emissiveIntensity: 0.85, roughness: 0.25 });
    } else {
      material = mat(b.color || mapDef.ground, { roughness: isWall ? 0.55 : 0.72 });
    }
    const m = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), material);
    m.position.set(b.x, b.y, b.z);
    m.castShadow = !isDecor && !isWall;
    m.receiveShadow = !isDecor;
    world.add(m);

    // Glowing halo around lanterns
    if (b.kind === 'lantern') {
      const glow = new THREE.Mesh(
        new THREE.SphereGeometry(0.55, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0xffc480, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      glow.position.set(b.x, b.y, b.z);
      world.add(glow);
    }

    // Cute blue rim highlight on solid platforms
    if (!isDecor && !isWall && b.w >= 5 && b.d >= 5 && b.h >= 0.9) {
      const rim = new THREE.Mesh(
        new THREE.BoxGeometry(b.w + 0.12, 0.1, b.d + 0.12),
        mat(mapDef.accent, { emissive: mapDef.accent, emissiveIntensity: 0.55 })
      );
      rim.position.set(b.x, b.y + b.h / 2 + 0.02, b.z);
      world.add(rim);
    }
    if (!isDecor) {
      colliders.push({
        min: new THREE.Vector3(b.x - b.w / 2, b.y - b.h / 2, b.z - b.d / 2),
        max: new THREE.Vector3(b.x + b.w / 2, b.y + b.h / 2, b.z + b.d / 2),
      });
    }
  }

  // Jump pads
  for (const p of mapDef.jumpPads) {
    const [x, y, z, power] = p;
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(1.55, 1.7, 0.18, 24),
      mat('#52d6ff', { emissive: '#3eb8ff', emissiveIntensity: 0.9, roughness: 0.25 })
    );
    disc.position.set(x, y + 0.08, z);
    world.add(disc);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.3, 0.08, 8, 28),
      mat('#ffffff', { emissive: '#a0e8ff', emissiveIntensity: 1.2 })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.set(x, y + 0.2, z);
    world.add(ring);
    padMeshes.push({ x, y, z, power, ring });
  }

  // Explosive barrels (chain detonation + rocket-jump fuel!)
  for (const bp of mapDef.barrels) {
    const [x, y, z] = bp;
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.42, 1.1, 14),
      mat('#ff7d5c', { emissive: '#ff3d2e', emissiveIntensity: 0.25, metalness: 0.25 })
    );
    body.position.y = 0.65;
    body.castShadow = true;
    const stripe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.435, 0.435, 0.22, 14),
      mat('#ffe07a', { emissive: '#ffaa00', emissiveIntensity: 0.45 })
    );
    stripe.position.y = 0.75;
    g.add(body, stripe);
    g.position.set(x, y, z);
    world.add(g);
    barrelObjs.push({ pos: new THREE.Vector3(x, y + 0.6, z), alive: true, mesh: g });
  }

  // Control point rings
  for (const cp of mapDef.controlPoints) {
    const [x, y, z, r] = cp;
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(r, 0.12, 8, 48),
      mat('#7dd2ff', { emissive: '#3ea4ff', emissiveIntensity: 0.9 })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.set(x, y + 0.1, z);
    world.add(ring);
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(r, r, 5, 32, 1, true),
      mat('#8ed8ff', { emissive: '#48baff', emissiveIntensity: 0.5, transparent: true, opacity: 0.09 })
    );
    beam.position.set(x, y + 2.5, z);
    world.add(beam);
    pointObjs.push({ x, y, z, r, ring, beam, owner: -1, progress: 0 });
  }

  // Flag pedestals
  const flagObjs = (mapDef.flags || []).map((f, i) => {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 8), mat('#dceeff'));
    pole.position.y = 1.3;
    const cloth = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.55, 0.06), mat(i === 0 ? '#2c9cff' : '#ff6299', { emissive: i === 0 ? '#2c9cff' : '#ff6299', emissiveIntensity: 0.5 }));
    cloth.position.set(0.45, 2.2, 0);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.0, 0.18, 20), mat(i === 0 ? '#2c9cff' : '#ff6299', { emissive: i === 0 ? '#2c9cff' : '#ff6299', emissiveIntensity: 0.4 }));
    base.position.y = 0.09;
    g.add(pole, cloth, base);
    g.position.set(f[0], f[1] - 1, f[2]);
    world.add(g);
    return { x: f[0], y: f[1], z: f[2], team: i, mesh: g, cloth, taken: false };
  });

  // Void floor warning for Sakura Void
  if (mapDef.id === 'sakura_void') {
    const voidGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(140, 140),
      new THREE.MeshBasicMaterial({ color: 0xff9ce0, transparent: true, opacity: 0.18 })
    );
    voidGlow.rotation.x = -Math.PI / 2;
    voidGlow.position.y = -12;
    world.add(voidGlow);
  }

  return {
    world, colliders, padMeshes, barrelObjs, pointObjs, flagObjs,
    update(dt, time) {
      deco.rotation.y += dt * 0.035;
      for (const p of padMeshes) p.ring.scale.setScalar(1 + Math.sin(time * 5 + p.x) * 0.07);
      for (const cp of pointObjs) {
        cp.ring.rotation.z += dt * 0.6;
        const c = cp.owner === 0 ? 0x2c9cff : cp.owner === 1 ? 0xff6299 : 0x7dd2ff;
        cp.ring.material.color.setHex(c);
        cp.ring.material.emissive.setHex(c);
      }
      for (const f of flagObjs) f.cloth.rotation.y = Math.sin(time * 3 + f.team) * 0.25;
    },
    dispose() {
      scene.remove(world);
      world.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    }
  };
}

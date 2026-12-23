// Loads the user's original Blue Archive .glb models (289) with skin/animation support.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

const loader = new GLTFLoader();
const cache = new Map();       // fileName -> Promise<{scene, animations}>
const RAW_FALLBACK = 'https://raw.githubusercontent.com/nahidacosplay2/Archive-Strike/main/BlueArchiveModels-main/';

export function modelUrl(fileName) {
  const local = new URL('../BlueArchiveModels-main/' + encodeURIComponent(fileName), document.baseURI).href;
  return local;
}

function tryLoad(url) {
  return new Promise((resolve, reject) => {
    loader.load(url, gltf => resolve(gltf), undefined, reject);
  });
}

export async function loadModel(fileName, onProgress) {
  const key = fileName;
  if (cache.has(key)) return cache.get(key);
  const p = (async () => {
    const GENERATED_BOSS = new Set([
      'Ein.glb', 'Sof.glb', 'Ohr.glb', 'Binah.glb', 'Chesed.glb', 'Hod.glb', 'Kether.glb',
      'Geburah.glb', 'Chokmah.glb', 'Tiphareth.glb', 'Yesod.glb', 'Daath.glb',
      'Malkuth.glb', 'Decagrammaton.glb',
    ]);
    const enc = encodeURIComponent(fileName);
    const candidates = GENERATED_BOSS.has(fileName)
      ? [new URL('../GeneratedBosses/' + enc, document.baseURI).href, './bosses/' + enc]
      : [modelUrl(fileName), './models/' + enc, RAW_FALLBACK + enc];
    let lastErr;
    for (const url of candidates) {
      try {
        if (onProgress) onProgress(url);
        const gltf = await tryLoad(url);
        // User GLBs are Z-up; generated Decagrammaton models are standard Y-up glTF
        const root = gltf.scene;
        const json = gltf.parser && gltf.parser.json;
        const isYUp = json && json.asset && json.asset.extras && json.asset.extras.up === 'Y';
        if (!isYUp) root.rotation.x = -Math.PI / 2;
        root.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(root);
        const size = new THREE.Vector3();
        box.getSize(size);
        const height = Math.max(0.1, size.y);
        const scale = THREE.MathUtils.clamp(1.62 / height, 0.45, 2.2);
        root.scale.multiplyScalar(scale);
        root.updateMatrixWorld(true);
        const box2 = new THREE.Box3().setFromObject(root);
        root.position.y -= box2.min.y;
        root.traverse(o => {
          if (o.isMesh) {
            o.frustumCulled = true;
            if (o.material) {
              if (o.material.map) o.material.map.anisotropy = 4;
              o.material.side = THREE.DoubleSide;
            }
          }
        });
        return { scene: root, animations: gltf.animations || [] };
      } catch (e) { lastErr = e; }
    }
    // Fallback proxy so the game never breaks if a model fails to download
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.28, 0.9, 4, 8),
      new THREE.MeshStandardMaterial({ color: 0x66c6ff, roughness: 0.5 })
    );
    body.position.y = 0.85;
    g.add(body);
    return { scene: g, animations: [], error: lastErr };
  })();
  cache.set(key, p);
  return p;
}

function pickClip(clips, patterns) {
  for (const pat of patterns) {
    const found = clips.find(c => c.name.toLowerCase().includes(pat));
    if (found) return found;
  }
  return clips[0] || null;
}

/** Create a live animated instance of an original user GLB model. */
export async function spawnModel(fileName, opts = {}) {
  const data = await loadModel(fileName, opts.onProgress);
  const root = new THREE.Group();
  const model = cloneSkinned(data.scene);
  root.add(model);
  const mixer = new THREE.AnimationMixer(model);
  const clips = data.animations;

  const idle = pickClip(clips, ['normal_idle', 'formation_idle', 'cafe_idle', 'idle']);
  const walk = pickClip(clips, ['normal_walk', 'normal_run', 'walk', 'move']);
  const attack = pickClip(clips, ['normal_attack_ing', 'normal_attack', 'attack']);
  const ex = pickClip(clips, ['exs01', 'exs', 'ex_cutin', 'ex']);

  let current = null;
  function play(clip, fade = 0.18, loop = true) {
    if (!clip || current === clip) return;
    const action = mixer.clipAction(clip);
    action.reset();
    action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    action.clampWhenFinished = !loop;
    action.fadeIn(fade).play();
    if (current) {
      const prev = mixer.clipAction(current);
      prev.fadeOut(fade);
    }
    current = clip;
  }
  if (idle) play(idle, 0);
  return {
    root, mixer, clips,
    update(dt, state = {}) {
      mixer.update(dt);
      if (state.ex) { play(ex, 0.12, false); return; }
      if (state.attack) { play(attack, 0.08, false); return; }
      if (state.speed > 0.6 || state.flying) { play(walk || idle); }
      else play(idle);
    },
    dispose() { mixer.stopAllAction(); }
  };
}

export function preloadPriority(files, onOne) {
  return Promise.all(files.map(f => loadModel(f).then(() => onOne && onOne(f))));
}

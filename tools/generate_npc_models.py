#!/usr/bin/env python3
"""
Generate original procedural GLB models for Decagrammaton NPCs and bosses.
These are fan-made stand-ins (no official assets) built from primitives so Ein,
Sof, Ohr and all 11 Decagrammaton bosses appear as real 3D models in the game.
Y-up glTF 2.0, PBR materials, no external textures, compact binary buffer.
"""
import json, math, os, struct

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'GeneratedBosses')
os.makedirs(OUT, exist_ok=True)


class MeshBuilder:
    def __init__(self):
        self.bin = bytearray()
        self.buffer_views = []
        self.accessors = []
        self.meshes = []
        self.nodes = []
        self.materials = []
        self.mat_index = {}

    def _pad(self):
        while len(self.bin) % 4:
            self.bin.append(0)

    def _add_accessor(self, data, comp_type, acc_type, count, target, mins=None, maxs=None):
        self._pad()
        off = len(self.bin)
        self.bin.extend(data)
        bv = len(self.buffer_views)
        self.buffer_views.append(dict(buffer=0, byteOffset=off, byteLength=len(data), target=target))
        acc = dict(bufferView=bv, componentType=comp_type, count=count, type=acc_type)
        if mins is not None:
            acc['min'] = mins
            acc['max'] = maxs
        self.accessors.append(acc)
        return len(self.accessors) - 1

    def mat(self, color, emissive=None, metallic=0.0, roughness=0.65, alpha=1.0):
        key = (color, emissive, metallic, roughness, alpha)
        if key in self.mat_index:
            return self.mat_index[key]
        c = list(color) + [alpha]
        m = dict(name='M%d' % len(self.materials), pbrMetallicRoughness=dict(
            baseColorFactor=c, metallicFactor=metallic, roughnessFactor=roughness))
        if emissive:
            m['emissiveFactor'] = list(emissive)
        if alpha < 1.0:
            m['alphaMode'] = 'BLEND'
        self.materials.append(m)
        self.mat_index[key] = len(self.materials) - 1
        return len(self.materials) - 1

    def geometry(self, verts, norms, idxs):
        pos = struct.pack('<%df' % (len(verts) * 3), *[v for p in verts for v in p])
        nor = struct.pack('<%df' % (len(norms) * 3), *[v for n in norms for v in n])
        ind = struct.pack('<%dH' % len(idxs), *idxs)
        vmin = [min(p[i] for p in verts) for i in range(3)]
        vmax = [max(p[i] for p in verts) for i in range(3)]
        pa = self._add_accessor(pos, 5126, 'VEC3', len(verts), 34962, vmin, vmax)
        na = self._add_accessor(nor, 5126, 'VEC3', len(norms), 34962)
        ia = self._add_accessor(ind, 5123, 'SCALAR', len(idxs), 34963)
        return dict(attributes=dict(POSITION=pa, NORMAL=na), indices=ia)

    def box(self, w, h, d):
        x, y, z = w / 2, h / 2, d / 2
        verts, norms, idxs = [], [], []
        faces = [
            ([(x, -y, z), (x, y, z), (x, y, -z), (x, -y, -z)], (1, 0, 0)),
            ([(-x, -y, -z), (-x, y, -z), (-x, y, z), (-x, -y, z)], (-1, 0, 0)),
            ([(-x, y, z), (-x, y, -z), (x, y, -z), (x, y, z)], (0, 1, 0)),
            ([(-x, -y, -z), (-x, -y, z), (x, -y, z), (x, -y, -z)], (0, -1, 0)),
            ([(-x, -y, z), (-x, y, z), (x, y, z), (x, -y, z)], (0, 0, 1)),
            ([(x, -y, -z), (x, y, -z), (-x, y, -z), (-x, -y, -z)], (0, 0, -1)),
        ]
        for quad, n in faces:
            b = len(verts)
            verts.extend(quad)
            norms.extend([n] * 4)
            idxs.extend([b, b + 1, b + 2, b, b + 2, b + 3])
        return self.geometry(verts, norms, idxs)

    def sphere(self, r, seg=14, rings=9):
        verts, norms, idxs = [], [], []
        for j in range(rings + 1):
            th = math.pi * j / rings
            for i in range(seg + 1):
                ph = 2 * math.pi * i / seg
                n = (math.sin(th) * math.cos(ph), math.cos(th), math.sin(th) * math.sin(ph))
                verts.append((n[0] * r, n[1] * r, n[2] * r))
                norms.append(n)
        for j in range(rings):
            for i in range(seg):
                a = j * (seg + 1) + i
                b = a + seg + 1
                idxs.extend([a, b, a + 1, b, b + 1, a + 1])
        return self.geometry(verts, norms, idxs)

    def cylinder(self, rtop, rbot, h, seg=12):
        verts, norms, idxs = [], [], []
        yy = h / 2
        slope = (rbot - rtop) / max(h, 1e-4)
        for i in range(seg + 1):
            ph = 2 * math.pi * i / seg
            c, s = math.cos(ph), math.sin(ph)
            n = (c, slope, s)
            ln = math.sqrt(n[0] ** 2 + n[1] ** 2 + n[2] ** 2)
            n = (n[0] / ln, n[1] / ln, n[2] / ln)
            verts += [(rtop * c, yy, rtop * s), (rbot * c, -yy, rbot * s)]
            norms += [n, n]
        for i in range(seg):
            a = i * 2
            idxs.extend([a, a + 1, a + 2, a + 2, a + 1, a + 3])
        # caps
        for y, r, ny in ((yy, rtop, 1), (-yy, rbot, -1)):
            c = len(verts)
            verts.append((0, y, 0))
            norms.append((0, ny, 0))
            for i in range(seg + 1):
                ph = 2 * math.pi * i / seg
                verts.append((r * math.cos(ph), y, r * math.sin(ph)))
                norms.append((0, ny, 0))
            for i in range(seg):
                if ny > 0:
                    idxs += [c, c + 1 + i, c + 2 + i]
                else:
                    idxs += [c, c + 2 + i, c + 1 + i]
        return self.geometry(verts, norms, idxs)

    def torus(self, R, r, seg=24, tube=8):
        verts, norms, idxs = [], [], []
        for i in range(seg + 1):
            u = 2 * math.pi * i / seg
            cu, su = math.cos(u), math.sin(u)
            for j in range(tube + 1):
                v = 2 * math.pi * j / tube
                cv, sv = math.cos(v), math.sin(v)
                n = (cu * cv, sv, su * cv)
                verts.append(((R + r * cv) * cu, r * sv, (R + r * cv) * su))
                norms.append(n)
        for i in range(seg):
            for j in range(tube):
                a = i * (tube + 1) + j
                b = a + tube + 1
                idxs.extend([a, b, a + 1, b, b + 1, a + 1])
        return self.geometry(verts, norms, idxs)

    def add(self, geo, mat_id, pos=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), name='Part'):
        mesh_id = len(self.meshes)
        self.meshes.append(dict(name=name, primitives=[dict(attributes=geo['attributes'], indices=geo['indices'], material=mat_id)]))
        node = dict(name=name, mesh=mesh_id, translation=list(pos), rotation=list(rot), scale=list(scale))
        self.nodes.append(node)
        return node

    def write(self, path):
        self._pad()
        gltf = dict(
            asset=dict(version='2.0', generator='Archive Strike Procedural NPC Generator', extras=dict(up='Y')),
            scene=0, scenes=[dict(nodes=list(range(len(self.nodes))))],
            nodes=self.nodes, meshes=self.meshes, materials=self.materials,
            accessors=self.accessors, bufferViews=self.buffer_views,
            buffers=[dict(byteLength=len(self.bin))],
        )
        js = json.dumps(gltf, separators=(',', ':')).encode('utf-8')
        while len(js) % 4:
            js += b' '
        total = 12 + 8 + len(js) + 8 + len(self.bin)
        with open(path, 'wb') as f:
            f.write(struct.pack('<4sII', b'glTF', 2, total))
            f.write(struct.pack('<I4s', len(js), b'JSON'))
            f.write(js)
            f.write(struct.pack('<I4s', len(self.bin), b'BIN\x00'))
            f.write(self.bin)
        return total


def quat(deg, axis=(0, 0, 1)):
    a = math.radians(deg) / 2
    s = math.sin(a)
    if axis == (1, 0, 0):
        return (s, 0, 0, math.cos(a))
    if axis == (0, 1, 0):
        return (0, s, 0, math.cos(a))
    return (0, 0, s, math.cos(a))


def star_halo(b, mat_id, y, z, R=0.32, spikes=8):
    b.add(b.torus(R, 0.018), mat_id, pos=(0, y, z), name='HaloRing')
    for i in range(spikes):
        ang = i * math.pi * 2 / spikes
        x, yy = math.cos(ang) * (R + 0.09), y + math.sin(ang) * (R + 0.09)
        b.add(b.box(0.14, 0.022, 0.02), mat_id, pos=(x, yy, z), rot=quat(math.degrees(ang)), name='HaloSpike')


def npc_model(name, accent, hair_len, blindfold=False, mask=False, headset=False, bob=False):
    b = MeshBuilder()
    white = b.mat((0.96, 0.97, 0.99), roughness=0.6)
    dark = b.mat((0.10, 0.11, 0.15), metallic=0.25, roughness=0.45)
    skin = b.mat((0.99, 0.91, 0.87), roughness=0.8)
    gold = b.mat((0.99, 0.82, 0.36), emissive=(0.55, 0.35, 0.05), metallic=0.7, roughness=0.25)
    acc = b.mat(accent, emissive=tuple(c * 0.35 for c in accent), roughness=0.4)
    hair = b.mat((0.94, 0.96, 1.0), roughness=0.55)

    # Legs & boots
    for sx in (-1, 1):
        b.add(b.cylinder(0.075, 0.062, 0.72), white, pos=(sx * 0.11, 0.36, 0), name='Leg')
        b.add(b.box(0.14, 0.16, 0.22), dark, pos=(sx * 0.11, 0.08, -0.03), name='Boot')
    # Coat / torso
    b.add(b.cylinder(0.18, 0.30, 0.55, seg=12), white, pos=(0, 0.72, 0), name='CoatSkirt')
    b.add(b.box(0.38, 0.46, 0.22), white, pos=(0, 1.02, 0), name='Torso')
    b.add(b.box(0.40, 0.055, 0.24), dark, pos=(0, 0.82, -0.01), name='Belt')
    b.add(b.box(0.13, 0.20, 0.04), dark, pos=(0, 1.04, -0.12), name='ChestTrim')
    b.add(b.box(0.09, 0.09, 0.05), gold, pos=(0, 1.06, -0.14), name='ChestEmblem')
    # Arms
    for sx in (-1, 1):
        b.add(b.box(0.11, 0.48, 0.13), white, pos=(sx * 0.25, 1.00, 0), rot=quat(sx * 8, (0, 0, 1)), name='Arm')
        b.add(b.box(0.12, 0.10, 0.14), dark, pos=(sx * 0.27, 0.80, 0), name='Cuff')
        b.add(b.sphere(0.055), skin, pos=(sx * 0.28, 0.74, 0), name='Hand')
    # Head + hair
    b.add(b.sphere(0.145), skin, pos=(0, 1.43, 0), name='Head')
    b.add(b.sphere(0.158, seg=14, rings=9), hair, pos=(0, 1.46, 0.03), name='HairCap')
    b.add(b.box(0.30, 0.12, 0.12), hair, pos=(0, 1.51, -0.11), name='Bangs')
    for sx in (-1, 1):
        b.add(b.box(0.085, hair_len, 0.09), hair, pos=(sx * 0.15, 1.42 - hair_len / 2, 0.01), name='SideLock')
    if not bob:
        b.add(b.box(0.30, hair_len * 0.95, 0.09), hair, pos=(0, 1.38 - hair_len * 0.45, 0.13), name='BackHair')
    # Eyes (facing -Z)
    for sx in (-1, 1):
        b.add(b.sphere(0.022), gold, pos=(sx * 0.055, 1.44, -0.135), name='Eye')
    if blindfold:
        b.add(b.box(0.31, 0.095, 0.035), dark, pos=(0, 1.44, -0.145), name='Blindfold')
        for sx in (-1, 1):
            b.add(b.sphere(0.018), gold, pos=(sx * 0.075, 1.45, -0.165), name='BlindfoldMark')
    if mask:
        b.add(b.box(0.17, 0.11, 0.07), dark, pos=(0, 1.34, -0.145), name='Mask')
        b.add(b.cylinder(0.045, 0.045, 0.09), acc, pos=(0, 1.33, -0.19), rot=quat(90, (1, 0, 0)), name='MaskVent')
    if headset:
        b.add(b.torus(0.16, 0.018), acc, pos=(0, 1.45, 0), rot=quat(90, (0, 1, 0)), name='Headset')
    # Ribbon + halo
    b.add(b.box(0.12, 0.09, 0.04), dark, pos=(0, 1.24, -0.13), name='Ribbon')
    star_halo(b, gold, 1.53, 0.24, R=0.30, spikes=8)
    # Decorative geometric back panels
    b.add(b.box(0.34, 0.42, 0.04), dark, pos=(0, 1.02, 0.13), rot=quat(12, (0, 1, 0)), name='BackPlate')
    b.add(b.box(0.16, 0.16, 0.05), acc, pos=(0, 1.02, 0.16), rot=quat(45), name='BackCore')
    return b.write(os.path.join(OUT, name + '.glb'))


def mecha_model(name, primary, secondary, glow, style=0):
    b = MeshBuilder()
    body = b.mat(primary, metallic=0.45, roughness=0.35)
    trim = b.mat(secondary, metallic=0.6, roughness=0.3)
    core = b.mat(glow, emissive=tuple(min(1, c * 1.3) for c in glow), metallic=0.2, roughness=0.2)
    dark = b.mat((0.09, 0.10, 0.14), metallic=0.5, roughness=0.4)
    white = b.mat((0.95, 0.96, 0.99), roughness=0.45)

    # Central floating chassis (Y-up)
    b.add(b.cylinder(0.36, 0.46, 0.62, seg=8), body, pos=(0, 0.86, 0), name='Chassis')
    b.add(b.box(0.72, 0.42, 0.48), trim, pos=(0, 1.16, 0), name='Shoulders')
    b.add(b.sphere(0.24, seg=12, rings=8), core, pos=(0, 0.98, -0.30), name='Core')
    b.add(b.torus(0.30, 0.035), core, pos=(0, 0.98, -0.29), rot=quat(90, (1, 0, 0)), name='CoreRing')
    # Head / visor
    b.add(b.box(0.34, 0.26, 0.30), white, pos=(0, 1.48, 0), name='Head')
    b.add(b.box(0.30, 0.09, 0.05), core, pos=(0, 1.48, -0.17), name='Visor')
    # Halo crown
    star_halo(b, core, 1.52, 0.30, R=0.42, spikes=8 + style % 4)
    # Floating wings / fins
    wing_count = 2 + (style % 3)
    for k in range(wing_count):
        sx = -1 if k % 2 == 0 else 1
        off = (k // 2) * 0.24
        b.add(b.box(0.12, 0.86, 0.36), trim,
              pos=(sx * (0.62 + off), 1.12 - off * 0.2, 0.18 + off * 0.1),
              rot=quat(sx * (24 + style * 5), (0, 0, 1)), name='Wing')
        b.add(b.box(0.05, 0.62, 0.08), core,
              pos=(sx * (0.68 + off), 1.08 - off * 0.2, 0.02 + off * 0.1),
              rot=quat(sx * (24 + style * 5), (0, 0, 1)), name='WingGlow')
    # Arms / cannons
    for sx in (-1, 1):
        b.add(b.box(0.22, 0.58, 0.22), body, pos=(sx * 0.56, 0.78, -0.06), rot=quat(sx * 12, (0, 0, 1)), name='Arm')
        b.add(b.cylinder(0.10, 0.13, 0.56, seg=10), dark, pos=(sx * 0.64, 0.42, -0.16), rot=quat(90, (1, 0, 0)), name='Cannon')
        b.add(b.sphere(0.08), core, pos=(sx * 0.64, 0.42, -0.45), name='Muzzle')
    # Lower thrusters
    for sx in (-1, 1):
        b.add(b.cylinder(0.16, 0.06, 0.42, seg=8), trim, pos=(sx * 0.22, 0.32, 0.04), name='Thruster')
        b.add(b.sphere(0.08), core, pos=(sx * 0.22, 0.09, 0.04), name='Exhaust')
    # Unique top ornament
    if style % 3 == 0:
        b.add(b.torus(0.56, 0.028), core, pos=(0, 1.56, 0.26), name='OuterHalo')
    elif style % 3 == 1:
        for sx in (-1, 1):
            b.add(b.box(0.09, 0.52, 0.12), core, pos=(sx * 0.20, 1.78, 0), rot=quat(sx * 20, (0, 0, 1)), name='Horn')
    else:
        b.add(b.cylinder(0.02, 0.22, 0.46, seg=6), trim, pos=(0, 1.80, 0), name='Spire')
    return b.write(os.path.join(OUT, name + '.glb'))


# ---------------------------------------------------------------------------
# Reference-matched Decagrammaton raid silhouettes (fan-made primitive stand-ins)
# ---------------------------------------------------------------------------
def _pal(b, white=(0.95, 0.96, 0.98), dark=(0.10, 0.11, 0.15),
         orange=(1.0, 0.55, 0.12), gold=(1.0, 0.78, 0.25), pink=(0.98, 0.72, 0.80),
         cyan=(0.25, 0.90, 1.0)):
    return dict(
        white=b.mat(white, metallic=0.35, roughness=0.35),
        dark=b.mat(dark, metallic=0.55, roughness=0.35),
        orange=b.mat(orange, emissive=tuple(c * 0.9 for c in orange), roughness=0.25),
        gold=b.mat(gold, emissive=tuple(c * 0.5 for c in gold), metallic=0.6, roughness=0.25),
        pink=b.mat(pink, roughness=0.4),
        cyan=b.mat(cyan, emissive=tuple(c * 1.1 for c in cyan), roughness=0.15),
    )


def boss_binah(b):
    # Sleek white sweeping helmet/manta with dark underside and orange slits + orbit rings
    m = _pal(b)
    b.add(b.box(1.00, 0.32, 1.16), m['white'], pos=(0, 1.22, 0), rot=quat(-12, (1, 0, 0)), name='HelmetShell')
    b.add(b.box(0.82, 0.22, 0.92), m['dark'], pos=(0, 1.00, 0.05), name='DarkUnderside')
    for sx in (-1, 1):
        b.add(b.box(0.10, 0.07, 0.74), m['orange'], pos=(sx * 0.44, 1.08, -0.06), rot=quat(-12, (1, 0, 0)), name='OrangeSlit')
        b.add(b.box(0.44, 0.14, 0.86), m['white'], pos=(sx * 0.68, 0.92, 0.18), rot=quat(sx * -28, (0, 0, 1)), name='WingPlate')
        b.add(b.box(0.05, 0.05, 0.60), m['orange'], pos=(sx * 0.66, 0.84, 0.10), rot=quat(sx * -28, (0, 0, 1)), name='WingGlow')
    b.add(b.cylinder(0.34, 0.52, 0.72, seg=8), m['white'], pos=(0, 0.48, 0.10), name='LowerHull')
    b.add(b.torus(0.78, 0.022), m['gold'], pos=(0, 1.10, -0.32), rot=quat(28, (1, 0, 0)), name='Orbit1')
    b.add(b.torus(0.92, 0.018), m['orange'], pos=(0, 1.10, -0.32), rot=quat(-32, (0, 1, 0)), name='Orbit2')
    return b


def boss_chokmah(b):
    # Pink/white floating torso, golden crown, huge cyan chest core, dark arms, flame fins
    m = _pal(b, white=(0.98, 0.97, 0.99), dark=(0.16, 0.15, 0.22))
    b.add(b.box(0.56, 0.44, 0.42), m['pink'], pos=(0, 1.26, 0), name='UpperTorso')
    b.add(b.box(0.30, 0.24, 0.30), m['white'], pos=(0, 1.56, 0), name='Head')
    for sx in (-1, 0, 1):
        b.add(b.box(0.07, 0.24, 0.07), m['gold'], pos=(sx * 0.14, 1.78, 0), rot=quat(sx * 22, (0, 0, 1)), name='Crown')
    b.add(b.sphere(0.28), m['cyan'], pos=(0, 0.86, -0.22), name='CyanCore')
    b.add(b.torus(0.34, 0.03), m['gold'], pos=(0, 0.86, -0.22), rot=quat(90, (1, 0, 0)), name='CoreRing')
    for sx in (-1, 1):
        b.add(b.box(0.16, 0.58, 0.18), m['dark'], pos=(sx * 0.42, 0.92, 0), rot=quat(sx * 15, (0, 0, 1)), name='Arm')
        b.add(b.box(0.10, 0.50, 0.28), m['orange'], pos=(sx * 0.60, 1.12, 0.20), rot=quat(sx * 35, (0, 0, 1)), name='FlameFin')
    b.add(b.cylinder(0.26, 0.14, 0.42, seg=8), m['pink'], pos=(0, 0.44, 0), name='LowerBody')
    b.add(b.torus(0.42, 0.025), m['gold'], pos=(0, 1.58, 0.28), name='Halo')
    return b


def boss_chesed(b):
    # White central unit with black halo disc and glowing orange arena rings
    m = _pal(b)
    b.add(b.cylinder(0.52, 0.52, 0.06, seg=24), m['dark'], pos=(0, 1.00, 0.34), rot=quat(90, (1, 0, 0)), name='DarkHaloDisc')
    b.add(b.box(0.42, 0.62, 0.30), m['white'], pos=(0, 1.00, 0), name='Torso')
    b.add(b.box(0.30, 0.24, 0.28), m['white'], pos=(0, 1.46, -0.02), name='Head')
    b.add(b.box(0.24, 0.08, 0.05), m['orange'], pos=(0, 1.45, -0.17), name='Visor')
    for sx in (-1, 1):
        b.add(b.box(0.14, 0.50, 0.16), m['white'], pos=(sx * 0.32, 1.00, 0), name='Arm')
        b.add(b.box(0.12, 0.42, 0.14), m['dark'], pos=(sx * 0.12, 0.40, 0), name='Leg')
    b.add(b.torus(0.88, 0.026), m['orange'], pos=(0, 0.20, 0), name='ArenaRing1')
    b.add(b.torus(0.64, 0.020), m['orange'], pos=(0, 0.36, 0), name='ArenaRing2')
    b.add(b.torus(1.05, 0.018), m['gold'], pos=(0, 0.14, 0), name='ArenaRing3')
    return b


def boss_kether(b):
    # White/cream cube with orange holo circuit grid and four corner thruster wheels
    m = _pal(b, white=(0.97, 0.96, 0.92))
    b.add(b.box(0.84, 0.84, 0.84), m['white'], pos=(0, 0.94, 0), rot=quat(10, (0, 1, 0)), name='CoreCube')
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.add(b.box(0.30, 0.06, 0.06), m['orange'], pos=(sx * 0.22, 0.94 + sy * 0.22, -0.44), name='PanelLine')
    # Holographic circuit frame
    for sx in (-1, 1):
        b.add(b.box(0.045, 1.15, 0.045), m['orange'], pos=(sx * 0.62, 1.48, -0.36), name='HoloVert')
    for sy in (-1, 1):
        b.add(b.box(1.28, 0.045, 0.045), m['orange'], pos=(0, 1.48 + sy * 0.57, -0.36), name='HoloHoriz')
    b.add(b.box(0.90, 0.035, 0.035), m['orange'], pos=(0, 1.48, -0.36), name='HoloCross')
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.add(b.cylinder(0.14, 0.14, 0.08, seg=12), m['dark'], pos=(sx * 0.62, 0.72 + sy * 0.40, 0.26),
                  rot=quat(90, (1, 0, 0)), name='Wheel')
            b.add(b.torus(0.11, 0.018), m['white'], pos=(sx * 0.62, 0.72 + sy * 0.40, 0.30), name='WheelRing')
    return b


def boss_geburah(b):
    # Cream heavy mecha with long horizontal twin cannons and orange starburst halo
    m = _pal(b, white=(0.92, 0.88, 0.80))
    b.add(b.box(0.92, 0.62, 0.62), m['white'], pos=(0, 1.02, 0), name='Chest')
    b.add(b.box(0.42, 0.12, 0.66), m['orange'], pos=(0, 1.04, -0.02), name='EnergyStripe')
    b.add(b.box(0.36, 0.28, 0.32), m['dark'], pos=(0, 1.48, -0.04), name='Head')
    b.add(b.box(0.24, 0.07, 0.05), m['orange'], pos=(0, 1.48, -0.22), name='Visor')
    for sx in (-1, 1):
        b.add(b.box(0.42, 0.40, 0.60), m['white'], pos=(sx * 0.66, 1.16, 0), rot=quat(sx * -10, (0, 0, 1)), name='Shoulder')
        b.add(b.cylinder(0.13, 0.17, 1.35, seg=10), m['white'], pos=(sx * 1.02, 0.98, -0.15),
              rot=quat(90, (0, 0, 1)), name='LongCannon')
        b.add(b.cylinder(0.09, 0.09, 0.30, seg=10), m['orange'], pos=(sx * 1.72, 0.98, -0.15),
              rot=quat(90, (0, 0, 1)), name='Muzzle')
    star_halo(b, m['orange'], 1.16, 0.42, R=0.56, spikes=10)
    return b


def boss_hod(b):
    # Central white/orange core with two tall cylindrical thruster pods and golden halo
    m = _pal(b, white=(0.96, 0.95, 0.92))
    b.add(b.box(0.68, 0.52, 0.48), m['white'], pos=(0, 1.06, 0), name='CoreBody')
    b.add(b.sphere(0.17), m['orange'], pos=(0, 1.08, -0.26), name='OrangeEye')
    b.add(b.torus(0.24, 0.028), m['gold'], pos=(0, 1.08, -0.26), name='EyeRing')
    b.add(b.box(0.34, 0.20, 0.28), m['white'], pos=(0, 1.46, 0), name='Head')
    b.add(b.torus(0.30, 0.025), m['gold'], pos=(0, 1.66, 0.22), name='Halo')
    for sx in (-1, 1):
        b.add(b.cylinder(0.20, 0.24, 0.78, seg=14), m['white'], pos=(sx * 0.82, 1.16, 0), name='PodUpper')
        b.add(b.cylinder(0.22, 0.18, 0.46, seg=14), m['orange'], pos=(sx * 0.82, 0.54, 0), name='PodExhaust')
        b.add(b.torus(0.22, 0.026), m['dark'], pos=(sx * 0.82, 1.34, 0), name='PodRing')
        b.add(b.box(0.24, 0.16, 0.34), m['white'], pos=(sx * 0.50, 0.92, 0), name='Connector')
    return b


def boss_tiphareth(b):
    # White/pink tiered tower with three orange chevron stripes, halo and dark side pods
    m = _pal(b, white=(0.98, 0.96, 0.97))
    b.add(b.cylinder(0.42, 0.58, 1.10, seg=10), m['white'], pos=(0, 0.92, 0), name='TowerBody')
    b.add(b.cylinder(0.30, 0.40, 0.42, seg=10), m['pink'], pos=(0, 1.62, 0), name='CrownBody')
    for i, y in enumerate((0.72, 1.00, 1.28)):
        b.add(b.box(0.68 - i * 0.10, 0.06, 0.10), m['orange'], pos=(0, y, -0.46 + i * 0.04), name='ChevronL')
        b.add(b.box(0.24, 0.06, 0.10), m['orange'], pos=(-0.24, y + 0.08, -0.46 + i * 0.04), rot=quat(-38, (0, 0, 1)), name='ChevronTipL')
        b.add(b.box(0.24, 0.06, 0.10), m['orange'], pos=(0.24, y + 0.08, -0.46 + i * 0.04), rot=quat(38, (0, 0, 1)), name='ChevronTipR')
    b.add(b.torus(0.62, 0.024), m['orange'], pos=(0, 1.10, 0.36), name='HaloRing')
    for sx in (-1, 1):
        b.add(b.sphere(0.16), m['dark'], pos=(sx * 0.68, 0.60, 0.12), name='SidePod')
        b.add(b.sphere(0.08), m['orange'], pos=(sx * 0.68, 0.60, -0.02), name='PodLight')
    return b


CUSTOM_BOSS = dict(
    Binah=boss_binah, Chokmah=boss_chokmah, Chesed=boss_chesed, Kether=boss_kether,
    Geburah=boss_geburah, Hod=boss_hod, Tiphareth=boss_tiphareth,
)


def custom_boss(name, primary, secondary, glow, style):
    b = MeshBuilder()
    if name in CUSTOM_BOSS:
        return CUSTOM_BOSS[name](b).write(os.path.join(OUT, name + '.glb'))
    return mecha_model(name, primary, secondary, glow, style)

NPCS = [
    ('Ein', (0.98, 0.72, 0.30), 0.26, False, True, True, True),
    ('Sof', (0.42, 0.90, 0.84), 0.30, False, True, True, True),
    ('Ohr', (1.00, 0.36, 0.54), 0.68, True, False, False, False),
]

BOSSES = [
    ('Binah',            (0.55, 0.34, 0.86), (0.93, 0.90, 0.98), (0.95, 0.55, 1.00), 0),
    ('Chesed',           (0.22, 0.52, 0.95), (0.94, 0.97, 1.00), (0.45, 0.88, 1.00), 1),
    ('Hod',              (0.96, 0.35, 0.42), (0.97, 0.94, 0.94), (1.00, 0.62, 0.45), 2),
    ('Kether',           (0.98, 0.82, 0.38), (0.99, 0.97, 0.89), (1.00, 0.92, 0.55), 3),
    ('Geburah',          (0.86, 0.20, 0.26), (0.30, 0.28, 0.34), (1.00, 0.40, 0.30), 4),
    ('Chokmah',          (0.36, 0.78, 0.96), (0.96, 0.98, 1.00), (0.55, 0.95, 1.00), 5),
    ('Tiphareth',        (0.96, 0.68, 0.52), (0.99, 0.96, 0.92), (1.00, 0.84, 0.62), 6),
    ('Yesod',            (0.16, 0.58, 0.62), (0.22, 0.26, 0.32), (0.35, 0.96, 0.85), 7),
    ('Daath',            (0.16, 0.16, 0.22), (0.90, 0.74, 0.32), (0.98, 0.76, 0.28), 8),
    ('Malkuth',          (0.94, 0.94, 0.96), (0.86, 0.22, 0.34), (1.00, 0.55, 0.32), 9),
    ('Decagrammaton',    (0.96, 0.96, 1.00), (0.62, 0.50, 0.96), (0.60, 0.90, 1.00), 10),
]

if __name__ == '__main__':
    total = 0
    for args in NPCS:
        total += npc_model(*args)
    for args in BOSSES:
        total += custom_boss(*args)
    print('Generated %d GLB models (%d KB) in %s' % (len(NPCS) + len(BOSSES), total // 1024, OUT))

"""What to take from each source file. Paths are relative to the folder the archives were unpacked into."""
import math
import numpy as np

W, A = 10, 9  # frames per walk / attack
def clip(act, a, b, n, **k): return dict(act=act, r=[a, b], n=n, **k)
def nla(a, b, n, **k): return dict(act=None, r=[a, b], n=n, **k)
FX = lambda s: f'Armature|{s}|Baked frames'
GOB = {'Skin': (.30, .52, .17), 'Rags': (.42, .05, .03), 'Gray': (.12, .12, .12), 'fur head': (.05, .05, .055)}

def sm(x): x = min(1, max(0, x)); return x * x * (3 - 2 * x)
def swing(t):
    """0 -> wind up (-1) -> strike (+1) -> 0"""
    return -sm(t / .35) if t < .35 else -1 + 2 * sm((t - .35) / .2) if t < .55 else 1 - sm((t - .6) / .4)

def slime(name, t, v):
    lo = v[:, 2].min(); h = np.ptp(v[:, 2]); k = np.clip((v[:, 2:] - lo) / h, 0, 1); c = v.mean(0) * [1, 1, 0]; p = v - c
    if name == 'walk':
        s = math.sin(t * 2 * math.pi); z = 1 + .13 * s; p[:, :2] *= 1 / math.sqrt(z); p[:, 0:1] += k ** 2 * h * .07 * math.sin(t * 2 * math.pi + 1.2); p[:, 1:2] -= k ** 2 * h * .09 * math.cos(t * 2 * math.pi)
    elif name == 'idle': s = math.sin(t * 2 * math.pi); z = 1 + .06 * s; p[:, :2] *= 1 / math.sqrt(z); p[:, 0:1] += k ** 2 * h * .05 * math.sin(t * 2 * math.pi + 1)
    elif name == 'hit': s = math.sin(math.pi * t ** .5) * math.cos(9 * t); z = 1 - .28 * s; p[:, :2] *= 1 / math.sqrt(z); p[:, 1:2] += k ** 2 * h * .4 * s
    elif name == 'death': s = sm(t / .8); z = 1 - .86 * s; p[:, :2] *= 1 + .75 * s
    elif name == 'atk2': u, f = sm(t / .3) * (1 - sm((t - .3) / .1)), max(0, math.sin(math.pi * min(1, max(0, (t - .3) / .4)))); q = max(0, math.sin(math.pi * min(1, max(0, (t - .7) / .3)))); z = 1 - .38 * u + .25 * f - .34 * q; p[:, :2] *= 1 / math.sqrt(z); p[:, 2] = lo + (p[:, 2] - lo) * z + .75 * h * f; p[:, 1] -= .3 * h * f; return p + c
    else:
        s = swing(t); z = 1 + (.32 * s if s < 0 else .12 * s); p[:, :2] *= 1 / math.sqrt(z); p[:, 1:2] -= k ** 1.5 * h * (.55 * s if s > 0 else .25 * s)
    p[:, 2] = lo + (p[:, 2] - lo) * z; return p + c

def spider(name, t, v):
    """legs = everything far out from the body; each swings and lifts around its root, neighbours in antiphase"""
    c = v.mean(0) * [1, 1, 0]; p = v - c; w = np.ptp(p[:, 0]); lo = p[:, 2].min(); h = np.ptp(p[:, 2]); r = np.abs(p[:, 0]); f = np.clip((r - w * .10) / (w * .4), 0, 1)
    leg = np.round((p[:, 1] - p[:, 1].min()) / np.ptp(p[:, 1]) * 5); ph = (leg % 2) * math.pi + (p[:, 0] > 0) * math.pi; a = t * 2 * math.pi
    if name == 'walk':
        p[:, 1] += f * w * .075 * np.sin(a + ph); p[:, 2] += f * h * .16 * np.maximum(0, np.cos(a + ph)); p[:, 2] += (1 - f) * h * .03 * math.sin(2 * a)
    elif name == 'idle': p[:, 2] += (1 - f) * h * .05 * math.sin(a); p[:, 1] += f * w * .012 * np.sin(a + ph)
    elif name == 'hit': s = math.sin(math.pi * t ** .5); p[:, 2] -= (1 - f) * h * .22 * s; p[:, 1] += (1 - f) * w * .09 * s; p[:, 0] *= 1 + .06 * s * f
    elif name == 'death':  # rolls over and curls its legs
        s = sm(t / .55); k = sm((t - .35) / .5); p[:, 0] *= 1 - .45 * f * k; p[:, 2] += f * h * .7 * k; th = math.pi * s; y = p[:, 1].copy(); z = p[:, 2] - lo - h * .3; p[:, 1] = y * math.cos(th) - z * math.sin(th); p[:, 2] = y * math.sin(th) + z * math.cos(th); p[:, 2] += lo - p[:, 2].min() + h * .6 * math.sin(math.pi * s)
    elif name == 'roar': s = sm(t / .25) * (1 - sm((t - .75) / .25)); front = np.clip(-(p[:, 1]) / np.ptp(p[:, 1]) * 2, 0, 1); p[:, 2] += (1 - f * (1 - front)) * h * .42 * s * front + f * front * h * (.5 + .12 * math.sin(38 * t)) * s; p[:, 1] += (1 - f) * w * .05 * s
    elif name == 'atk2':  # leaps up and comes down on its prey
        u = sm(t / .3) * (1 - sm((t - .3) / .08)); g = max(0, math.sin(math.pi * min(1, max(0, (t - .3) / .4)))); q = max(0, math.sin(math.pi * min(1, max(0, (t - .7) / .3)))); p[:, 2] += -(1 - f) * h * .3 * (u + q) + h * 1.1 * g - f * h * .35 * g; p[:, 1] -= w * .12 * g
    elif name == 'atk3':  # brood call: rears up on the hind legs and drums
        s = sm(t / .3) * (1 - sm((t - .7) / .3)); front = np.clip(-(p[:, 1]) / np.ptp(p[:, 1]) * 2, 0, 1); p[:, 2] += front * h * .5 * s + f * front * h * .3 * np.sin(30 * t + ph) * s
    else:
        s = swing(t); front = np.clip(-(p[:, 1]) / np.ptp(p[:, 1]) * 2, 0, 1)
        p[:, 2] += (1 - f * (1 - front)) * h * (.30 * max(0, -s) * front - .10 * max(0, s) * front); p[:, 1] -= (1 - f) * w * .16 * s + f * front * w * .14 * s; p[:, 2] += f * front * h * .35 * max(0, -s)
    return p + c

def mage(name, t, v):
    lo = v[:, 2].min(); h = np.ptp(v[:, 2]); c = v.mean(0) * [1, 1, 0]; p = v - c; k = np.clip((v[:, 2:] - lo) / h, 0, 1); a = t * 2 * math.pi; hem = np.clip(1 - k / .45, 0, 1)
    if name == 'walk':
        p[:, 2] += h * .035 * math.sin(a); p[:, 0:1] += hem * h * .035 * np.sin(a + p[:, 1:2] / h * 7); p[:, 1:2] += hem * h * .05 * np.sin(a - 1 + p[:, 0:1] / h * 6); th = np.full(len(p), .07 * math.sin(a + .6))
    elif name in ('idle', 'hit', 'death'):
        g = 1 if name == 'idle' else 0; p[:, 2] += h * .025 * math.sin(a) * g; p[:, 1:2] += hem * h * .04 * np.sin(a - 1 + p[:, 0:1] / h * 6); th = np.full(len(p), .03 * math.sin(a + .6) * g)
        if name == 'hit': th = -k[:, 0] ** 1.1 * .5 * math.sin(math.pi * t ** .5)
        if name == 'death': s = sm(t / .8); th = -k[:, 0] * (.5 * math.sin(math.pi * min(1, t / .5)) - .9 * s); p[:, 2] = lo + (p[:, 2] - lo) * (1 - .8 * s); p[:, :2] *= 1 + .25 * s
    elif name in ('atk2', 'roar'):  # rises and spins / spreads the robe
        s = sm(t / .35) * (1 - sm((t - .75) / .25)); r = 2 * math.pi * sm((t - .2) / .6) * (name == 'atk2'); p[:, 2] += h * .22 * s; x = p[:, 0] * (1 + .22 * s * hem[:, 0]); y = p[:, 1] * (1 + .22 * s * hem[:, 0]); r = r * (1 - .25 * hem[:, 0] * s); p[:, 0] = x * np.cos(r) - y * np.sin(r); p[:, 1] = x * np.sin(r) + y * np.cos(r); th = np.full(len(p), -.12 * s)
    else:
        s = swing(t); p[:, 2] += h * .16 * max(0, -s); p[:, 1] -= h * .16 * max(0, s); th = (k[:, 0] ** 1.2) * (.42 * s)
        p[:, 1:2] += hem * h * .1 * max(0, s)
    z = p[:, 2] - lo; y = p[:, 1].copy(); p[:, 1] = y * np.cos(th) - z * np.sin(th); p[:, 2] = lo + z * np.cos(th) + y * np.sin(th); return p + c

def fit_outlaw(bpy, D, sc):
    """every mesh sits off its skeleton after the import: read the bind matrices from the (ASCII) FBX and put them back"""
    import re, os, sys
    from mathutils import Matrix
    s = open(os.path.join(sys.argv[3], 'SkeletonOutlaw_0/x/SkeletonOutlaw/Source Model/SkeletonOutlaw.fbx'), errors='replace').read(); a = D['Armature']; bind = {}; link = {}
    num = lambda x: np.array([float(v) for v in re.sub(r'\s', '', x).split(',')]).reshape(4, 4).T
    for m in re.finditer(r'Deformer: "SubDeformer::Cluster (\S+) (\S+)", "Cluster" \{(.*?)\n\t\}', s, re.S):
        T = re.search(r'Transform: ([-\d.,e\s]+?)\n\s*TransformLink: ([-\d.,e\s]+?)\n', m[3] + '\n')
        if not T: continue
        L = num(T[2]); bind.setdefault(m[1], L @ num(T[1])); link[m[2]] = L[:3, 3]
    names = [n for n in link if n in a.data.bones]; A = np.array(a.matrix_world); P = np.array([link[n] for n in names]); Q = np.array([np.array(a.data.bones[n].head_local) for n in names]) @ A[:3, :3].T + A[:3, 3]
    p0 = P.mean(0); q0 = Q.mean(0); U, sv, Vt = np.linalg.svd((P - p0).T @ (Q - q0)); d = np.sign(np.linalg.det(Vt.T @ U.T)); R = Vt.T @ np.diag([1, 1, d]) @ U.T; k = (sv * [1, 1, d]).sum() / ((P - p0) ** 2).sum()
    K = np.eye(4); K[:3, :3] = R * k; K[:3, 3] = q0 - R @ p0 * k; print('fit err', np.abs((P - p0) @ R.T * k + q0 - Q).max() / np.ptp(Q[:, 2]), 'meshes', list(bind))
    for o in D:
        if o.type == 'MESH' and o.name in bind: o.matrix_world = Matrix((K @ bind[o.name]).tolist())

def rat_claws(bpy, D, sc):
    """the left claws blow up to 1900x in this clip"""
    for b in [o for o in D if o.type == 'ARMATURE'][0].pose.bones:
        c = b.constraints.new('LIMIT_SCALE')
        for k in 'xyz': setattr(c, 'use_min_' + k, True); setattr(c, 'use_max_' + k, True); setattr(c, 'min_' + k, .98); setattr(c, 'max_' + k, 1.02)
        c.owner_space = 'LOCAL'

def golem_walk(bpy, D, sc):
    """the bone golem comes with a rig but no clips: key a heavy walk (1-21) and an overhead smash (31-51) on its IK handles"""
    from mathutils import Vector, Matrix
    a = D['Rig']; pb = a.pose.bones; a.animation_data_clear(); bpy.context.view_layer.update(); h = max(b.head_local.z for b in a.data.bones)
    rest = {n: pb[n].matrix.copy() for n in ('Foot_IK_L', 'Foot_IK_R', 'Hand_IK_L', 'Hand_IK_R', 'Hip_IK', 'RibCage') if n in pb}
    def key(n, f, d=(0, 0, 0), rot=None):
        if n not in rest: return
        m = rest[n].copy(); t = m.translation + Vector(d) * h
        if rot: m = Matrix.Rotation(rot[0], 4, rot[1]) @ m
        m.translation = t; pb[n].matrix = m; bpy.context.view_layer.update(); pb[n].keyframe_insert('location', frame=f); pb[n].keyframe_insert('rotation_quaternion' if pb[n].rotation_mode == 'QUATERNION' else 'rotation_euler', frame=f)
    for i in range(0, 21, 2):
        q = i / 20 * 2 * math.pi
        for s, o in (('L', 0), ('R', math.pi)):
            key('Foot_IK_' + s, 1 + i, (0, -.13 * math.sin(q + o), .09 * max(0, math.cos(q + o)))); key('Hand_IK_' + s, 1 + i, (0, .09 * math.sin(q + o), .02 * math.cos(2 * q)))
        key('Hip_IK', 1 + i, (.02 * math.sin(q), 0, .02 * math.cos(2 * q) - .03))
    for i in range(0, 21, 2):  # 61-81 breathing, 91-101 recoil, 111-131 sweep with the club, 141-161 crumbles
        q = i / 20 * 2 * math.pi; s = math.sin(math.pi * (i / 20) ** .5); w = swing(i / 20); u = max(0, -w); d = max(0, w); f = sm(i / 16)
        for sd, g in (('L', 1), ('R', -1)):
            for b in (61, 91, 111, 141): key('Foot_IK_' + sd, b + (i if b != 91 else i // 2))
            key('Hand_IK_' + sd, 61 + i, (0, 0, .015 * math.sin(q))); key('Hand_IK_' + sd, 91 + i // 2, (g * .05 * s, .08 * s, .06 * s)); key('Hand_IK_' + sd, 141 + i, (g * .10 * f, -.14 * f, -.28 * f))
        key('Hand_IK_R', 111 + i, (-.16 * u + .42 * d, .12 * u - .34 * d, .14 * u + .04 * d)); key('Hand_IK_L', 111 + i, (.08 * d, .10 * d - .06 * u, .05 * u))
        key('Hip_IK', 61 + i, (0, 0, .012 * math.sin(q) - .02)); key('Hip_IK', 91 + i // 2, (0, .10 * s, -.03 * s)); key('Hip_IK', 111 + i, (.05 * d - .04 * u, -.05 * d, -.05 * d)); key('Hip_IK', 141 + i, (0, .05 * f, -.34 * f))
    for i in range(0, 21, 2):
        s = swing(i / 20); up = max(0, -s); dn = max(0, s)
        key('Foot_IK_L', 31 + i, (0, -.10 * dn, 0)); key('Foot_IK_R', 31 + i, (0, .06, 0)); key('Hip_IK', 31 + i, (0, -.06 * dn + .04 * up, -.10 * dn))
        for sd, k in (('L', 1), ('R', .9)): key('Hand_IK_' + sd, 31 + i, ((-.10 if sd == 'L' else .10) * dn, (-.10 * up - .42 * dn) * k, (.62 * up - .02 * dn) * k))

ORC = 'orc/x/Orc/orc.png'; TRI = 'triton/x/Triton/triton.png'; SBD = 'sinbad_blender/x/'
FUR = {'col': (.23, .15, .10), 'noise': .3, 'scale': 14}; GREY = {'col': (.20, .19, .21), 'noise': .3, 'scale': 14}
UM = 'undeadmage/x/UndeadMage/skeleton_textures/'
MON = {
    'Orc': dict(file='orc/x/Orc/orc.blend', objs=['orc', 'warhammer'], tex=[('orc', ORC), ('warhammer', 'orc/x/Orc/warhammer.png')], clips=dict(walk=clip('walk', 1, 25, W), attack=clip('attack', 1, 23, A))),
    'Triton': dict(file='triton/x/Triton/triton.blend', objs=['trident', 'trident.001'], tex=[('trident', TRI), ('trident.001', 'triton/x/Triton/trident.png')], clips=dict(walk=clip('walk', 1, 40, W), attack=clip('attack', 1, 24, A))),
    'Scorpion': dict(file='scorpion/x/Scorpion/scorpion.blend', image='scorpion/x/Scorpion/scorpion.png', size=1024, clips=dict(walk=clip('walk', 1, 28, W), attack=clip('attack', 1, 20, A))),
    'Stalker': dict(file='stalker/x/Stalker/stalker.blend', image='stalker/x/Stalker/stalker.png', clips=dict(walk=clip('walk', 1, 28, W), attack=clip('attack_02', 1, 28, A))),
    'GobShaman': dict(file='goblin_shamans/x/High Goblin Shaman.blend', objs=['Goblin', 'Skull', 'Skull staff'], mats=GOB, clips=dict(walk=clip('Action.001', 5, 13, 8, arm='GobArm'), attack=clip('Action.001', 13, 20, A, arm='GobArm'))),
    'WolfRider': dict(file='wolf_rider/x/Wolf_rider.blend', objs=['Goblin', 'Shortsword', 'Wolf.001'], mats={'Skin': GOB['Skin'], 'Fur.001': GREY, 'Fur ligth.001': {'col': (.55, .5, .45), 'noise': .2}}, clips=dict(walk=nla(5, 13, 8), attack=nla(13, 18, A))),
    'Boar': dict(file='boar/x/Boar.blend', objs=['Boar'], mats={'Fur': FUR, 'Mane.002': (.10, .055, .035)}, clips=dict(walk=nla(4, 13, W), attack=nla(13, 17, A))),
    'ArmorBoar': dict(file='boar/x/Boar.blend', objs=['ArmoredBoar'], mats={'Fur.003': GREY, 'Iron.002': (.32, .34, .40), 'Iron dark': (.14, .15, .19)}, clips=dict(walk=nla(4, 13, W), attack=nla(13, 17, A))),
    'BoarRider': dict(file='boar/x/Boar.blend', objs=['ArmoredBoarMount.001', 'Goblin.002', 'GoblinSpear.003'], tris=2600, mats={}, clips=dict(walk=nla(4, 13, W), attack=nla(13, 17, A))),
    'Minotaur': dict(file='ChargerTaur/x/ChargerTaur.blend', objs=['Minotaur', 'Minotaur.001', 'Minotaur.002', 'Minotaur.003', 'Minotaur.005', 'Circle', 'WarAxe'], clips=dict(walk=clip('Action', 5, 13, 8), attack=clip('Action', 13, 19, A))),
    'Mimic': dict(file='treasure_chest_2/x/chest_mimic_2.glb', objanim=True, tris=2600, clips=dict(walk=dict(act=None, r=[0, 50], n=8, at=[12, 16, 20, 24, 28, 24, 20, 16], dur=.8), attack=dict(act=None, r=[0, 50], n=8, at=[12, 18, 26, 36, 50, 36, 14, 12], dur=.8))),
    'Cerberus': dict(file='cerberus_v002/cerberus_v002.blend', image='cerberus_texture_0/cerberus_texture_0.png', clips=dict(walk=clip('Walk', 1, 31, W), attack=clip('Attack', 1, 41, A))),
    'Beetle': dict(file='escarabajo/x/escarabajo.blend', image='escarabajo/x/Bake-Escarabajo.png', yaw=180, clips=dict(walk=clip('escab_Walk', 0, 16, W), attack=clip('escab_Run', 0, 12, A))),
    'GobThief': dict(file='Goblin_0/x/Goblin.blend', gain=((.95, 1.2, .8), 1.3), tris=1800, uvmat={'Goblin-body': 'UVMap-goblin', 'Goblin-Knife': 'UVMap-Knife'}, mats={'Goblin-body': 'goblin-texture.png', 'Goblin-Knife': 'Goblin-Knife-texture.png'}, clips=dict(walk=clip('Run-flee', 1, 22, W, drift=True), attack=clip('Attack-two handed.002', 70, 128, A, pin=True, dur=1.0))),
    'Ogre': dict(file='sinbad_blender/x/Sinbad45.blend', objs=['Sinbad'], tris=4600, mats={'Sinbad/Body': SBD + 'sinbad_body.tga', 'Sinbad/Teeth': (.75, .7, .5), 'Sinbad/Eyes': SBD + 'sinbad_body.tga', 'Sinbad/Gold': (.85, .55, .12), 'Sinbad/Clothes': SBD + 'sinbad_clothes.tga', 'Sinbad/Spikes': SBD + 'sinbad_clothes.tga', 'Sinbad/Sheaths': SBD + 'sinbad_sword.tga'}, clips=dict(walk=clip('RunBase', 1, 21, W), attack=clip('SliceVertical', 1, 16, A))),
    'UndeadMage': dict(file='undeadmage/x/UndeadMage/UndeadMage.fbx', gen=mage, tris=4200, autotex=UM, clips=dict(walk=nla(1, 2, 8, dur=1.6), attack=nla(1, 2, A, dur=1))),
    'SpiderQueen': dict(file='Spider-Boss/x/spider_boss (1).blend', image='Spider-Boss/x/Bake-SpiderBoss.png', tris=2800, gen=spider, clips=dict(walk=nla(1, 2, 8, dur=.7), attack=nla(1, 2, A, dur=.9))),
    'Slime': dict(file='Oozey/x/Oozey/Oozey.obj', image='Oozey/x/Oozey/oozey_diffuse.png', gen=slime, clips=dict(walk=nla(1, 2, 8, dur=.8), attack=nla(1, 2, 8, dur=.8))),
    'SkeletonBow': dict(file='skull_1/x/source/squelette_arbalete.fbx', tris=1900, clips=dict(walk=clip(FX('walk'), 1, 61, W), attack=clip(FX('tir'), 1, 62, A))),
    'BoneLord': dict(file='boss_0/x/source/dhor.fbx', tris=6500, size=1024, clips=dict(walk=clip(FX('walk'), 1, 73, 12), attack=clip(FX('attaque_sol'), 1, 230, 14))),
    'Wolf': dict(file='low-poly-wolf/x/source/loup.fbx', image='low-poly-wolf/x/textures/wolf_Tex.png', clips=dict(walk=clip(FX('run'), 1, 37, W), attack=clip(FX('ATK2'), 1, 114, A))),
    'Rat': dict(file='rat_1/x/source/rat.fbx', image='rat_1/x/textures/ratTexture_02.png', prep=rat_claws, tris=1500, clips=dict(walk=clip(FX('run'), 1, 25, W), attack=clip(FX('attack'), 1, 92, A))),
    'Outlaw': dict(file='SkeletonOutlaw_0/x/SkeletonOutlaw/outlaw.blend', tris=2400, prep=fit_outlaw, mats={'Axes__Untitled_001': 'SkeletonOutlaw_0/x/SkeletonOutlaw/Textures/Axe00.png', 'Skeleton__Atlas_png': 'SkeletonOutlaw_0/x/SkeletonOutlaw/Textures/SkeletonOutlaw00.png'}, clips=dict(walk=clip('Walk00', 1, 31, W), attack=clip('Attack00', 1, 40, A))),
    'BoneGolem': dict(file='bone_golem_2021/bone_golem_2021.blend', objs=['Bone_Golem', 'Bone_Club'], mats={'Bone_Golem': 'Bone_Golem_Diffuse', 'club': 'diffuse.png'}, prep=golem_walk, tris=3200, clips=dict(walk=nla(1, 21, W, dur=1.4), attack=nla(31, 51, A, dur=1.1))),
    'GolemFire': dict(file='golem_0/golem_0.blend', image='fire_diffuse', clips=dict(walk=clip('walk', 1, 35, W), attack=clip('attack', 1, 35, A))),
}
for k, i in (('Ice', 'iceDiffuse'), ('Stone', 'stoneBaked')): MON['Golem' + k] = dict(MON['GolemFire'], image=i)

# ---- the other clips of each file (idle, further attacks, flinch, death)
K = dict
def cl(act, a, b, **k): return dict(act=act, r=[a, b], **k)
def t(a, b, **k): return dict(act=None, r=[a, b], **k)
PG = lambda **k: {n: t(0, 1, dur=d) for n, d in k.items()}
MORE = {
    'Orc': K(idle=cl('wait', 1, 125), death=cl('die', 1, 34)), 'Triton': K(idle=cl('wait', 1, 100), atk2=cl('attack_02', 1, 25), death=cl('die', 1, 35)),
    'Scorpion': K(idle=cl('idle', 1, 41), atk2=cl('attack_02', 1, 22), death=cl('die', 1, 24)), 'Stalker': K(idle=cl('wait', 1, 28), atk2=cl('attack', 1, 82, max=50), death=cl('die', 1, 17, dur=.8)),
    'GobShaman': K(idle=cl('Action.001', 1, 4, arm='GobArm', dur=1.6, at=[1, 2, 3, 4, 3, 2]), death=cl('Action.001', 21, 28, arm='GobArm')),
    'WolfRider': K(idle=t(1, 4, dur=1.4, at=[1, 2, 3, 4, 3, 2]), death=t(18, 28)), 'Boar': K(idle=t(1, 4, dur=1.4, at=[1, 2, 3, 4, 3, 2]), death=t(17, 28)), 'ArmorBoar': K(idle=t(1, 4, dur=1.4, at=[1, 2, 3, 4, 3, 2]), death=t(17, 28)), 'BoarRider': K(idle=t(1, 4, dur=1.4, at=[1, 2, 3, 4, 3, 2]), death=t(17, 28)),
    'Minotaur': K(idle=cl('Action', 1, 4, dur=1.8, at=[1, 2, 3, 4, 3, 2]), death=cl('Action', 19, 23, dur=1)),
    'Mimic': K(idle=t(0, 50, dur=1.8, at=[0, 1, 2, 3, 2, 1])),
    'Cerberus': K(idle=cl('Idle', 1, 21, dur=1.4), hit=cl('hit', 1, 21, dur=.5), death=cl('die', 1, 35)), 'Beetle': K(idle=cl('escab_Idle', 0, 16, dur=1.2)),
    'Ogre': K(idle=cl('IdleTop', 1, 120), atk2=cl('SliceHorizontal', 1, 16, dur=.9), roar=cl('DrawSwords', 1, 11, dur=1.1, at=[1, 4, 7, 10, 11, 11, 10, 8, 5, 1])),
    'SkeletonBow': K(idle=cl(FX('idle'), 1, 97), hit=cl(FX('hit'), 1, 44, dur=.5), death=cl(FX('death'), 1, 65)),
    'BoneLord': K(idle=cl(FX('idle'), 1, 97), atk2=cl(FX('repousse'), 1, 134, dur=1.9), atk3=cl(FX('tourbilol_reception'), 1, 156, dur=1.9), roar=cl(FX('invocation_squelette'), 1, 151, dur=2.1), spin=cl(FX('tourbilol'), 1, 15, dur=.5, loop=True), hit=cl(FX('hit'), 1, 144, dur=.9)),
    'Wolf': K(idle=cl(FX('idle'), 1, 78), atk2=cl(FX('ATK1'), 1, 161, dur=1.6), hit=cl(FX('hit'), 1, 73, dur=.6), death=cl(FX('death'), 1, 53)),
    'Rat': K(idle=cl(FX('idle'), 1, 81), death=cl(FX('death'), 1, 41)),
    'Outlaw': K(idle=cl('Idle00', 1, 150, max=40), attack=cl('Attack00', 1, 34), atk2=cl('Attack02', 1, 38), death=cl('Dead00', 1, 44)),
    'BoneGolem': K(idle=t(61, 81, dur=2.2), hit=t(91, 101, dur=.6), atk2=t(111, 131, dur=1.2), death=t(141, 161, dur=1.4)),
    'GolemFire': K(idle=cl('idle', 1, 100, max=50), atk2=cl('attack2', 1, 14, dur=.9), hit=cl('flinch', 1, 10, dur=.45), death=cl('die', 1, 15, dur=1)),
    'Slime': PG(idle=1.8, atk2=1.1, hit=.5, death=.7), 'SpiderQueen': PG(idle=2, atk2=1.3, atk3=1.6, roar=1.5, hit=.5, death=1.3), 'UndeadMage': PG(idle=2.4, atk2=1.4, roar=1.5, hit=.5, death=1.4),
}
MORE['GolemIce'] = MORE['GolemStone'] = MORE['GolemFire']
for k in MORE: MON[k] = dict(MON[k], clips={**MON[k]['clips'], **MORE[k]})
MON['Ogre'] = dict(MON['Ogre'], bones=44); MON['BoneLord'] = dict(MON['BoneLord'], bones=48)
# Quaternius "Cute Animated Monsters" (CC0): same small rig for all of them
def cute(n, h=None):
    fly = n in ('Cthulhu', 'YellowDragon', 'Bat', 'Ghost', 'Bee'); f = f'cute/{n}.blend'
    q = K(walk=cl('Flying', 0, 27, dur=1), idle=cl('Flying', 0, 27, dur=1.3), attack=cl('Bite_Front', 0, 27), hit=cl('HitRecieve', 0, 27, dur=.6), death=cl('Death', 0, 27)) if fly else K(walk=cl('Walk', 0, 13, dur=.8), idle=cl('Idle', 0, 60), attack=cl('Bite_Front', 0, 12, dur=.8), atk2=cl('Bite_InPlace', 0, 16, dur=1), atk3=cl('Jump', 0, 13, dur=.9), roar=cl('No', 0, 12, dur=.9, loop=True), hit=cl('HitRecieve', 0, 9, dur=.45), death=cl('Death', 0, 11, dur=.9))
    return dict(file=f, image=f'cute/{n}_Texture.png', tris=3000, clips=q)
for n in ('Yeti', 'Tree', 'Cyclops', 'Cthulhu', 'YellowDragon', 'Bat', 'Mushroom', 'Cactus', 'Demon', 'GreenDemon'): MON[n] = cute(n)
MON['BoneLord']['clips']['attack'] = dict(MON['BoneLord']['clips']['attack'], hit=.43, max=70); MON['BoneLord']['clips']['atk2']['hit'] = .2; MON['BoneLord']['clips']['atk3']['hit'] = .12

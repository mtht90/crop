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
    else:
        s = swing(t); z = 1 + (.32 * s if s < 0 else .12 * s); p[:, :2] *= 1 / math.sqrt(z); p[:, 1:2] -= k ** 1.5 * h * (.55 * s if s > 0 else .25 * s)
    p[:, 2] = lo + (p[:, 2] - lo) * z; return p + c

def spider(name, t, v):
    """legs = everything far out from the body; each swings and lifts around its root, neighbours in antiphase"""
    c = v.mean(0) * [1, 1, 0]; p = v - c; w = np.ptp(p[:, 0]); lo = p[:, 2].min(); h = np.ptp(p[:, 2]); r = np.abs(p[:, 0]); f = np.clip((r - w * .10) / (w * .4), 0, 1)
    leg = np.round((p[:, 1] - p[:, 1].min()) / np.ptp(p[:, 1]) * 5); ph = (leg % 2) * math.pi + (p[:, 0] > 0) * math.pi; a = t * 2 * math.pi
    if name == 'walk':
        p[:, 1] += f * w * .075 * np.sin(a + ph); p[:, 2] += f * h * .16 * np.maximum(0, np.cos(a + ph)); p[:, 2] += (1 - f) * h * .03 * math.sin(2 * a)
    else:
        s = swing(t); front = np.clip(-(p[:, 1]) / np.ptp(p[:, 1]) * 2, 0, 1)
        p[:, 2] += (1 - f * (1 - front)) * h * (.30 * max(0, -s) * front - .10 * max(0, s) * front); p[:, 1] -= (1 - f) * w * .16 * s + f * front * w * .14 * s; p[:, 2] += f * front * h * .35 * max(0, -s)
    return p + c

def mage(name, t, v):
    lo = v[:, 2].min(); h = np.ptp(v[:, 2]); c = v.mean(0) * [1, 1, 0]; p = v - c; k = np.clip((v[:, 2:] - lo) / h, 0, 1); a = t * 2 * math.pi; hem = np.clip(1 - k / .45, 0, 1)
    if name == 'walk':
        p[:, 2] += h * .035 * math.sin(a); p[:, 0:1] += hem * h * .035 * np.sin(a + p[:, 1:2] / h * 7); p[:, 1:2] += hem * h * .05 * np.sin(a - 1 + p[:, 0:1] / h * 6); th = np.full(len(p), .07 * math.sin(a + .6))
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
    'MineCrab': dict(file='crab/x/source/minecrab.fbx', tris=1900, clips=dict(walk=clip(FX('run_cache'), 1, 25, W), attack=clip(FX('attaque'), 1, 64, A))),
    'Rat': dict(file='rat_1/x/source/rat.fbx', image='rat_1/x/textures/ratTexture_02.png', prep=rat_claws, tris=1500, clips=dict(walk=clip(FX('run'), 1, 25, W), attack=clip(FX('attack'), 1, 92, A))),
    'Outlaw': dict(file='SkeletonOutlaw_0/x/SkeletonOutlaw/outlaw.blend', tris=2400, prep=fit_outlaw, mats={'Axes__Untitled_001': 'SkeletonOutlaw_0/x/SkeletonOutlaw/Textures/Axe00.png', 'Skeleton__Atlas_png': 'SkeletonOutlaw_0/x/SkeletonOutlaw/Textures/SkeletonOutlaw00.png'}, clips=dict(walk=clip('Walk00', 1, 31, W), attack=clip('Attack00', 1, 40, A))),
    'BoneGolem': dict(file='bone_golem_2021/bone_golem_2021.blend', objs=['Bone_Golem', 'Bone_Club'], mats={'Bone_Golem': 'Bone_Golem_Diffuse', 'club': 'diffuse.png'}, prep=golem_walk, tris=3200, clips=dict(walk=nla(1, 21, W, dur=1.4), attack=nla(31, 51, A, dur=1.1))),
    'GolemFire': dict(file='golem_0/golem_0.blend', image='fire_diffuse', clips=dict(walk=clip('walk', 1, 35, W), attack=clip('attack', 1, 35, A))),
}
for k, i in (('Ice', 'iceDiffuse'), ('Stone', 'stoneBaked')): MON['Golem' + k] = dict(MON['GolemFire'], image=i)

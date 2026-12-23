"""The set picked by the player in 2026-12: Sketchfab glTF downloads (CC BY 4.0, folder = model uid), two OpenGameArt models by CDmir (CC0) and one CC0 avatar.
Own clips are used where the file has them; what is missing (mostly blows, flinches, deaths) comes from rig.py."""
import glob, math, os, runpy, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(sys.argv[1])))
import rig
C2 = runpy.run_path(os.path.join(os.path.dirname(os.path.abspath(sys.argv[1])), 'configs2.py')); human, static, DUR = C2['human'], C2['static'], C2['DUR']
SF = lambda u: os.path.relpath((glob.glob(f'{sys.argv[3]}/sf/{u}*') or ['-'])[0], sys.argv[3]) + '/scene.gltf'  # first six digits of the uid
def cl(act, a, b, **k): return dict(act=act, r=[a, b], **k)
def own(walk, idle, attack, hit=None, death=None, **k):
    """clips of the file; without its own flinch or death the idle clip runs on and `lay` moves the whole body"""
    c = dict(walk=walk, idle=idle, attack=attack); still = lambda d: dict(idle, dur=d); c.update(k); c['hit'] = hit or still(.45); c['death'] = death or still(1.0); return c
def lay(names, lean=18, hop=.16, yaw=0):
    """rig.hopper on top of the sampled frames, only for the clips named"""
    post = rig.hopper(lean, hop); return lambda n, t, v: post(n, t, v) if n in names else v
def settle(n, t, v):  # a tail must not hold the fallen body up
    if n != 'death': return v
    v = v.copy(); lo = v[:, 2].min(); v[:, 2] = np.maximum(lo, v[:, 2] - rig.smooth((t - .3) / .3) * (np.percentile(v[:, 2], 12) - lo)); return v
def noshape(bpy, D, sc):
    for o in D:
        if o.type == 'MESH' and o.data.shape_keys: o.shape_key_clear()

def bat(name, t, v):
    """the file only hovers: dive, tumble and fall are added to it"""
    c = v.mean(0); h = np.ptp(v[:, 2]); p = v - c; S = math.sin; th = 0; d = np.zeros(3)
    if name == 'walk': th = 12
    elif name == 'attack': u, f = rig.beat(t, .36); th = -26 * u + 46 * f; d = np.array([0, .12 * u - .34 * f, .20 * u - .10 * f]) * h
    elif name == 'atk2': u = rig.smooth(t / .3) * (1 - rig.smooth((t - .3) / .1)); f = S(math.pi * min(1, max(0, (t - .3) / .5))); th = -18 * u + 26 * f; d = np.array([0, .1 * u - .3 * f, .15 * u]) * h; p = p @ rig.rot('y', 360 * rig.smooth((t - .3) / .45)).T
    elif name == 'hit': a = S(math.pi * t ** .5); th = -34 * a; d = np.array([0, .14, .05]) * h * a
    elif name == 'death': a = rig.smooth(t / .75); th = -150 * a; d = np.array([0, .08 * a, .12 * S(math.pi * min(1, t / .5)) - .55 * a * a]) * h
    p = p @ rig.rot('x', th).T + c + d
    if name == 'death': lo = v[:, 2].min() - .45 * h; p[:, 2] = np.maximum(p[:, 2], lo + .02 * h)
    return p

def turn(deg):  # models that do not face -y
    def f(bpy, D, sc):
        noshape(bpy, D, sc)
        from mathutils import Matrix
        for o in D:
            if o.parent is None: o.matrix_world = Matrix.Rotation(math.radians(deg), 4, 'Z') @ o.matrix_world
        bpy.context.view_layer.update()
    return f
SQ, FO, MU = 'squirrel/squirrel-', 'forest/texture/', 'SpikeMushroom_rig|SpikeMushroom_rig_'
RPG = 'RPG_Armed_'
MON = {
    'EarBat': dict(file=SF('ace490'), objs=['Object_8', 'Object_9'], tris=2300, size=512, post=bat, clips={k: cl('Armature|idle_bat', 0, 24, dur=d) for k, d in dict(walk=.62, idle=.9, attack=.9, atk2=1.0, hit=.45, death=.9).items()}),
    'MushMerchant': human('MushMerchant', arm=True, objs=[f'Object_{i}' for i in (15, 16, 18, 19)], tris=2600, attack='claw1', atk2='kn2', spread=6, ren={'_JNT$': '', '^COG_mush.*': 'hips', '_shoulder$': '_arm', '_elbow$': '_forearm', '_wrist$': '_hand', '_knee$': '_calf', '_clavicle$': '_clav'}, own={'_bag|_scroll|_string|_bell|_pouch': 'chest', 'flap': 'head'}),
    'GobCook': human('GobCook', arm=True, objs=['0', '1', '2', '3', 'Object_7'], tris=2600, attack='sw1', atk2='sw2', own={'Hat|Mushroom|Ear|Nose': 'head', 'weapon': 'Lhand', 'Kotel|Flask': 'hips'}),
    'SpikeShroom': dict(file=SF('ae6e49'), objs=['0'], setup=noshape, size=512, image='monster_spike_3_baseColor.jpeg', clips=own(cl(MU + 'walk', 0, 59), cl(MU + 'walk', 0, 59), cl(MU + 'attack', 0, 38), cl(MU + 'recieve_attack', 0, 28, dur=.5), cl(MU + 'die', 0, 54, dur=1.3))),
    'SkelWarrior': dict(file=SF('1337ed'), objs=['Cube_Weapons_0', 'Cylinder_Weapons_0', 'Object_11', 'Object_13', 'Object_15', 'Skelet.002_Material_0', 'Skelet.003_Material_0', 'Skelet.005_Material_0', 'Skelet.006_Material_0'], tris=2700, size=512,
        clips=static(walk=.75, idle=1.8, attack=1.2, hit=.45, death=1.1), gskin=dict(walk=('rig|Run', 0, .83), idle=('rig|Idel', 0, 1.54), attack=('rig|Attack_1', 0, 1.2), hit=('rig|Idel', 0, .3), death=('rig|Dead', 0, 1.0)), post=lay(('hit',), 20)),
    'ZombieSquirrel': dict(file='../glb/squirrel-anim.glb', objs=['Ears', 'Fingers', 'Head', 'Squirrel', 'Teeth'], tris=2700, size=512, mats={'Head': SQ + 'head.png', 'Body': SQ + 'body.png', 'Ear-Hair': (.16, .10, .07)},
        clips=own(cl('Run', 0, 9, dur=.5), cl('Idle.001', 0, 35), cl('Attack.000', 0, 22), cl('Pain.000', 0, 14, dur=.5), cl('Die.000', 0, 11, dur=.8), atk2=cl('Attack.002', 0, 22))),
    'RoosterHero': dict(file=SF('4c7ded'), objs=['Object_7'], hi=True, tris=5000, size=1024, clips=own(cl(RPG + 'Run', 0, 20, drift=True), cl(RPG + 'Idle', 0, 48), cl(RPG + 'Attack_Dual1', 0, 24, dur=1.25), cl(RPG + 'GetHit_F1', 0, 12), cl(RPG + 'Death1', 0, 26, dur=1.5),
        atk2=cl(RPG + 'Attack_Dual3', 0, 24, dur=1.25), atk3=cl(RPG + 'Attack_Kick_R1', 0, 12, dur=.9), roar=cl(RPG + 'Cast_R_Attack2', 0, 24, dur=1.4))),
    'ForestGiant': dict(file='../glb/forest-monster-final.glb', objs=['Monster', 'Tree'], tris=5200, size=1024, mats={'Monster': FO + 'forest-monster-skin1.png', 'Tree': dict(img=FO + 'tree.png', fill=(.10, .13, .035), tint=(1.7, 2.1, 1.5))},
        clips=own(cl('Walk', 0, 40), cl('Idle', 0, 191, dur=5, max=60), cl('Attack', 0, 30, dur=1.4), None, cl('Dying', 0, 35, dur=1.8), atk2=cl('Idle', 0, 60, dur=1.5)), post=lay(('hit', 'atk2'), 14)),
    'BuffWolf': human('BuffWolf', arm=True, objs=['avaR3_buffedwolf_low'], tris=5000, size=1024, attack='claw3', atk2='claw2', atk3='pound', roar='raise', own={'Tail': 'hips'}, spread=10, tail=[(0, .06, .46), (0, .28, .45), (0, .52, .45)]),
}
for k, u in dict(MushMerchant=SF('d7190f'), GobCook=SF('567b32'), BuffWolf='buffedwolf/buffedwolf.glb').items(): MON[k]['file'] = u
MON['GobCook'].update(setup=noshape); MON['BuffWolf'].update(setup=turn(180), post=settle); MON['MushMerchant'].update(setup=turn(-90))

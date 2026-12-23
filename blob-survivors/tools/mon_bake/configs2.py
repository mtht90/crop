"""Sketchfab set (all CC BY 4.0). Each source folder is the unpacked glTF download; `rig` = see rig.py."""
import os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(sys.argv[1])))
import rig
G = 'scene.gltf'
DUR = dict(walk=.9, idle=2.2, attack=1.0, atk2=1.0, atk3=1.2, hit=.45, death=1.1, breath=2.6, roar=1.6)
def static(*names, **d): return {k: dict(act=None, r=[0, 1], dur=d.get(k, DUR[k])) for k in ('walk', 'idle', 'attack', *names, 'hit', 'death')}
HIT = dict(pound=.5, slam=.48)
MOB = dict(walk=.9, idle=2.2, hit=.45, death=.95)
def human(name, px=None, tris=2300, size=512, attack='claw1', atk2='claw2', atk3=None, roar=None, idle='id_fight', dur=None, **k):
    """attack.. = clip names of public/assets/anim, or (clip, from 0..1, to 0..1)"""
    c = dict(file=f'{name}/{G}', hi=True, tris=tris, size=size)
    for q in ('objs', 'mats', 'gain', 'yaw', 'drop'):
        if q in k: c[q] = k.pop(q)
    A = {'walk': ('Jog_Fwd_Loop:lower', 'Jog_Fwd_Loop:upper'), 'idle': idle, 'attack': attack, 'atk2': atk2, 'atk3': atk3, 'roar': roar, 'hit': ('Idle_Loop:all', 'Hit_Knockback:upper'), 'death': 'Death01:all'}; cl = {}; big = 1.18 if tris > 2700 or atk3 else 1  # heavy ones swing slower
    for n, v in A.items():
        if v is None: continue
        s = v if isinstance(v, tuple) and len(v) == 3 and not isinstance(v[1], str) else (v, .2, .74) if n == 'death' else (v, .0, .62) if n == 'hit' else (v, 0, 1); cl[n] = s
    src = lambda v: rig.Clip(*([v] if isinstance(v, str) else v)).dur
    c['clips'] = {n: dict(act=None, r=[0, 1], dur=(dur or {}).get(n) or MOB.get(n) or max(.7, src(v[0]) * (v[2] - v[1])) * big, **({'hit': HIT[v[0]]} if v[0] in HIT else {})) for n, v in cl.items()}
    c['rig'] = dict(kind='human', px=px, clips=cl, **k); return c
f = lambda v: -v[:, 1]  # forward
PFX = dict(blinn7='BullKnight', blinn5='BullKnight', Material_26='OrcBerserk', Material_25='OrcBerserk')
def spec(**k): return {m: dict(img=PFX[m] + '/textures/' + m + ('_diffuse.jpeg' if m[0] == 'b' else '_diffuse.png'), add=[(PFX[m] + '/textures/' + m + '_specularGlossiness.png', v)]) for m, v in k.items()}
MON = {
    'SkelSoldier': human('SkelSoldier', dict(hips=(256, 232), chest=(244, 150), neck=(240, 98), sho=(188, 118), elb=(172, 182), wri=(138, 232), tip=(125, 275), hip=(228, 250), knee=(200, 338), ank=(238, 425), toe=(180, 452), L=dict(sho=(300, 122), elb=(352, 178), wri=(330, 245), tip=(318, 285), hip=(285, 250), knee=(300, 330), ank=(318, 425), toe=(320, 452))), attack='claw1', atk2='kn2'),
    'SkelCaptain': human('SkelCaptain', dict(hips=(240, 245), chest=(240, 165), neck=(240, 112), sho=(145, 135), elb=(103, 208), wri=(75, 275), tip=(85, 335), hip=(195, 285), knee=(160, 362), ank=(170, 425), toe=(145, 450)), tris=2600, attack='claw2', atk2='sw2', spread=8),
    'SkelGeneral': human('SkelGeneral', dict(hips=(240, 240), chest=(240, 165), neck=(240, 105), sho=(145, 145), elb=(105, 205), wri=(82, 265), tip=(85, 340), hip=(195, 270), knee=(170, 355), ank=(178, 425), toe=(165, 450)), tris=4200, size=1024, attack='claw3', atk2='sw4', atk3='slam', roar='raise', spread=8),
    'SkelMage': human('SkelMage', dict(hips=(240, 240), chest=(240, 160), neck=(240, 105), sho=(150, 125), elb=(120, 185), wri=(95, 240), tip=(95, 285), hip=(205, 268), knee=(160, 345), ank=(145, 430), toe=(135, 450)), tris=2600, attack='mg1', atk2='mg2', idle='id_staff', amp=.7),
    'GobBandit': human('GobBandit', dict(hips=(240, 285), chest=(240, 190), neck=(240, 125), sho=(150, 170), elb=(135, 225), wri=(118, 290), tip=(122, 350), hip=(195, 320), knee=(182, 385), ank=(170, 430), toe=(155, 452)), tris=2300, attack='claw1', atk2='kn2', spread=10, fit=dict(depth=.07), cape=lambda v: (f(v) < np.where(v[:, 2] > .3, -.055, -.076)) & (v[:, 2] < .74) & (np.abs(v[:, 0]) < .3)),
    'GobKnight': human('GobKnight', dict(hips=(240, 310), chest=(240, 240), neck=(240, 175), top=(240, 100), sho=(150, 185), elb=(135, 262), wri=(118, 320), tip=(125, 380), hip=(212, 335), knee=(197, 385), ank=(187, 435), toe=(180, 452)), tris=2500, attack='claw2', atk2='dash', atk3='pound', roar='raise', spread=10, fit=dict(depth=.11), fix=[(lambda v: f(v) < -.115, 'chest')]),
    'GobCommander': human('GobCommander', dict(hips=(240, 245), chest=(240, 160), neck=(240, 100), sho=(150, 140), elb=(120, 205), wri=(112, 265), tip=(120, 340), hip=(205, 290), knee=(192, 385), ank=(190, 430), toe=(180, 450)), tris=2500, attack='pound', atk2='claw3', atk3='dash', roar='raise', spread=8),
    'GobKing': human('GobKing', dict(hips=(240, 265), chest=(240, 165), neck=(240, 110), sho=(150, 150), elb=(130, 215), wri=(110, 285), tip=(110, 335), hip=(205, 300), knee=(185, 380), ank=(170, 425), toe=(155, 450)), tris=5000, size=1024, attack='slam', atk2='claw2', atk3='blast', roar='raise', spread=10, fit=dict(depth=.06), cape=lambda v: (f(v) < -.09) & (v[:, 2] < .8), capez=.78, amp=.75),
    'DarkGolem': human('DarkGolem', dict(hips=(235, 255), chest=(235, 150), neck=(232, 60), top=(232, 125), mid=235, sho=(125, 110), elb=(118, 200), wri=(90, 265), tip=(90, 370), hip=(180, 270), knee=(165, 350), ank=(155, 415), toe=(105, 450), L=dict(sho=(345, 110), elb=(365, 190), wri=(395, 260), tip=(385, 370), hip=(295, 270), knee=(310, 350), ank=(330, 415), toe=(340, 450))), tris=4200, size=1024, gain=(1.35, 1.35), attack='pound', atk2='claw3', atk3='blast', roar='raise', spread=12, amp=.65, fit=dict(top=24, bot=456, front=dict(neck=.08, top=.2))),
    'SandGolem': human('SandGolem', dict(hips=(240, 270), chest=(240, 165), neck=(240, 100), sho=(135, 145), elb=(110, 215), wri=(70, 300), tip=(45, 385), hip=(200, 300), knee=(190, 355), ank=(185, 425), toe=(180, 440)), tris=3600, size=1024, attack='slam', atk2='claw1', atk3='pound', roar='raise', spread=10, amp=.65, fit=dict(top=26, bot=454)),
    'BullKnight': human('BullKnight', mats=spec(blinn7=.8, blinn5=1.0), gain=(1.35, 1.1), arm=True, tris=5000, size=1024, objs=[f'Object_{i}' for i in (7, 9, 11, 13, 15, 17, 19, 21, 23)], attack='claw1', atk2='dash', atk3='slam', roar='raise', amp=.7, legs=.4),
    'OrcBerserk': human('OrcBerserk', square=True, mats=spec(Material_26=1.0, Material_25=.35), gain=(1.25, 1.1), arm=True, tris=4600, size=1024, objs=[f'Object_{i}' for i in (7, 9, 11, 13, 15, 17)], attack='sw1', atk2='sw4', atk3='slam', roar='raise', own={'Sword_Dummy': 'Rhand'}),
    'Backstabber': human('Backstabber', arm=True, tris=2300, objs=['Object_7'], attack='kn1', atk2='kn3'),
    'FireDrake': human('FireDrake', arm=True, tris=4600, size=1024, objs=['Object_8'], attack='claw3', atk2='claw2', atk3='pound', roar='raise', amp=.75, tail=[(0, .06, .42), (0, .25, .30), (0, .45, .29), (.05, .62, .40), (.12, .72, .50)]),
    'MushBoss': dict(file=f'MushBoss/{G}', objs=['Object_9'], hi=True, tris=4200, size=1024, clips={k: dict(act=None, r=[0, 1], dur=d, **({'hit': h} if h else {})) for k, d, h in (('walk', 1.1, 0), ('idle', 2.2, 0), ('attack', 1.4, 0), ('atk2', 1.4, .5), ('hit', .5, 0), ('death', 1.8, 0))}, post=lambda n, t, v: mush(n, t, v), gskin=dict(walk=('Walk', 0, 3.267), idle=('Idle', 0, 2.95), attack=('Attack', 0, 1.967), atk2=('Idle', 0, 1), hit=('Idle', 0, .4), death=('Die', 0, 3.2))),
    'RockGolem': dict(file=f'RockGolem/{G}', objs=['Object_7', 'Object_8'], size=512, clips=dict(walk=dict(act='Walk', r=[0, 50], dur=1.3), idle=dict(act='Idle', r=[0, 50], dur=2.4), attack=dict(act='Attack1', r=[0, 70], dur=1.7), atk2=dict(act='Attack2', r=[0, 60], dur=1.6), atk3=dict(act='Attack3', r=[0, 40], dur=1.3), roar=dict(act='Defence2', r=[0, 85], dur=1.8))),
    'RedDragon': dict(file=f'RedDragon/{G}', hi=True, tris=6000, size=1024, clips=static('atk2', 'breath', 'roar', attack=1.3, atk2=1.4, death=2), rig=dict(kind='dragon', pose=rig.dragon_pose, bones={
        'hips': (None, (0, .0, .28), (0, -.09, .37)), 'chest': ('hips', (0, -.10, .40), (0, -.19, .56)), 'neck': ('chest', (0, -.21, .58), (0, -.31, .68)), 'head': ('neck', (0, -.34, .68), (0, -.57, .58)),
        **{f'tail{i}': (('hips' if i == 0 else f'tail{i-1}'), p, q) for i, (p, q) in enumerate([((0, .11, .22), (0, .30, .18)), ((0, .30, .18), (0, .48, .25)), ((0, .48, .25), (0, .56, .40)), ((0, .56, .40), (0, .42, .57))])},
        **{s + k: (pa if pa in ('hips', 'chest') else s + pa, (g * p[0], -p[2], p[1]), (g * q[0], -q[2], q[1])) for s, g in (('L', 1), ('R', -1)) for k, pa, p, q in (
            ('wing0', 'chest', (.15, .57, .08), (.30, .72, .06)), ('wing1', 'wing0', (.30, .72, .06), (.58, .74, 0)), ('arm', 'chest', (.15, .44, .10), (.26, .33, .13)), ('fore', 'arm', (.26, .33, .13), (.40, .22, .22)),
            ('thigh', 'hips', (.15, .28, .02), (.24, .20, .08)), ('shin', 'thigh', (.24, .20, .08), (.22, .07, .02)), ('foot', 'shin', (.22, .06, .02), (.24, .02, .12)))},
    })),
    'PotPlant': dict(file=f'Plant/{G}', objs=['Object_9', 'Plant.001_Pot_0'], hi=True, tris=2300, size=512, yaw=-90, post=None, clips=static('atk2', walk=.7, attack=.9, atk2=1.1), gskin={k: ('PlantIdle', 0, .98) for k in ('walk', 'idle', 'attack', 'atk2', 'hit', 'death')}),
    'ChestMimic': dict(file=f'ChestMimic/{G}', objs=['Mimic_Mimic_0'], tris=2300, size=512, yaw=90, post=lambda *a: turned(1, 16, .14, *a), clips=static('atk2', walk=.7)),
}
def turned(s, lean, hop, name, t, v):  # the source faces -x (s=1) or +x (s=-1)
    q = rig.hopper(lean, hop)(name, t, np.c_[-s * v[:, 1], s * v[:, 0], v[:, 2]]); return np.c_[s * q[:, 1], -s * q[:, 0], q[:, 2]]
def mush(n, t, v):  # its file has no hit and only one attack: a body slam jump and a recoil on top of the idle
    return rig.hopper(14, .2)(n, t, v) if n in ('atk2', 'hit') else v
MON['PotPlant']['post'] = lambda *a: turned(-1, 17, .13, *a)
for k, m in (('Fire', None), ('Water', 'Water'), ('Earth', 'Earth')):
    MON['Crab' + k] = dict(file=f'ElemCrab/{G}', objs=['Object_7', 'Object_9'], hi=True, tris=2300, size=512, swap={'Fire': m} if m else None, clips=static('atk2', atk2=1.2), rig=dict(kind='crab', arm=True, joints=rig.crab_joints, bones=rig.crab_bones, parent=rig.CRAB_PAR, pose=rig.crab_pose))

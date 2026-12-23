"""The last ten picks of 2026-12 (Sketchfab, CC BY 4.0, folder = model uid). Own clips where the file has them; `over` turns joints on top of a clip
(rig.gltf_skin) for the blows, steps and roars that are missing. Blender axes: x = the model's left, y = back, z = up."""
import math, os, re, runpy, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(sys.argv[1])))
import rig
C3 = runpy.run_path(os.path.join(os.path.dirname(os.path.abspath(sys.argv[1])), 'configs3.py')); SF, cl, own, lay = C3['SF'], C3['cl'], C3['own'], C3['lay']
rot, beat, smooth, S, PI = rig.rot, rig.beat, rig.smooth, math.sin, math.pi
def pulse(t, a, b, c, d): return smooth((t - a) / (b - a)) * (1 - smooth((t - c) / (d - c)))
def G(dur, hit=None, **k): return {n: dict(act=None, r=[0, 1], dur=d, **({'hit': hit[n]} if hit and n in hit else {})) for n, d in dict(dur, **k).items()}
SIDE = (('l', 1), ('r', -1))

# ---- whole-body motions for four-legged and flying ones, on top of the sampled frames
def beast(lunge=.34, roll=1, pitch=1):
    def post(n, t, v):
        h = np.ptp(v[:, 2]); lo = v[:, 2].min(); c = np.array([v[:, 0].mean(), v[:, 1].mean(), lo]); p = v - c; back = np.array([0, np.percentile(p[:, 1], 80), 0]); d = np.zeros(3)
        if n == 'hit': a = S(PI * t ** .5); p = (p - back) @ rot('x', -13 * a * pitch).T + back; d = np.array([0, .12 * h * a, 0])
        elif n in ('attack', 'atk3'): u, f = beat(t, .38); p = (p - back) @ rot('x', (-15 * u + 7 * f) * pitch).T + back; d = np.array([0, (.12 * u - lunge * f) * h, .10 * h * S(PI * min(1, max(0, (t - .36) / .26)))])
        elif n == 'death':  # sinks and rolls onto its side
            a = smooth(t / .7); p[:, 2] *= 1 - .25 * a; q = p @ rot('y', 82 * a * roll).T; q[:, 2] -= q[:, 2].min(); p = q
        return p + c + d
    return post
def flyer(n, t, v):
    h = np.ptp(v[:, 2]); c = v.mean(0); p = v - c; d = np.zeros(3)
    if n == 'hit': a = S(PI * t ** .5); p = p @ rot('x', -20 * a).T; d = np.array([0, .14, .06]) * h * a
    elif n in ('attack', 'atk3'): u, f = beat(t, .4); p = p @ rot('x', -14 * u + 16 * f).T; d = np.array([0, .10 * u - .30 * f, .14 * u - .10 * f]) * h
    elif n == 'atk2':  # a full turn with the tail
        w = pulse(t, 0, .3, .3, .42); k = smooth((t - .3) / .5); p = p @ rot('z', -34 * w + 360 * k).T; d = np.array([0, 0, .12 * w]) * h
    elif n == 'roar' or n == 'breath': a = pulse(t, 0, .25, .78, 1); p = p @ rot('x', -13 * a).T; d = np.array([0, 0, .06 * a]) * h
    elif n == 'death': a = smooth(t / .8); p = p @ rot('y', 70 * a).T @ rot('x', 14 * a).T; d = np.array([0, 0, .06 * S(PI * min(1, t / .4)) - .5 * a * a]) * h
    p = p + c + d
    if n == 'death': lo = v[:, 2].min() - .3 * h; p[:, 2] = np.maximum(p[:, 2], lo + .02 * h)
    return p

# ---- 278 snowman: six stick arms, the front four fight
SN = {'r': r'^(?!.*dupli).*\.r_\d+$', 'l': r'^(?!.*dupli).*\.l_\d+$'}
def snow(n, t):
    f = [('arm_stretch.r_057', 'r', -1), ('arm_stretch.l_011', 'l', 1)]; b = [('arm_stretch_dupli_001.r_0150', r'dupli_001\.r_', -1), ('arm_stretch_dupli_001.l_0103', r'dupli_001\.l_', 1)]
    if n == 'attack': u, d = beat(t, .4); return [(j, rot('x', -118 * u - 30 * d) @ rot('y', -g * 14 * u), SN[k]) for j, k, g in f] + [(j, rot('x', -70 * u - 14 * d) @ rot('y', -g * 22 * u), k) for j, k, g in b]
    if n == 'atk2': u, d = beat(t, .34); return [(f[0][0], rot('z', -50 * u + 62 * d) @ rot('x', -58 * max(u, d)), SN['r']), (b[0][0], rot('z', -40 * u + 52 * d) @ rot('x', -40 * max(u, d)), b[0][1])]
    if n == 'roar': a = pulse(t, 0, .28, .8, 1); w = 4 * S(50 * t) * a; return [(j, rot('y', -g * (62 * a + w)) @ rot('x', -34 * a), SN[k]) for j, k, g in f] + [(j, rot('y', -g * (52 * a - w)) @ rot('x', -20 * a), k) for j, k, g in b]
# ---- 330 magma hound
def hound(n, t):
    N, H = 'DEF-spine.008_09', 'DEF-spine.010_011'; F = {'l': 'DEF-front_thigh.L_0178', 'r': 'DEF-front_thigh.R_0200'}
    if n == 'attack': u, d = beat(t, .38); return [(N, rot('x', -24 * u + 14 * d)), (H, rot('x', -16 * u + 16 * d))] + [(F[s], rot('x', -46 * u - 16 * d)) for s, g in SIDE]
    if n == 'atk2': u, d = beat(t, .36); return [(N, rot('z', -20 * u + 24 * d) @ rot('x', -10 * u + 10 * d)), (F['r'], rot('x', -78 * u - 8 * d) @ rot('z', -24 * u + 34 * d))]
    if n == 'atk3': u, d = beat(t, .42); return [(N, rot('x', -30 * u + 24 * d)), (H, rot('x', -14 * u + 20 * d))] + [(F[s], rot('x', -62 * u + 6 * d)) for s, g in SIDE]
    if n == 'roar': a = pulse(t, 0, .26, .8, 1); return [(N, rot('x', -26 * a + 2 * S(55 * t) * a)), (H, rot('x', -18 * a) @ rot('z', 9 * S(9 * t) * a))]
    if n == 'hit': a = S(PI * t ** .5); return [(N, rot('x', -16 * a) @ rot('z', 24 * a))]
    if n == 'death': a = smooth(t / .7); return [(N, rot('x', 26 * a))] + [(F[s], rot('x', 24 * a)) for s, g in SIDE]
# ---- 329 / 337 dragons
def drake(neck, head, wings):
    def f(n, t):
        a = 2 * PI * t
        if n in ('attack', 'atk3'): u, d = beat(t, .4); return [(neck, rot('x', -26 * u + 18 * d)), (head, rot('x', -14 * u + 12 * d))]
        if n == 'breath': u = pulse(t, 0, .26, .28, .38); b = pulse(t, .3, .4, .86, 1); w = S((t - .33) / .5 * 2 * PI) * b; return [(neck, rot('x', -34 * u + 12 * b) @ rot('z', 24 * w)), (head, rot('x', -22 * u + 4 * b + 2 * S(55 * t) * b) @ rot('z', 20 * w))]
        if n == 'roar': k = pulse(t, 0, .28, .8, 1); return [(neck, rot('x', -30 * k + 2 * S(60 * t) * k)), (head, rot('x', -20 * k + 3 * S(60 * t) * k))]
        if n == 'hit': k = S(PI * t ** .5); return [(neck, rot('x', -22 * k) @ rot('z', 18 * k))]
        if n == 'death': k = smooth(t / .6); return [(neck, rot('x', 34 * k))] + [(w, rot('y', g * 34 * k)) for w, (s, g) in zip(wings, SIDE)]
    return f
DD = G(dict(walk=1.0, idle=1.25, attack=1.2, atk2=1.3, breath=2.6, roar=1.6, hit=.5, death=1.5), atk3=1.4)
def dragon(uid, objs, fly, idle, attack, neck, head, wings, **k):
    return dict(file=SF(uid), objs=objs, hi=True, tris=6000, size=1024, bones=44, clips=DD, gskin=dict(walk=(fly, 0, 1.208), idle=(idle, 0, 1.208), attack=(attack, 0, 1.208), atk2=(fly, 0, 1.208), atk3=(attack, 0, 1.208), breath=(idle, 0, 2.416), roar=(idle, 0, 1.208), hit=(idle, 0, .3), death=(idle, 0, .5)), over=drake(neck, head, wings), post=flyer, **k)
RD = ('Neck.003_05', 'Head_09', ('Wing.L_014', 'Wing.R_017')); BD = ('Neck.001_06', 'Neck.003_08', ('Wing.L_025', 'Wing.R_040'))
# ---- 343 wolf with scythes out of its arms: everything but the steps is in the file
def skawg(n, t):
    a = 2 * PI * t; r = []
    if n == 'walk':
        for s, g, i in (('l', 1, ('041', '042', '018')), ('r', -1, ('049', '050', '024'))):
            f = g * S(a); up = max(0, g * math.cos(a)); r += [(f'UpperLeg.{s}_{i[0]}', rot('x', -30 * f - 12 * up)), (f'MiddleLeg.{s}_{i[1]}', rot('x', 30 * up)), ({'l': 'UpperArm.l_05', 'r': 'UpperArm.r_018'}[s], rot('x', 26 * f))]
        r += [('Stomache_02', rot('x', 10) @ rot('z', 6 * S(a))), ('TailFront_037', rot('z', 14 * S(a))), ('TailMid_038', rot('z', 14 * S(a - .8)))]
    elif n == 'roar': k = pulse(t, 0, .28, .8, 1); r = [('Stomache_02', rot('x', -16 * k)), ('Neck_030', rot('x', -34 * k + 3 * S(60 * t) * k)), ('Jaw_031', rot('x', 20 * k)), ('UpperArm.l_05', rot('y', -44 * k) @ rot('x', -16 * k)), ('UpperArm.r_018', rot('y', 44 * k) @ rot('x', -16 * k)), ('TailFront_037', rot('x', -24 * k))]
    elif n == 'hit': k = S(PI * t ** .5); r = [('Stomache_02', rot('x', -22 * k)), ('Neck_030', rot('x', -20 * k) @ rot('z', 18 * k))]
    elif n == 'death': k = smooth(t / .6); r = [('Neck_030', rot('x', 26 * k)), ('UpperArm.l_05', rot('x', -40 * k)), ('UpperArm.r_018', rot('x', -30 * k))]
    return r
# ---- 346 naga: four sword arms on a coiled snake (its file holds one long idle)
NAGA = {'lu': 'mixamorig:LeftArm_08', 'll': 'mixamorig:LeftArm.001_023', 'ru': 'mixamorig:RightArm_039', 'rl': 'mixamorig:RightArm.001_054'}
TORSO, NECK = 'mixamorig:Spine_01', 'mixamorig:Neck_04'
def naga(n, t):
    a = 2 * PI * t; A = NAGA; r = []; tail = lambda k, w: [(f'Tail{i:02d}_{81 + i:03d}', rot('z', w * S(a * k - i * .55))) for i in (3, 6, 9, 12, 15)]
    if n == 'walk': r = [(TORSO, rot('x', 7) @ rot('z', 9 * S(a)) @ rot('y', 4 * S(a + 1)))] + [(A[q], rot('x', g * 9 * S(a))) for q, g in (('lu', 1), ('ll', -1), ('ru', -1), ('rl', 1))] + tail(1, 5)
    elif n == 'idle': r = [(TORSO, rot('z', 3 * S(a)) @ rot('x', 2 * S(a)))] + tail(1, 2)
    elif n == 'attack':  # all four blades come down
        u, d = beat(t, .4); r = [(TORSO, rot('x', -20 * u + 30 * d))] + [(A[q], rot('x', -k * u + 26 * d)) for q, k in (('lu', 64), ('ll', 46), ('ru', 64), ('rl', 46))]
    elif n == 'atk2':  # cuts from the right, then from the left
        for o, sd, g in ((0, 'r', -1), (.36, 'l', 1)): u, d = beat(min(1, max(0, (t - o) / .6)), .42); r += [(TORSO, rot('z', g * (22 * u - 26 * d)) @ rot('x', 9 * d)), (A[sd + 'u'], rot('x', -42 * u + 10 * d) @ rot('z', g * (24 * u - 40 * d))), (A[sd + 'l'], rot('x', -30 * u) @ rot('z', g * (18 * u - 34 * d)))]
    elif n == 'atk3':  # whirls
        w = pulse(t, 0, .28, .3, .42); k = smooth((t - .3) / .5); e = pulse(t, .1, .3, .7, .95); r = [(TORSO, rot('z', -40 * w + 360 * k) @ rot('x', 12 * e))] + [(A[q], rot('y', -g * 34 * e)) for q, g in (('lu', 1), ('ll', 1), ('ru', -1), ('rl', -1))]
    elif n == 'roar': k = pulse(t, 0, .28, .8, 1); r = [(TORSO, rot('x', -16 * k)), (NECK, rot('x', -14 * k + 3 * S(60 * t) * k))] + [(A[q], rot('y', -g * (36 * k + 3 * S(45 * t) * k)) @ rot('x', -20 * k)) for q, g in (('lu', 1), ('ll', 1), ('ru', -1), ('rl', -1))]
    elif n == 'hit': k = S(PI * t ** .5); r = [(TORSO, rot('x', -20 * k) @ rot('z', 12 * k)), (NECK, rot('x', -12 * k))]
    elif n == 'death': k = smooth(t / .65); r = [(TORSO, rot('x', 74 * k) @ rot('y', 26 * k)), (NECK, rot('x', 16 * k))] + [(A[q], rot('x', -46 * k)) for q in ('lu', 'll', 'ru', 'rl')]
    return r
# ---- 350 cherub: huge claws, stone boots; only an idle in the file
def cherub(n, t):
    a = 2 * PI * t; L, R = 'Arm_Left_2_08', 'Arm_Right_2_025'; l2, r2 = 'Arm_Left_4_010', 'Arm_Right_4_027'; CH = 'Spine_1_02'; r = []
    if n == 'walk':
        for g, h, k in ((1, 'Leg_Left_1_00', 'Knee_Left_1_044'), (-1, 'Leg_Right_5_048', 'Knee_Right_1_050')): f = g * S(a); up = max(0, g * math.cos(a)); r += [(h, rot('x', -20 * f - 10 * up)), (k, rot('x', 10 * f + 20 * up))]
        r += [(CH, rot('x', 9) @ rot('y', 5 * S(a)) @ rot('z', 6 * S(a))), (L, rot('x', 15 * S(a))), (R, rot('x', -15 * S(a)))]
    elif n == 'attack': u, d = beat(t, .4); r = [(CH, rot('x', -14 * u + 22 * d)), (L, rot('x', -112 * u - 24 * d) @ rot('y', -10 * u)), (R, rot('x', -112 * u - 24 * d) @ rot('y', 10 * u)), (l2, rot('x', -24 * u)), (r2, rot('x', -24 * u))]
    elif n == 'atk2': u, d = beat(t, .36); r = [(CH, rot('z', 26 * u - 34 * d) @ rot('x', 8 * d)), (R, rot('x', -66 * max(u, d)) @ rot('z', 40 * u - 46 * d)), (L, rot('x', 14 * u))]
    elif n == 'atk3':  # both claws tear inward
        u, d = beat(t, .38); r = [(CH, rot('x', -10 * u + 18 * d))] + [(j, rot('x', -56 * max(u, d)) @ rot('z', g * (44 * u - 36 * d))) for j, g in ((L, -1), (R, 1))]
    elif n == 'roar': k = pulse(t, 0, .28, .8, 1); r = [(CH, rot('x', -16 * k)), ('Head_06', rot('x', -18 * k + 3 * S(60 * t) * k))] + [(j, rot('y', -g * (48 * k + 3 * S(45 * t) * k)) @ rot('x', -26 * k)) for j, g in ((L, 1), (R, -1))]
    elif n == 'hit': k = S(PI * t ** .5); r = [(CH, rot('x', -20 * k) @ rot('z', 12 * k)), (L, rot('x', -22 * k)), (R, rot('x', -22 * k))]
    elif n == 'death': k = smooth(t / .6); r = [(CH, rot('x', 20 * k)), (L, rot('x', -30 * k)), (R, rot('x', -30 * k))]
    return r
# ---- 347 minotaur with two blades: one long clip, cut into steps, a cross cut and an overhead chop
def mino(n, t):
    if n == 'roar': k = pulse(t, 0, .28, .8, 1); return [('Spine2_05', rot('x', -14 * k)), ('Head_031', rot('x', -20 * k + 3 * S(60 * t) * k)), ('UpperArm.L_010', rot('y', -44 * k)), ('UpperArm.R_035', rot('y', 44 * k))]
    if n == 'hit': k = S(PI * t ** .5); return [('Spine2_05', rot('x', -20 * k) @ rot('z', 12 * k))]
FIRST = []
def pin(n, t, v):  # on the spot; the cuts start from and return to the first step
    v = v - v.mean(0) * [1, 1, 0]; FIRST or FIRST.append(v.copy()); k = smooth((t - .72) / .28) if n == 'attack' else 1 - smooth(t / .2) if n == 'atk2' else 0
    return v * (1 - k) + FIRST[0] * k
# ---- 348 undead minotaur: stiff pieces, both hands stay on the axe
def undead(n, t, sk):
    a = 2 * PI * t; q = {b: np.eye(3) for b in sk.par}; d = np.zeros(3); g = 1
    def up(ch, gr=np.eye(3), hd=np.eye(3)): q['chest'] = q['hips'] @ ch; q['grip'] = q['chest'] @ gr; q['head'] = q['chest'] @ hd
    up(np.eye(3)); wag = 10
    if n == 'walk':
        for s, k in (('L', 1), ('R', -1)): f = k * S(a); u = max(0, k * math.cos(a)); q[s + 'thigh'] = rot('x', -24 * f - 10 * u); q[s + 'shin'] = rot('x', -14 * f + 24 * u); q[s + 'foot'] = rot('x', -4 * f + 8 * u)
        q['hips'] = rot('z', 5 * S(a)) @ rot('y', 3 * S(a)); up(rot('z', -10 * S(a)) @ rot('x', 5), rot('y', 4 * S(a)), rot('z', 6 * S(a))); g = .85; wag = 18
    elif n == 'idle': up(rot('x', 2.5 * S(a)), rot('x', 4 * S(a - .6)), rot('x', -3 * S(a - .4)))
    elif n in ('attack', 'atk3'):  # over the head and down
        k = 1.12 if n == 'atk3' else 1; u, f = beat(t, .42 if n == 'atk3' else .4); up(rot('x', (-7 * u + 30 * f) * k) @ rot('z', 12 * u), rot('x', (-82 * u + 24 * f) * k), rot('x', 14 * u - 16 * f)); d = np.array([0, .04 * u - .14 * f, 0]); q['Lthigh'] = rot('x', -26 * f); q['Rthigh'] = rot('x', 14 * f)
    elif n == 'atk2': u, f = beat(t, .38); up(rot('z', 52 * u - 70 * f) @ rot('x', 12 * f), rot('z', 18 * u - 26 * f) @ rot('x', -12 * u), rot('z', -30 * u + 40 * f)); d = np.array([0, -.08 * f, 0]); q['Rthigh'] = rot('x', -20 * f)
    elif n == 'roar': k = pulse(t, 0, .28, .8, 1); up(rot('x', -7 * k), rot('x', -40 * k + 2 * S(50 * t) * k), rot('x', -22 * k + 3 * S(60 * t) * k))
    elif n == 'hit': k = S(PI * t ** .5); up(rot('x', -8 * k) @ rot('z', 10 * k), rot('x', -20 * k), rot('x', -14 * k)); d = np.array([0, .04 * k, 0])
    elif n == 'death':
        f = smooth(t / .6); R = rot('x', -86 * f) @ rot('y', 14 * f); q = {b: R.copy() for b in q}; q['head'] = R @ rot('x', 12 * f); q['grip'] = R @ rot('x', -10 * f); q['Lthigh'] = q['Lshin'] = q['Lfoot'] = R @ rot('x', -9 * f); q['tail'] = rot('z', 176 * f) @ rot('x', 26 * f); return q, d, g  # the tail slides under the legs
    q['tail'] = q['hips'] @ rot('z', wag * S(a * (1 if n == 'walk' else 1)))
    return q, d, g
UM = r'(?:Gradiente|Material)_0$'
MON = {
    'SnowBrute': dict(file=SF('e49e29'), objs=['Object_604', 'Object_606'], hi=True, tris=6200, size=1024, bones=48, clips=G(dict(walk=.95, idle=1.7, attack=1.25, atk2=1.1, roar=1.6, hit=.45, death=1.3)), gskin=dict(walk=('Walk', 0, .76), **{k: ('Idle', 0, e) for k, e in dict(idle=1.56, attack=.4, atk2=.4, roar=.5, hit=.2, death=.4).items()}), over=snow, post=lay(('attack', 'atk2', 'hit', 'death'), 9)),
    'AxeOrc': dict(file=SF('62f163'), objs=[f'Object_{i}' for i in (7, 9, 11, 13, 15, 17, 19, 21, 23, 25)], hi=True, tris=5600, size=1024, clips=own(cl('ANM_WALK', 400, 440, drift=True, dur=1.25), cl('ANM_IDLE', 0, 40), cl('ANM_ORC_LIGHT_ATTACK', 800, 840, dur=1.2), cl('ANM_DAMAGED', 1400, 1426, dur=.6), cl('ANM_DEATH', 1360, 1384, dur=1.2),
        atk2=cl('ANM_LIGHT_ATTACK_2', 1000, 1048, dur=1.3), atk3=cl('ANM_ATTACK_CRIT', 1200, 1248, dur=1.6), roar=cl('ANM_ORC_Roar', 1536, 1608, dur=1.9))),
    'RedWyvern': dragon('5aba72', ['Object_9', 'Object_10'], *[f'Armature|Reddragon_{k}' for k in ('fly', 'idle', 'fly_attack')], *RD),
    'NightWyvern': dragon('5aba72', ['Object_66', 'Object_67'], *[f'Armature.001|Reddragon_{k}' for k in ('fly', 'idle.001', 'fly_attack')], *RD),
    'EmberDragon': dragon('ef9baf', ['Object_9', 'Object_10'], *[f'Armature.002|Black_dragon_{k}' for k in ('fly', 'fly_front', 'attack')], *BD),
    'FrostDragon': dragon('ef9baf', ['Object_86', 'Object_87'], *[f'Armature.001|Black_dragon_{k}_another' for k in ('fly', 'fly_front', 'attack')], *BD),
    'MagmaHound': dict(file=SF('bd8290'), objs=['Object_9'], hi=True, tris=5600, size=1024, bones=44, clips=G(dict(walk=.95, idle=2.4, attack=1.1, atk2=1.0, atk3=1.3, roar=1.6, hit=.45, death=1.3)), gskin=dict(walk=('Walk', 0, 1.333), **{k: ('Idle', 0, e) for k, e in dict(idle=2.5, attack=.4, atk2=.4, atk3=.4, roar=.6, hit=.2, death=.3).items()}), over=hound, post=beast()),
    'ScytheWolf': dict(file=SF('085694'), objs=['Object_88', 'Object_89'], hi=True, rest=('Armature|Attack1', .69), mats={'Emission': (.16, .04, .62)}, tris=5600, size=1024, bones=44, gain=(1.25, 1.3), clips=G(dict(walk=.9, idle=1.6, attack=1.1, atk2=1.1, atk3=1.7, roar=1.6, hit=.45, death=1.2)),
        gskin=dict(walk=('Armature|Idle1', 0, .01), idle=('Armature|Idle1', 0, 1.25), attack=('Armature|Attack1', 0, 1.25), atk2=('Armature|Attack2', 0, 1.25), atk3=('Armature|Attack3', 0, 2.5), roar=('Armature|Idle1', 0, 1.25), hit=('Armature|Idle1', 0, .3), death=('Armature|Idle1', 0, .3)), over=skawg, post=lay(('death',), 14)),
    'Naga': dict(file=SF('2fb96b'), objs=[f'Object_{i}' for i in (96, 98, 100, 102, 104, 106, 148)] + [f'Sword scimitar LP .00{i}_sword scimitar.001_0' for i in (5, 6, 8, 9)] + [f'Vambrace LP.{i}_{m}.00{k}_0' for i in ('001', '062') for m, k in (('Armor', 5), ('Body', 3))],
        hi=True, tris=13000, size=1024, bones=48, face=54, pre={'Object_98': 1 / 15.73}, stick=(r'^Sword scimitar LP \.00\d$', r'Hand(\.001)?_0'), clips=G(dict(walk=1.1, idle=2.4, attack=1.25, atk2=1.4, atk3=1.5, roar=1.7, hit=.5, death=1.5)), gskin={k: ('Scene', a, b) for k, (a, b) in dict(walk=(0, .1), idle=(0, .1), attack=(0, .1), atk2=(0, .1), atk3=(0, .1), roar=(0, .1), hit=(0, .1), death=(0, .1)).items()}, over=naga),
    'BladeMino': dict(file=SF('e822f2'), objs=['Object_101', 'Object_103', 'Object_105', 'Object_107'], hi=True, tris=5600, size=1024, bones=44, clips=G(dict(walk=1.1, idle=2.2, attack=1.15, atk2=1.45, atk3=1.9, roar=1.6, hit=.45, death=1.3)),
        gskin=dict(walk=('Walk/Attack', .5, 1.8), idle=('Idle', 0, 2.7), attack=('Walk/Attack', 2.95, 4.1), atk2=('Walk/Attack', 3.65, 5.3), atk3=('Walk/Attack', 2.95, 5.3), roar=('Idle', 0, 1), hit=('Idle', 0, .3), death=('Idle', 0, .3)), over=mino, post=lambda n, t, v: lay(('hit', 'death'), 14)(n, t, pin(n, t, v))),
    'UndeadMino': dict(file=SF('f59fc6'), objs=[f'{n}_Gradiente_0' for n in ('chr656.001', 'chr656.002', 'chr656.003', 'chr656.004', 'chr656.005', 'chr656.007', 'chr656.008', 'Cube.001', 'Cube.003', 'Cube.005', 'Cube.006', 'Cylinder.001', 'Cylinder.002', 'Cylinder.003', 'Cylinder.004', 'Cylinder.005', 'f064.001', 'f064.003', 'f064.004', 'f064.006', 'Vert.001', 'Vert.002', 'Vert.003', 'Vert.004', 'Vert.005', 'Vert.008', 'Vert.009', 'Vert.038')] + ['f064.002_Material_0'],
        tris=5200, size=1024, bones=30, clips=G(dict(walk=1.0, idle=2.2, attack=1.2, atk2=1.15, atk3=1.5, roar=1.6, hit=.45, death=1.3)), rig=dict(kind='parts', pose=undead, bones={
            'hips': (None, (0, .02, .42), (0, .02, .52)), 'chest': ('hips', (0, .0, .52), (0, -.05, .80)), 'head': ('chest', (0, -.12, .84), (0, -.26, .86)), 'grip': ('chest', (0, -.04, .76), (0, -.3, .5)), 'tail': ('hips', (0, .08, .46), (0, .45, .28)),
            **{s + k: (p if p == 'hips' else s + p, (g * a[0], a[1], a[2]), (g * b[0], b[1], b[2])) for s, g in (('L', 1), ('R', -1)) for k, p, a, b in (('thigh', 'hips', (.13, .02, .42), (.16, .02, .24)), ('shin', 'thigh', (.16, .10, .27), (.16, .13, .12)), ('foot', 'shin', (.16, .13, .10), (.16, 0, 0)))}},
            parts={r'chr656.00[2347]_|Cylinder.00[234]_|Vert.(005|008|009|038)_': 'grip', r'f064.00[23]_': 'head', r'f064.001|Cylinder.001': 'chest', r'f064.006|chr656.005': 'hips', r'f064.004': 'tail', r'Vert.001': 'Lthigh', r'Vert.002|chr656.001': 'Lshin', r'Cube.00[13]': 'Lfoot', r'Vert.003|chr656.008|Cylinder.005': 'Rthigh', r'Vert.004': 'Rshin', r'Cube.00[56]': 'Rfoot'})),
    'ClawCherub': dict(file=SF('6daf0c'), objs=[f'Object_{i}' for i in range(6, 14)], hi=True, tris=5600, size=1024, bones=44, gain=(1.25, 1.2), clips=G(dict(walk=1.15, idle=2.6, attack=1.25, atk2=1.15, atk3=1.2, roar=1.6, hit=.45, death=1.3)), gskin=dict(walk=('Idle', 0, .01), idle=('Idle', 0, 10), **{k: ('Idle', 0, .3) for k in ('attack', 'atk2', 'atk3', 'roar', 'hit', 'death')}), over=cherub, post=lay(('death',), 14)),
}

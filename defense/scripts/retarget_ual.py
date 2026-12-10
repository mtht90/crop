#!/usr/bin/env python3
"""Quaternius「Universal Animation Library 1・2」(CC0) の glb から、VRM 用のモーションデータを作る。

使い方:
  python3 scripts/retarget_ual.py UAL1_Standard.glb UAL2_Standard.glb -o public/assets/anim/motions.json

出力するのは、各ボーンの「Tポーズからのワールド回転の差分」(四元数)。
VRM の正規化ボーンは Tポーズでワールド回転が単位なので、実行時に
  local = inverse(親の差分) * 自分の差分
とすれば、どの VRM にもそのまま当てはめられる(src/motion.ts)。
"""
import argparse
import json
import struct
import sys

import numpy as np

FPS = 30

# UAL(UE マネキン) → VRM ヒューマノイド
MAP = {
    'pelvis': 'hips', 'spine_01': 'spine', 'spine_02': 'chest', 'spine_03': 'upperChest',
    'neck_01': 'neck', 'Head': 'head',
    'clavicle_l': 'leftShoulder', 'upperarm_l': 'leftUpperArm', 'lowerarm_l': 'leftLowerArm', 'hand_l': 'leftHand',
    'clavicle_r': 'rightShoulder', 'upperarm_r': 'rightUpperArm', 'lowerarm_r': 'rightLowerArm', 'hand_r': 'rightHand',
    'thigh_l': 'leftUpperLeg', 'calf_l': 'leftLowerLeg', 'foot_l': 'leftFoot', 'ball_l': 'leftToes',
    'thigh_r': 'rightUpperLeg', 'calf_r': 'rightLowerLeg', 'foot_r': 'rightFoot', 'ball_r': 'rightToes',
}

# 使うクリップ(元の名前 → ゲーム内の名前)
CLIPS = {
    'Idle_Loop': 'idle', 'Walk_Loop': 'walk', 'Jog_Fwd_Loop': 'jog', 'Sprint_Loop': 'sprint',
    'Zombie_Walk_Fwd_Loop': 'zombieWalk', 'Walk_Formal_Loop': 'walkFormal', 'Crouch_Fwd_Loop': 'crouchWalk',
    'Sword_Idle': 'swordIdle', 'Idle_Shield_Loop': 'shieldIdle', 'Spell_Simple_Idle_Loop': 'spellIdle',
    'Sword_Attack': 'swordAttack', 'Sword_Regular_A': 'slashA', 'Sword_Regular_B': 'slashB', 'Sword_Regular_C': 'slashC',
    'Sword_Heavy_Combo': 'heavyCombo', 'Sword_Dash': 'swordDash', 'Punch_Jab': 'jab', 'Punch_Cross': 'cross',
    'Melee_Hook': 'hook', 'Spell_Simple_Shoot': 'spell', 'Pistol_Shoot': 'shoot', 'OverhandThrow': 'throw',
    'Shield_Dash': 'shieldDash', 'Shield_OneShot': 'shieldBash', 'Zombie_Scratch': 'scratch',
    'Hit_Chest': 'hitChest', 'Hit_Head': 'hitHead', 'Hit_Knockback': 'knockback', 'Death01': 'death',
    'Dance_Loop': 'dance', 'Yes': 'yes', 'Idle_No_Loop': 'no', 'Idle_FoldArms_Loop': 'foldArms',
    'Jump_Start': 'jumpStart', 'Jump_Loop': 'jumpLoop', 'Jump_Land': 'jumpLand', 'Roll': 'roll',
    'NinjaJump_Start': 'bigJumpStart', 'NinjaJump_Idle_Loop': 'bigJumpLoop', 'NinjaJump_Land': 'bigJumpLand',
    'Interact': 'interact', 'LayToIdle': 'getUp',
}


def qmul(a, b):
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return np.array([
        aw * bx + ax * bw + ay * bz - az * by,
        aw * by - ax * bz + ay * bw + az * bx,
        aw * bz + ax * by - ay * bx + az * bw,
        aw * bw - ax * bx - ay * by - az * bz,
    ])


def qinv(q):
    return np.array([-q[0], -q[1], -q[2], q[3]])


def qrot(q, v):
    p = np.array([v[0], v[1], v[2], 0.0])
    return qmul(qmul(q, p), qinv(q))[:3]


def slerp(a, b, t):
    d = float(np.dot(a, b))
    if d < 0:
        b = -b
        d = -d
    if d > 0.9995:
        r = a + (b - a) * t
        return r / np.linalg.norm(r)
    th = np.arccos(d)
    return (np.sin((1 - t) * th) * a + np.sin(t * th) * b) / np.sin(th)


class Glb:
    def __init__(self, path):
        d = open(path, 'rb').read()
        jl = struct.unpack('<I', d[12:16])[0]
        self.j = json.loads(d[20:20 + jl])
        off = 20 + jl
        bl = struct.unpack('<I', d[off:off + 4])[0]
        self.bin = d[off + 8:off + 8 + bl]
        self.nodes = self.j['nodes']
        self.parent = {}
        for i, n in enumerate(self.nodes):
            for c in n.get('children', []):
                self.parent[c] = i
        self.byname = {n.get('name'): i for i, n in enumerate(self.nodes)}

    def acc(self, i):
        a = self.j['accessors'][i]
        bv = self.j['bufferViews'][a['bufferView']]
        n = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}[a['type']]
        assert a['componentType'] == 5126
        start = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
        arr = np.frombuffer(self.bin, dtype='<f4', count=a['count'] * n, offset=start)
        return arr.reshape(a['count'], n) if n > 1 else arr

    def anim(self, name):
        for a in self.j['animations']:
            if a['name'] == name:
                tracks = {}
                for ch in a['channels']:
                    s = a['samplers'][ch['sampler']]
                    tracks[(ch['target']['node'], ch['target']['path'])] = (self.acc(s['input']), self.acc(s['output']))
                return tracks
        raise KeyError(name)

    def pose(self, tracks, t):
        """時刻 t のローカル TRS(アニメが無いボーンは初期値)"""
        rot, pos, scl = {}, {}, {}
        for i, n in enumerate(self.nodes):
            rot[i] = np.array(n.get('rotation', [0, 0, 0, 1]), dtype=float)
            pos[i] = np.array(n.get('translation', [0, 0, 0]), dtype=float)
            scl[i] = np.array(n.get('scale', [1, 1, 1]), dtype=float)
        for (ni, path), (tt, vv) in tracks.items():
            k = int(np.searchsorted(tt, t))
            if k <= 0:
                v = vv[0].astype(float)
            elif k >= len(tt):
                v = vv[-1].astype(float)
            else:
                f = (t - tt[k - 1]) / max(1e-6, tt[k] - tt[k - 1])
                a, b = vv[k - 1].astype(float), vv[k].astype(float)
                v = slerp(a, b, f) if path == 'rotation' else a + (b - a) * f
            {'rotation': rot, 'translation': pos, 'scale': scl}[path][ni] = v
        return rot, pos, scl

    def world(self, rot, pos, scl):
        wr, wp, ws = {}, {}, {}

        def get(i):
            if i in wr:
                return
            p = self.parent.get(i)
            if p is None:
                wr[i], wp[i], ws[i] = rot[i], pos[i], scl[i]
                return
            get(p)
            wr[i] = qmul(wr[p], rot[i])
            wp[i] = wp[p] + qrot(wr[p], pos[i] * ws[p])
            ws[i] = ws[p] * scl[i]
        for i in range(len(self.nodes)):
            get(i)
        return wr, wp


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('glb', nargs='+')
    ap.add_argument('-o', '--out', required=True)
    args = ap.parse_args()

    out = {'fps': FPS, 'source': 'Universal Animation Library 1 & 2 by Quaternius (CC0)', 'clips': {}}
    for path in args.glb:
        g = Glb(path)
        names = {a['name'] for a in g.j['animations']}
        # Tポーズ(A_TPose の最初のフレーム)を基準にする
        rest_r, rest_p = g.world(*g.pose(g.anim('A_TPose'), 0.0))
        idx = {src: g.byname[src] for src in MAP}
        hl, hr = rest_p[idx['hand_l']], rest_p[idx['hand_r']]
        head, foot = rest_p[idx['Head']], rest_p[idx['foot_l']]
        height = head[1] - min(foot[1], 0.0) + 0.1
        hip_h = rest_p[idx['pelvis']][1]
        # 左手が +X 側なら +Z 向き(VRM 1.0 と同じ)。逆なら Y 軸まわりに180°回す
        flip = hl[0] < hr[0]
        print(f'{path}: height={height:.2f} hip={hip_h:.2f} flip={flip}', file=sys.stderr)
        ry = np.array([0, 1, 0, 0.0])
        for src, dst in CLIPS.items():
            if src not in names:
                continue
            tracks = g.anim(src)
            dur = max(float(tt[-1]) for tt, _ in tracks.values())
            n = max(2, int(round(dur * FPS)) + 1)
            bones = {v: [] for v in MAP.values()}
            hips = []
            for f in range(n):
                t = min(dur, f / FPS)
                wr, wp = g.world(*g.pose(tracks, t))
                for s, v in MAP.items():
                    i = idx[s]
                    dq = qmul(wr[i], qinv(rest_r[i]))
                    if flip:
                        dq = qmul(qmul(ry, dq), qinv(ry))
                    if dq[3] < 0:
                        dq = -dq
                    bones[v].extend(round(float(x), 4) for x in dq)
                # 腰の高さの変化(身長1に対する割合)
                hips.append(round(float((wp[idx['pelvis']][1] - hip_h) / height), 4))
            out['clips'][dst] = {'frames': n, 'dur': round(dur, 4), 'bones': bones, 'hipsY': hips}
            print(f'  {src} -> {dst}: {n} frames', file=sys.stderr)
    with open(args.out, 'w') as fp:
        json.dump(out, fp, separators=(',', ':'))
    print(f'wrote {args.out}', file=sys.stderr)


if __name__ == '__main__':
    main()

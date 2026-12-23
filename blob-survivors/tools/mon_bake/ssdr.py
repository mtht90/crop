"""Turns sampled vertex animation into a small skeleton: smooth skinning decomposition with affine bones.

X (frames, verts, 3) -> rest (verts, 3), bone ids and weights (verts, 4), bone matrices (frames, bones, 3x4).
Works for any source (armatures, props parented to bones, procedural deformation), because it only looks at the result.
"""
import numpy as np

def _fit(P, X, w):
    """best rigid motion of the points P onto X (F, V, 3) with weights w: (F, 3, 4)"""
    s = w.sum() + 1e-12; p0 = (P * w[:, None]).sum(0) / s; x0 = np.einsum('v,fvc->fc', w, X) / s
    H = np.einsum('v,va,fvb->fab', w, P - p0, X - x0[:, None]); U, _, Vt = np.linalg.svd(H); d = np.sign(np.linalg.det(np.einsum('fba,fcb->fac', Vt, U))); D = np.repeat(np.eye(3)[None], len(X), 0); D[:, 2, 2] = d
    R = np.einsum('fba,fbc,fdc->fad', Vt, D, U); return np.concatenate([R, (x0 - np.einsum('fab,b->fa', R, p0))[..., None]], -1)

def _apply(M, Ph): return np.einsum('fbac,vc->bvfa', M, Ph)

def clusters(P, X, B, rounds=3):
    V = len(P); Ph = np.c_[P, np.ones(V)]; sc = np.ptp(P, axis=0).max(); lab = np.zeros(V, int); n = 1
    while True:
        for _ in range(rounds):
            M = []
            for b in range(n):
                m = (lab == b).astype(float)
                M.append(_fit(P, X, m) if m.sum() >= 3 else None)
            E = np.full((V, n), np.inf)
            for b in range(n):
                if M[b] is None: continue
                E[:, b] = ((np.einsum('fac,vc->fva', M[b], Ph) - X) ** 2).sum(2).mean(0)
                c = P[lab == b].mean(0); E[:, b] += 2e-6 * ((P - c) ** 2).sum(1) / sc ** 2 * sc ** 2
            lab = E.argmin(1)
        if n >= B: break
        err = E.min(1); add = min(B - n, max(1, n)); taken = np.zeros(V, bool)
        for _ in range(add):  # seed new bones where the motion is explained worst
            s = np.where(taken, -1, err).argmax()
            if err[s] <= 1e-9: break
            near = np.argsort(((P - P[s]) ** 2).sum(1) + 4 * ((X[::4, :] - X[::4, s:s + 1] - (P - P[s])) ** 2).sum(2).mean(0))[:max(6, V // (B * 4))]; lab[near] = n; taken[near] = True; n += 1
            taken |= ((P - P[s]) ** 2).sum(1) < (sc * .05) ** 2
        else: continue
        break
    u, lab = np.unique(lab, return_inverse=True); return lab.ravel(), len(u)

def _weights(P, X, M, K=4, C=7):
    """per vertex: non-negative weights that sum to one over the K best of C candidate bones"""
    V = len(P); F = len(X); Y = _apply(M, np.c_[P, np.ones(V)]).transpose(1, 0, 2, 3).reshape(V, M.shape[1], -1); T = X.transpose(1, 0, 2).reshape(V, -1)
    C = min(C, Y.shape[1]); e = ((Y - T[:, None]) ** 2).sum(2); cand = np.argsort(e, 1)[:, :C]; A = np.take_along_axis(Y, cand[..., None], 1) - T[:, None]; G = np.einsum('vaf,vbf->vab', A, A) / F; G += np.eye(C) * (1e-7 + 1e-5 * np.trace(G, axis1=1, axis2=2)[:, None, None] / C)
    on = np.ones((V, C), bool)
    def solve():
        H = G * (on[:, :, None] & on[:, None, :]) + np.eye(C) * (~on)[:, :, None]; r = np.linalg.solve(H, on[..., None].astype(float))[..., 0] * on; return r / np.maximum(1e-12, r.sum(1, keepdims=True))
    for _ in range(C):
        w = solve(); neg = w < 0
        if not neg.any(): break
        k = np.where(on, w, np.inf).argmin(1); r = neg.any(1); on[np.nonzero(r)[0], k[r]] = False
    if C > K: keep = np.argsort(-w, 1)[:, :K]; m = np.zeros_like(on); np.put_along_axis(m, keep, True, 1); on &= m
    for _ in range(K):
        w = solve(); neg = w < 0
        if not neg.any(): break
        k = np.where(on, w, np.inf).argmin(1); r = neg.any(1); on[np.nonzero(r)[0], k[r]] = False
    w = np.maximum(0, w); w /= w.sum(1, keepdims=True); o = np.argsort(-w, 1)[:, :K]; return np.take_along_axis(cand, o, 1), np.take_along_axis(w, o, 1)

def solve(X, B=32, iters=10, K=4):
    X = X.astype(np.float64); P = X[0].copy(); V = len(P); sub = X[np.unique(np.linspace(0, len(X) - 1, min(len(X), 48)).astype(int))]
    lab, B = clusters(P, sub, B); M = np.stack([_fit(P, X, (lab == b).astype(float)) for b in range(B)], 1)  # F,B,3,4
    Ph = np.c_[P, np.ones(V)]; step = X[np.unique(np.linspace(0, len(X) - 1, min(len(X), 72)).astype(int))]; si = np.unique(np.linspace(0, len(X) - 1, min(len(X), 72)).astype(int))
    for it in range(iters):
        bi, bw = _weights(P, step, M[si], K); W = np.zeros((V, B)); np.put_along_axis(W, bi, bw, 1)
        if it == iters - 1: bw = np.round(bw * 255); bw[:, 0] += 255 - bw.sum(1); W[:] = 0; np.put_along_axis(W, bi, bw / 255, 1)
        A = (W[:, :, None] * Ph[:, None, :]).reshape(V, -1); lam = 1e-3; H = A.T @ A + lam * np.eye(4 * B)
        rhs = np.einsum('va,fvc->fac', A, X) + lam * M.transpose(0, 1, 3, 2).reshape(len(X), 4 * B, 3)
        S = np.linalg.solve(H, rhs.transpose(1, 0, 2).reshape(4 * B, -1)).reshape(4 * B, len(X), 3); M = S.transpose(1, 0, 2).reshape(len(X), B, 4, 3).transpose(0, 1, 3, 2)
    R = np.einsum('va,afc->fvc', A, S) - X; h = np.ptp(P, axis=0).max(); e = np.linalg.norm(R, axis=2)
    return P, bi.astype(int), bw.astype(int), M, dict(rms=float(np.sqrt((e ** 2).mean()) / h), p99=float(np.percentile(e, 99.5) / h), max=float(e.max() / h))

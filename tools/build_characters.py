#!/usr/bin/env python3
"""Sculpts the OFF THE WALL athletes from signed distance fields and writes a skinned GLB.

Every body part, garment and hairstyle is an implicit surface built from anatomical
primitives, meshed, decimated, and weighted to one shared skeleton layout. Garments are
offsets of the body they are worn on, so they share its skin weights and do not clip.

    python3 tools/build_characters.py        ->  public/models/characters.glb

To replace the art: export a GLB with the same node names (see ANIMATION_GUIDE.md).
"""
import json, struct, sys, os
import numpy as np
from skimage.measure import marching_cubes
import fast_simplification
F = np.float32
v3 = lambda *a: np.array(a, F)

# ---------------------------------------------------------------- sdf toolkit
def cone(P, a, b, ra, rb):
    a, b = v3(*a), v3(*b); ba = b - a; t = np.clip(((P - a) @ ba) / (ba @ ba), 0, 1)[:, None]
    return np.linalg.norm(P - a - t * ba, axis=1) - (ra + (rb - ra) * t[:, 0])
def ell(P, c, r):
    q = P - v3(*c); r = v3(*r); k0 = np.linalg.norm(q / r, axis=1); k1 = np.linalg.norm(q / (r * r), axis=1)
    return np.where(k1 > 1e-6, k0 * (k0 - 1) / np.maximum(k1, 1e-6), -r.min())
def smin(a, b, k):
    h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b + (a - b) * h - k * h * (1 - h)
def smax(a, b, k): return -smin(-a, -b, k)
class U:
    """Running smooth union."""
    def __init__(s, P): s.P, s.d = P, None
    def add(s, d, k=.01): s.d = d if s.d is None else smin(s.d, d, k); return s
    def cone(s, a, b, ra, rb, k=.01): return s.add(cone(s.P, a, b, ra, rb), k)
    def ell(s, c, r, k=.01): return s.add(ell(s.P, c, r), k)
    def cone2(s, a, b, ra, rb, k=.01):
        for m in (1, -1): s.cone((a[0]*m, *a[1:]), (b[0]*m, *b[1:]), ra, rb, k)
        return s
    def ell2(s, c, r, k=.01):
        for m in (1, -1): s.ell((c[0]*m, *c[1:]), r, k)
        return s
def lerp(a, b, t): return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))
def off(a, *d): return tuple(a[i] + d[i] for i in range(3))
def ss(e0, e1, x): t = np.clip((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t)
def folds(P, seed=0):
    x, y, z = P.T; s = seed * 1.7
    a = np.sin(x*31 + y*23 + np.sin(y*17 + s)*1.6 + z*19 + s); b = np.sin(-x*27 + y*37 + np.sin(x*21 - z*13 + s)*1.8 - z*15 + s*2)
    return (1 - np.abs(a))**2 * .6 + (1 - np.abs(b))**2 * .5 - .35

# ------------------------------------------------------------------- skeleton
class Rig:
    def __init__(s, sex):
        s.sex = sex; m = sex == 'm'
        s.S = (.192, 1.44, -.015) if m else (.164, 1.43, -.012); s.E = (s.S[0]+.218, s.S[1]-.186, -.02); s.W = (s.E[0]+.196, s.E[1]-.165, .008)
        s.H = (.095, .93, 0) if m else (.1, .93, 0); s.K = (.112, .51, .012); s.A = (.117, .09, -.02); s.T = (.126, .03, .105)
        s.bones = [('hips', None, (0, .97, 0)), ('spine', 'hips', (0, 1.08, -.005)), ('chest', 'spine', (0, 1.25, -.01)), ('neck', 'chest', (0, 1.49, -.018)), ('head', 'neck', (0, 1.59, -.004))]
        for n, q in (('L', 1), ('R', -1)):
            f = lambda p: (p[0]*q, p[1], p[2])
            s.bones += [('clav'+n, 'chest', (.03*q, 1.45, -.01)), ('arm'+n, 'clav'+n, f(s.S)), ('fore'+n, 'arm'+n, f(s.E)), ('hand'+n, 'fore'+n, f(s.W)), ('thigh'+n, 'hips', f(s.H)), ('shin'+n, 'thigh'+n, f(s.K)), ('foot'+n, 'shin'+n, f(s.A)), ('toe'+n, 'foot'+n, f(s.T))]
        s.ix = {b[0]: i for i, b in enumerate(s.bones)}
    def weights(s, P):
        x, y, z = P.T; ax = np.abs(x); W = np.zeros((len(P), len(s.bones)), F); L = x >= 0
        S, E, Wr = v3(*s.S), v3(*s.E), v3(*s.W); Q = np.stack([ax, y, z], 1); u = (E - S) / np.linalg.norm(E - S); l1 = np.linalg.norm(E - S); u2 = (Wr - E) / np.linalg.norm(Wr - E); l2 = np.linalg.norm(Wr - E)
        t = (Q - S) @ u; t2 = (Q - E) @ u2; perp = np.linalg.norm(Q - S - np.outer(t, u), axis=1)
        arm = ss(-.075, .05, t) * ss(1.17, 1.33, y + np.clip(t, 0, 1) * .85) * ss(.26, .17, perp - np.clip(t, 0, 1)); arm = np.where(t > .1, ss(.215, .13, perp - np.clip(t - .4, 0, .3) * .4), arm) * (ax > .07)
        fore = ss(-.04, .04, t2 + 0*l1); hand = ss(-.018, .022, t2 - l2)
        clav = ss(.03, .13, ax) * ss(1.3, 1.42, y) * (1 - arm) * .75 * ss(1.56, 1.5, y)
        head = ss(1.555, 1.615, y - z * .25); neck = ss(1.455, 1.53, y - np.abs(z)*.2) * (1 - head); chest = ss(1.13, 1.27, y); spine = ss(1.0, 1.11, y)
        legy = ss(.965, .85, y + (.06 - ax).clip(0, .06) * .6) * ss(.36, .3, ax); side = ss(-.02, .02, x)
        knee = ss(.555, .47, y); ank = ss(.115, .075, y + np.clip(-z - .03, 0, 1) * .3); toe = ss(.075, .125, z) * ank
        body = 1 - legy
        def put(n, w): W[:, s.ix[n]] += w
        T = body * (1 - arm) * (1 - clav); rest = T.copy(); put('head', rest * head); rest *= 1 - head; put('neck', rest * neck); rest *= 1 - neck; put('chest', rest * chest); rest *= 1 - chest; put('spine', rest * spine); rest *= 1 - spine; put('hips', rest)
        for n, M in (('L', L), ('R', ~L)):
            a = arm * body * M; put('clav'+n, body * (1 - arm) * clav * M); put('arm'+n, a * (1 - fore)); put('fore'+n, a * fore * (1 - hand)); put('hand'+n, a * fore * hand)
        for n, sd in (('L', side), ('R', 1 - side)):
            l = legy * sd; put('thigh'+n, l * (1 - knee)); put('shin'+n, l * knee * (1 - ank)); put('foot'+n, l * knee * ank * (1 - toe)); put('toe'+n, l * knee * ank * toe)
        ix = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, ix, 1); w /= w.sum(1, keepdims=True); return ix.astype(np.uint8), w

# ------------------------------------------------------------------- anatomy
def torso(P, g, bare=True):
    m = g.sex == 'm'; o = U(P)
    if m:
        o.ell((0, 1.29, -.008), (.158, .175, .108)).ell((0, 1.09, 0), (.13, .15, .09), .05).ell((0, .955, -.006), (.152, .115, .108), .05)
        o.cone2((.02, 1.53, -.035), (.155, 1.46, -.03), .04, .036, .03).cone2((.13, 1.34, -.045), (.09, 1.12, -.03), .055, .03, .02)
        if bare:
            o.ell2((.074, 1.34, .072), (.088, .064, .044), .01)
            for yy in (1.215, 1.155, 1.095): o.ell2((.033, yy, .078), (.033, .029, .022), .007)
            o.cone2((.105, 1.2, .05), (.1, 1.03, .045), .028, .03, .018)
    else:
        o.ell((0, 1.28, -.008), (.133, .165, .095)).ell((0, 1.1, 0), (.108, .13, .078), .05).ell((0, .955, -.006), (.158, .115, .108), .06)
        o.cone2((.02, 1.52, -.03), (.13, 1.45, -.025), .034, .03, .03).cone2((.105, 1.33, -.04), (.075, 1.13, -.025), .045, .028, .02).ell2((.06, 1.315, .062), (.062, .057, .05), .02)
        if bare: o.cone((0, 1.2, .068), (0, 1.02, .07), .02, .025, .03)
    o.ell2((.072, .925, -.068), (.084, .09, .074) if m else (.09, .092, .08), .02); return o
def arm(o, g, fat=0):
    m = g.sex == 'm'; f = (1 if m else .8); S, E, W = g.S, g.E, g.W; x = fat
    o.ell2(off(S, .008, -.002, .002), tuple(v*f + x for v in (.06, .07, .064)), .03).cone2(S, E, .049*f+x, .038*f+x, .03)
    o.cone2(off(lerp(S, E, .32), .004, .006, .022), off(lerp(S, E, .76), .002, .004, .016), .037*f+x, .031*f+x, .008).cone2(off(lerp(S, E, .22), 0, 0, -.022), off(lerp(S, E, .72), 0, 0, -.016), .038*f+x, .03*f+x, .008)
    o.cone2(E, W, .037*f+x, .027*(f*.5+.5)+x, .012).cone2(off(lerp(E, W, .02), .004, .01, .008), off(lerp(E, W, .5), .002, .004, .008), .038*f+x, .028*f+x, .01).cone2(off(lerp(E, W, .08), 0, -.004, -.012), off(lerp(E, W, .52), 0, 0, -.006), .034*f+x, .026*f+x, .01); return o
def hands(o, g, fat=0, k=.005):
    W = g.W; u = (.766, -.643, 0); n = (-.643, -.766, 0); f = 1.12 if g.sex == 'm' else 1.0; pt = lambda a, z, c=0: (W[0] + (u[0]*a + n[0]*c)*f, W[1] + (u[1]*a + n[1]*c)*f, W[2] + z*f)
    for i, (z, L) in enumerate(((.033, .078), (.011, .088), (-.011, .083), (-.032, .066))):
        o.cone2(pt(.012, z*.6), pt(.09, z), .021+fat, .0165+fat, .012)
        a, b, c = pt(.09, z), pt(.09 + L*.5, z*1.35, .01), pt(.09 + L*.93, z*1.55, .034); o.cone2(a, b, .0125+fat, .0112+fat, k).cone2(b, c, .0112+fat, .009+fat, k)
    a, b, c = pt(.022, .024), pt(.06, .055, .012), pt(.098, .07, .02); o.cone2(a, b, .018+fat, .0145+fat, .01).cone2(b, c, .0135+fat, .0105+fat, k); return o
def legs(o, g, fat=0):
    m = g.sex == 'm'; f = 1 if m else .93; H, K, A = g.H, g.K, g.A; x = fat
    o.cone2(H, K, .088*f+x, .05*f+x, .025).cone2((.14, .8, .022), (.14, .59, .026), .046*f+x, .034*f+x, .01).cone2((.082, .7, .036), (.078, .562, .036), .038*f+x, .035*f+x, .01).cone2((.108, .86, .035), (.11, .6, .05), .052*f+x, .034*f+x, .01).cone2((.11, .82, -.045), (.112, .58, -.034), .052*f+x, .034*f+x, .014)
    o.ell2((.112, .507, .042), (.036*f+x, .042+x, .026+x), .01).cone2(K, A, .044*f+x, .029+x, .015).cone2((.14, .425, -.036), (.128, .27, -.03), .042*f+x, .024+x, .009).cone2((.09, .415, -.042), (.102, .245, -.034), .046*f+x, .025+x, .009).cone2((.112, .44, .022), (.112, .2, .012), .026+x, .02+x, .012); return o
def head(o, g):
    m = g.sex == 'm'; j = 1 if m else .88
    o.cone((0, 1.44, -.022), (0, 1.6, -.004), .064 if m else .05, .06 if m else .049, .025)
    if m: o.cone2((.018, 1.46, .025), (.056, 1.62, -.012), .016, .02, .012)
    o.ell((0, 1.722, -.004), (.08, .1, .102), .03).ell((0, 1.65, .022), (.064*j, .068, .074), .03).ell((0, 1.6, .064), (.03*j, .021, .022), .024).cone2((.058*j, 1.63, .0), (.03*j, 1.602, .055), .02, .018, .02)
    o.ell2((.05, 1.683, .058), (.021, .016, .022), .014).cone2((.013, 1.722, .092), (.047, 1.727, .072), .0115 if m else .008, .009, .012)
    o.cone((0, 1.722, .088), (0, 1.684, .114), .0095, .0125, .008).ell2((.0125, 1.678, .1), (.0105, .009, .012), .005)
    o.cone2((0, 1.6515, .092), (.017, 1.649, .084), .0078, .005, .005).cone2((0, 1.641, .09), (.015, 1.643, .083), .0088, .006, .005)
    o.ell2((.082, 1.692, -.006), (.011, .031, .021), .006)
    d = ell(o.P * v3(1, 1, 1) * np.where(True, 1, 1), (0, 0, 0), (1, 1, 1))
    for q in (1, -1): d = ell(o.P, (.032*q, 1.7, .108), (.021, .0125, .02)); o.d = smax(o.d, -d, .012)
    for q in (1, -1): o.d = smin(o.d, ell(o.P, (.0315*q, 1.7005, .0765), (.0165, .0135, .0145)), .002)
    return o
def body(P, g):
    o = torso(P, g); arm(o, g); hands(o, g); legs(o, g); head(o, g); o.cone2((.117, .05, -.04), (.126, .04, .1), .032, .028, .02); return o.d

# ------------------------------------------------------------------- garments
def shell(P, d, inner, zone): return np.where(zone, np.maximum(d, -(d + inner)), d)
def tank(P, g):
    x, y, z = P.T; ax = np.abs(x); m = g.sex == 'm'; o = torso(P, g, True); d = o.d - .015
    w = .162 if m else .148; box = ell(P, (0, 1.12, .004), (w, .42, .125 if m else .118)); d = smin(d, box, .04); fl = ss(1.12, .9, y); d = d - .012 * fl
    d = d - folds(P, 1) * .0085 * (.35 + .65 * ss(1.42, 1.2, y)) - .004 * np.sin(np.arctan2(z, x) * 9) * fl
    d = np.maximum(d, .905 + .012 * np.sin(np.arctan2(z, x)*3) - y)
    c = .245 if m else .212; d = smax(d, -ell(np.stack([ax, y, z], 1), (c, 1.385, -.005), (.098, .135, .2)), .008)  # arm holes
    d = smax(d, -ell(P, (0, 1.545, .05), (.098, .155, .13)), .006); d = smax(d, -ell(P, (0, 1.55, -.05), (.09, .085, .1)), .006)
    return shell(P, d, .009, y < .97)
def tank_trim(P, g):
    x, y, z = P.T; ax = np.abs(x); c = .245 if g.sex == 'm' else .212
    return np.minimum.reduce([ell(np.stack([ax, y, z], 1), (c, 1.385, -.005), (.098, .135, .2)), ell(P, (0, 1.545, .05), (.098, .155, .13)), ell(P, (0, 1.55, -.05), (.09, .085, .1)), y - .912])
def jersey(P, g, long=False):
    x, y, z = P.T; m = g.sex == 'm'; f = 1 if m else .84; o = torso(P, g, True); d = o.d - .015; w = .168 if m else .15
    d = smin(d, ell(P, (0, 1.12, .004), (w, .42, .125)), .04) - .01 * ss(1.12, .9, y); o = U(P); o.d = d; S, E, W = g.S, g.E, g.W
    o.ell2(off(S, 0, 0, 0), (.082*f, .085*f, .084*f), .03)
    if long: o.cone2(S, E, .078*f, .062*f, .03).cone2(E, lerp(E, W, .96), .062*f, .05, .02).cone2((.02, 1.5, -.055), (.1, 1.47, -.045), .058, .045, .03).ell((0, 1.47, -.1), (.1, .07, .055), .03)
    else: o.cone2(S, lerp(S, E, .74), .078*f, .083*f, .03)
    d = o.d - folds(P, 2) * (.0095 if long else .0085) * ss(1.47, 1.36, y); lo = .895 if long else .905; d = np.maximum(d, lo - y)
    Q = np.stack([np.abs(x), y, z], 1); u = v3(*E) - v3(*S); l = np.linalg.norm(u); u /= l; t = (Q - v3(*S)) @ u
    if not long: d = np.maximum(d, np.where(np.abs(x) > .2, t - l * .7, -1))
    d = smax(d, -ell(P, (0, 1.56, .02), (.078, .095, .1)), .006); return shell(P, d, .009, (y < .96) | ((np.abs(x) > .2) & (t > l*.52) & (not long)))
def jersey_trim(P, g, long=False):
    x, y, z = P.T; Q = np.stack([np.abs(x), y, z], 1); S, E = v3(*g.S), v3(*g.E); u = E - S; l = np.linalg.norm(u); u /= l; t = (Q - S) @ u; e = [ell(P, (0, 1.56, .02), (.078, .095, .1)), y - .912]
    if not long: e.append(np.where(np.abs(x) > .2, l * .7 - t, 1))
    else: W = v3(*g.W); u2 = (W-E)/np.linalg.norm(W-E); e.append(np.where(np.abs(x) > .3, np.linalg.norm(W-E)*.96 - (Q-E)@u2, 1)); e[1] = y - .93
    return np.minimum.reduce(e)
def shorts(P, g, long=False):
    x, y, z = P.T; o = U(P); w = .166 if g.sex == 'm' else .172; o.ell((0, .985, -.004), (w, .12, .128)).ell2((.074, .92, -.066), (.098, .1, .085), .02)
    if long: o.cone2((.098, .9, 0), (.118, .52, .008), .112, .082, .03).cone2((.118, .52, .006), (.118, .17, -.014), .082, .058, .02)
    else: o.cone2((.1, .9, 0), (.136, .56, .012), .114, .124, .025)
    d = o.d - folds(P, 3) * .0105 * ss(1.0, .9, y) - .005 * np.sin(np.arctan2(z, np.abs(x) - .12) * 7) * ss(.8, .62, y)
    if long: return np.maximum(np.maximum(d, y - 1.035), .125 - y)
    d = np.maximum(np.maximum(d, y - 1.035), .585 + .02 * z - y); gap = np.where(y < .84, .016 - np.abs(x), -1); d = smax(d, gap, .01); return shell(P, d, .012, y < .665)
def shorts_trim(P, g):
    x, y, z = P.T; hem = y - .585 - .02 * z; side = np.where(np.abs(x) > .12, np.abs(z - .002 + .0) * 1.0 + .003, 1); return np.minimum(hem + .003, side)
def socks(P, g):
    x, y, z = P.T; o = U(P); K, A = g.K, g.A; o.cone2(K, A, .05, .036, .015).cone2((.14, .425, -.036), (.128, .27, -.03), .046, .03, .01).cone2((.09, .415, -.042), (.102, .245, -.034), .05, .031, .01).cone2((.117, .09, -.02), (.118, .06, 0), .04, .04, .01)
    d = o.d - .0035 * np.sin(y * 95 + np.sin(x*30)*.8) * ss(.3, .24, y) - .001*np.sin(np.arctan2(z, np.abs(x)-.115)*22); d = d - .004 * ss(.27, .3, y); return np.maximum(np.maximum(d, y - .315), .06 - y)
def shoes(P, g):
    f = 1.1 if g.sex == 'm' else 1.0; Q = P.copy(); Q[:, 0] = np.abs(Q[:, 0]) - .118; Q = Q / f; x, y, z = Q.T; cx = x - .035 * np.clip(z, 0, 1)
    o = U(Q); o.ell((0, .06, -.045), (.043, .058, .05)).cone((0, .075, -.02), (.005, .05, .09), .048, .041, .02).ell((.008, .04, .125), (.05, .04, .066), .03).cone((0, .08, -.028), (0, .125, -.034), .046, .046, .02).cone((0, .095, .02), (.003, .065, .085), .027, .024, .012)
    up = np.maximum(o.d, y - .135 - .25*np.clip(-z-.05, 0, 1)); up = np.maximum(up, .018 - y)
    t = np.clip((z + .055) / .175, 0, 1); r2 = np.hypot(cx, z - (-.055 + .175 * t)) - (.047 + .009 * np.sin(t * 3.1) * .3 + .008 * t); sole = np.maximum(r2, np.abs(y - .019) - .013) - .006; sole = np.maximum(sole, -(y - .0 - np.clip(z - .13, 0, 1) * .16)); return smin(up, sole, .003) * f
def gloves(P, g): o = U(P); hands(o, g, .0075, .004); W = g.W; o.cone2(lerp(g.E, W, .8), W, .038, .037, .01); return o.d
def band(P, g): o = U(P); o.cone2(lerp(g.E, g.W, .76), lerp(g.E, g.W, .96), .0385 if g.sex == 'm' else .033, .0365 if g.sex == 'm' else .031, .002); return o.d

# ----------------------------------------------------------------------- hair
C = (0, 1.722, -.004)
def scalp(P, grow, line=0.):
    """Head surface grown by `grow`, trimmed to a hairline."""
    d = ell(P, C, (.08+grow, .1+grow, .102+grow)); return smax(d, -hairline(P) + line, .012)
def hairline(P):
    x, y, z = P.T; ax = np.abs(x); front = y - (1.768 - ax * .1); side = y - np.where(z > .03, 1.735 - (z - .03) * -.5, np.where(z > -.02, 1.695, 1.645)); return np.where(z > .045, np.minimum(front, y - 1.71), side)
def bumps(P, f, a, s=0): x, y, z = P.T; return a * (np.sin(x*f + s) * np.sin(y*f*1.07 + s*2) * np.sin(z*f*.96 + s*3))
def balls(P, r, R, n, seed, lo=-.2, jitter=.2, sq=(1, 1, 1), c=C, keep=None):
    rng = np.random.default_rng(seed); d = None
    for i in range(n):
        yy = 1 - (i + .5) / n * (1 - lo); th = i * 2.399963 + rng.normal() * jitter; q = np.sqrt(max(0, 1 - yy*yy)); p = v3(c[0] + np.cos(th)*q*R[0], c[1] + yy*R[1], c[2] + np.sin(th)*q*R[2])
        if keep and not keep(p): continue
        b = ell(P, p, tuple(r * rng.uniform(.8, 1.2) * s for s in sq)); d = b if d is None else smin(d, b, .008)
    return d
kp = lambda p: hairline(p[None])[0] > -.004
def h_fade(P): return scalp(P, .012) - bumps(P, 260, .002)
def h_short(P): return smin(scalp(P, .02), balls(P, .026, (.082, .102, .1), 46, 3, .0, keep=kp), .01)
def h_flattop(P):
    x, y, z = P.T; q = np.stack([np.abs(x) - .07, np.abs(y - 1.822) - .034, np.abs(z + .004) - .078], 1); b = np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(1), 0) - .014; return smin(scalp(P, .009), b, .015) - bumps(P, 230, .0022)
def h_slick(P):
    x, y, z = P.T; d = smin(scalp(P, .018), ell(P, (0, 1.772, -.04), (.082, .062, .1)), .02); return d - .004 * np.abs(np.sin(x * 105 + np.sin(z*20)))
def h_spiky(P):
    d = scalp(P, .012); rng = np.random.default_rng(4)
    for i in range(34):
        yy = 1 - (i + .5) / 34 * .62; th = i * 2.4; q = np.sqrt(1 - yy*yy); n = v3(np.cos(th)*q, yy, np.sin(th)*q); a = v3(*C) + n * v3(.074, .092, .094)
        if not kp(a + n*.01): continue
        tip = a + n * rng.uniform(.045, .07) + v3(rng.normal()*.01, .018, rng.normal()*.012 + .006); d = smin(d, cone(P, a, tip, .021, .003), .007)
    return d
def h_curly(P): return smin(scalp(P, .016), balls(P, .0235, (.098, .117, .114), 78, 5, -.15, .5, keep=kp), .006)
def h_afro(P):
    d = ell(P, (0, 1.768, -.02), (.148, .138, .146)) - bumps(P, 88, .008) - bumps(P, 170, .004, 2); x, y, z = P.T; return smax(d, -(ell(P, (0, 1.675, .13), (.088, .088, .115))), .02)
def h_mohawk(P):
    d = None
    for i in range(9):
        a = -1.9 + i * .33; c = v3(0, 1.722 + np.cos(a)*.1, -.004 + np.sin(a)*.102 + .02); t = c + v3(0, np.cos(a), np.sin(a)) * .062 + v3(0, .012, -.006); b = cone(P * v3(1.5, 1, 1), c * v3(1.5, 1, 1), t * v3(1.5, 1, 1), .034, .008); d = b if d is None else smin(d, b, .008)
    return np.minimum(d, scalp(P, .004, .0))
def h_undercut(P):
    x, y, z = P.T; o = U(P); o.d = smax(ell(P, C, (.094, .115, .116)), 1.75 - y, .01); o.ell((-.045, 1.8, .045), (.062, .036, .062), .02).ell((-.075, 1.765, .05), (.026, .045, .05), .015); d = o.d - .004*np.abs(np.sin((x + z*.4) * 95)); return smin(np.maximum(d, -(ell(P, (0, 1.68, .13), (.078, .075, .1)))), scalp(P, .004), .003)
def h_bun(P): x, y, z = P.T; o = U(P); o.d = scalp(P, .014) - .003*np.abs(np.sin(np.arctan2(x, y - 1.7)*16)); o.ell((0, 1.842, -.06), (.047, .045, .047), .008).cone((0, 1.8, -.05), (0, 1.825, -.058), .03, .03, .01); return o.d
def h_puff(P): o = U(P); o.d = scalp(P, .013) - bumps(P, 200, .0015); o.d = smin(o.d, balls(P, .03, (.082, .074, .078), 60, 8, -1, .5, c=(0, 1.872, -.062)), .006); o.ell((0, 1.872, -.062), (.08, .072, .076), .01); return o.d
def h_long(P):
    x, y, z = P.T; o = U(P); o.d = scalp(P, .02); o.cone2((.055, 1.74, -.03), (.075, 1.5, -.05), .05, .035, .03).cone((0, 1.74, -.07), (0, 1.47, -.075), .066, .05, .03).cone2((.078, 1.75, .03), (.092, 1.56, .012), .02, .014, .02); return smax(o.d - .0045*np.abs(np.sin(x*88 + np.sin(y*24)*1.2)), -ell(P, (0, 1.67, .12), (.07, .105, .115)), .01)
def h_ponybase(P): x, y, z = P.T; o = U(P); o.d = scalp(P, .014) - .003*np.abs(np.sin(np.arctan2(x, -(z - .1))*24)); o.ell((0, 1.782, -.108), (.028, .028, .024), .012); return o.d
def h_head_band(P): x, y, z = P.T; e = ell(P, (0, 1.722, -.004), (.0985, .118, .1205)); yy = y - (1.768 + z * .16 - 0); return np.maximum(np.abs(e) - .0045, np.abs(yy) - .017) - .003
def h_bucket(P):
    x, y, z = P.T; r = np.hypot(x / .96, z + .004); t = np.clip((1.87 - y) / .1, 0, 1); crown = np.maximum(r - (.088 + .022 * t), np.abs(y - 1.82) - .062); br = np.clip((1.772 - y) / .05, 0, 1); brim = np.maximum(np.abs(r - (.113 + .05 * br)) - .006, np.abs(y - 1.752) - .024); return smin(crown, brim, .012) - .003 - folds(P, 5)*.003
def h_beanie(P): x, y, z = P.T; d = smax(ell(P, (0, 1.735, -.012), (.1, .125, .122)), 1.745 + z * .12 - y, .006); c = np.maximum(ell(P, (0, 1.735, -.012), (.106, .131, .128)), np.abs(y - 1.762 - z*.12) - .02); return smin(d, c, .003) - .0025*np.abs(np.sin(np.arctan2(x, z)*26))
def h_cap(P):
    x, y, z = P.T; d = smax(ell(P, (0, 1.735, -.008), (.0985, .115, .12)), 1.758 - z * .04 - y, .006); vis = np.maximum(ell(P * v3(1, 1, 1), (0, 1.762, -.135), (.085, .4, .105)), np.abs(y - 1.768 - (z + .1) * .22 + x*x*2.2) - .0045); return smin(d, vis, .006)
def hoops(P):
    d = None
    for q in (1, -1): y = P - v3(.092*q, 1.638, -.004); r = np.hypot(np.hypot(y[:, 1], y[:, 2]) - .021, y[:, 0]) - .0036; d = r if d is None else np.minimum(d, r)
    return d
HAIR = dict(fade=h_fade, short=h_short, flattop=h_flattop, slick=h_slick, spiky=h_spiky, curly=h_curly, afro=h_afro, mohawk=h_mohawk, undercut=h_undercut, bun=h_bun, puff=h_puff, long=h_long)

def strands(kind):
    """Dreads, box braids and ponytails are swept tubes with a sway weight along their length."""
    rng = np.random.default_rng(11); V, N, I, SW = [], [], [], []
    def tube(pts, r0, r1, sides, knots, sway):
        pts = np.array(pts, F); n = len(pts); base = sum(map(len, V)); ring = []
        for i in range(n):
            t = pts[min(i+1, n-1)] - pts[max(i-1, 0)]; t /= np.linalg.norm(t) + 1e-9; a = np.cross(t, v3(0, 0, 1) if abs(t[2]) < .9 else v3(1, 0, 0)); a /= np.linalg.norm(a); b = np.cross(t, a); u = i / (n - 1); r = (r0 + (r1 - r0) * u) * (1 + knots * (.22 if i % 2 else -.12)); r = r * (.35 if i == n-1 else 1)
            for s in range(sides): q = s / sides * 2 * np.pi; d = a * np.cos(q) + b * np.sin(q); ring.append((pts[i] + d * r, d, u * sway))
        V.append(np.array([r[0] for r in ring], F)); N.append(np.array([r[1] for r in ring], F)); SW.append(np.array([r[2] for r in ring], F))
        for i in range(n - 1):
            for s in range(sides): p, q = base + i*sides + s, base + i*sides + (s+1) % sides; I.extend([(p, q, p + sides), (q, q + sides, p + sides)])
        for s in range(1, sides - 1): I.append((base + (n-1)*sides, base + (n-1)*sides + s, base + (n-1)*sides + s + 1))
    if kind in ('dreads',):
        for i in range(58):
            yy = 1 - (i + .5) / 58 * .82; th = i * 2.4 + rng.normal() * .15; q = np.sqrt(1 - yy*yy); d = v3(np.cos(th)*q, yy, np.sin(th)*q); a = v3(*C) + d * v3(.078, .098, .1)
            if not kp(a + d*.012): continue
            out = d * v3(1, .45, 1) + v3(0, .12, -.22); out /= np.linalg.norm(out) + 1e-6; L = rng.uniform(.1, .165) * (1 - .42 * max(0, d[2])); pts = []
            for k in range(8): u = k / 7; pts.append(a + d * .02 * min(1, u*4) + out * L * u * .78 + v3(0, .062 * np.sin(u*2.4) - .115 * u*u, 0) + rng.normal(size=3).astype(F) * .003)
            tube(pts, .0125, .0095, 5, 1, 1)
    if kind == 'braids':
        for i in range(26):
            a = v3(rng.normal() * .012, 1.79 + rng.normal() * .01, -.112); th = (i / 26 - .5) * 1.7; L = rng.uniform(.3, .42); pts = [a]
            for k in range(1, 12): u = k / 11; pts.append(a + v3(np.sin(th) * .1 * np.sin(u*1.9), .035*np.sin(u*3) - L * u*u*.82 - .05*u, -.075 * np.sin(u*2.2) - .02 + rng.normal()*.002))
            tube(pts, .0095, .0068, 5, 1, 1.25)
    if kind == 'ponytail':
        for i in range(12):
            a = v3(0, 1.785, -.112); th = i / 12 * 6.283; pts = []
            for k in range(11): u = k / 10; sp = .032 * np.sin(min(1, u*1.5) * 1.9); pts.append(a + v3(np.cos(th)*sp, .03*np.sin(u*3) - .26*u*u - .03*u + np.sin(th)*sp*.6, -.07*np.sin(u*2.3) - .012 + np.sin(th)*sp*.5) + v3(np.sin(u*9 + th)*.006, 0, 0))
            tube(pts, .016, .006, 5, .4, 1.1)
    return np.concatenate(V), np.concatenate(N), np.array(I, np.uint32), np.concatenate(SW)

# -------------------------------------------------------------------- meshing
def grid_eval(f, lo, hi, h):
    ax = [np.arange(lo[i], hi[i] + h, h, F) for i in range(3)]; nx, ny, nz = map(len, ax); vol = np.empty((nx, ny, nz), F); yy, zz = np.meshgrid(ax[1], ax[2], indexing='ij')
    for i in range(0, nx, 8): k = ax[0][i:i+8]; P = np.stack([np.repeat(k, ny*nz), np.tile(yy.ravel(), len(k)), np.tile(zz.ravel(), len(k))], 1); vol[i:i+8] = f(P).reshape(len(k), ny, nz)
    return vol, v3(*lo)
LOD = 1.
def mesh(f, lo, hi, h, tris, ink=.012):
    tris = max(120, int(tris * LOD)); h = h if LOD == 1 else h * 1.25
    vol, o = grid_eval(f, lo, hi, h); V, I, _, _ = marching_cubes(vol, 0, spacing=(h, h, h)); V = V.astype(F) + o; I = I[:, ::-1].astype(np.uint32)
    # drop specks
    if len(I) > tris: V, I = fast_simplification.simplify(V, I.astype(np.int32), target_count=tris, agg=4); V = V.astype(F); I = I.astype(np.uint32)
    e = h * .5; G = np.stack([f(V + v3(*(e if j == i else 0 for j in range(3)))) - f(V - v3(*(e if j == i else 0 for j in range(3)))) for i in range(3)], 1); N = G / (np.linalg.norm(G, axis=1, keepdims=True) + 1e-9)
    t = np.cross(V[I[:, 1]] - V[I[:, 0]], V[I[:, 2]] - V[I[:, 0]]); fn = N[I].mean(1)
    if (t * fn).sum(1).mean() < 0: I = I[:, [0, 2, 1]]
    a = np.clip(1 - f(V + N * ink) / ink, 0, 1); b = np.clip(1 - f(V + N * ink * 3) / (ink * 3), 0, 1); return V, N.astype(F), I, np.clip(a * .75 + b * .6, 0, 1).astype(F)

MAT = dict(skin=0, top=1, bottom=3, sock=5, shoe=7, hair=10, band=11, wrist=12, glove=14, face=15, hat=9, gold=8)
class Out:
    def __init__(s): s.meshes = {}
    def add(s, name, sex, V, N, I, mat, ink, trim=None, mass=None, extra=None, mask=None, uv=None):
        n = len(V); z = np.zeros(n, F); ix, w = RIG[sex].weights(V) if not name.startswith('hair_') and not name.startswith('acc_') else (np.tile(np.array([[4, 0, 0, 0]], np.uint8), (n, 1)), np.tile(v3(1, 0, 0, 0), (n, 1)))
        trim = z + 1 if trim is None else np.clip(trim * 10 + .5, 0, 1); data = np.stack([ink, trim, z if mass is None else mass, z if extra is None else extra], 1)
        s.meshes[('' if LOD == 1 else 'lo_') + name] = dict(pos=V, nrm=N, idx=I, mat=np.broadcast_to(np.asarray(mat, np.uint8), n).copy(), data=np.clip(data * 255, 0, 255).astype(np.uint8), mask=np.zeros(n, np.uint8) if mask is None else mask, uv=np.zeros((n, 2), F) if uv is None else uv, joints=ix, weights=w, sex=sex); print(f'{name:16s} {n:6d} verts {len(I):6d} tris', flush=True)
RIG = dict(m=Rig('m'), f=Rig('f'))
def mass_of(P):
    x, y, z = P.T; ax = np.abs(x); return np.clip(ss(.2, .5, y) * ss(1.56, 1.45, y) * (1 - .75 * np.exp(-((y - .51)/.05)**2)) * np.where((ax > .3) & (y > 1.05), ss(.62, .5, ax), 1), 0, 1)

def build():
    global LOD
    out = Out()
    for LOD in (1., .42): sculpt(out)
    write(out, os.path.join(os.path.dirname(__file__), '..', 'public', 'models', 'characters.glb'))
def sculpt(out):
    q = '--fast' in sys.argv; H = .009 if q else .0062
    for sex in 'mf':
        g = RIG[sex]; f = lambda P: body(P, g); top = g.W[0] + .2
        V, N, I, ink = mesh(f, (-top, 0, -.17), (top, 1.85, .17), H, 9000)
        # find what each garment hides
        garments = dict(tank=lambda P: tank(P, g), jersey=lambda P: jersey(P, g), hoodie=lambda P: jersey(P, g, True), shorts=lambda P: shorts(P, g), joggers=lambda P: shorts(P, g, True), socks=lambda P: socks(P, g))
        solid = dict(tank=lambda P: ns(tank, P, g), jersey=lambda P: ns(jersey, P, g), hoodie=lambda P: ns(jersey, P, g, True), shorts=lambda P: ns(shorts, P, g), joggers=lambda P: ns(shorts, P, g, True), socks=garments['socks'])
        mask = np.zeros(len(V), np.uint8)
        for b, k in enumerate(solid): mask |= ((solid[k](V) < -.003).astype(np.uint8) << b)
        mask |= ((V[:, 1] < .1).astype(np.uint8) << 5); Q = np.stack([np.abs(V[:, 0]), V[:, 1], V[:, 2]], 1); u2 = v3(*g.W) - v3(*g.E); l2 = np.linalg.norm(u2); t = (Q - v3(*g.E)) @ (u2 / l2); far = np.abs(V[:, 0]) > .35
        mask |= ((far & (t > l2 * .84)).astype(np.uint8) << 6)
        # arm parameter for sleeves/tattoos goes in uv; head gets planar face uv
        hd = V[:, 1] - V[:, 2]*.25 > 1.565; uv = np.zeros((len(V), 2), F); uv[:] = np.stack([.5 + V[:, 0] / .2, np.clip((V[:, 1] - 1.575) / .26, -3, 2)], 1); uv[(V[:, 2] < .02) & hd, 1] = np.where(V[(V[:, 2] < .02) & hd, 1] > 1.8, 1.3, uv[(V[:, 2] < .02) & hd, 1]); S, E = v3(*g.S), v3(*g.E); u1 = E - S; l1 = np.linalg.norm(u1); ta = (Q - S) @ (u1 / l1); arm_t = np.where(t > 0, l1 + t, ta); isarm = (np.abs(V[:, 0]) > g.S[0] - .04) & (V[:, 1] > .95) & ~hd
        uv[isarm] = np.stack([np.sign(V[isarm, 0]) * (2 + arm_t[isarm]), np.arctan2(V[isarm, 2], (Q[isarm] - S) @ v3(.643, .766, 0))], 1)
        out.add(f'{sex}_body', sex, V, N, I, MAT['face'], ink, trim=hairline(V) * hd * 4 + (~hd) * -1., mass=mass_of(V), mask=mask, uv=uv)
        box = (-.36, .8, -.2), (.36, 1.62, .22)
        for nm, fn, lo, hi, tr, mt, trim in (('tank', garments['tank'], (-.3, .86, -.22), (.3, 1.56, .22), 3200, 'top', tank_trim), ('jersey', garments['jersey'], (-.42, .86, -.22), (.42, 1.6, .22), 3600, 'top', jersey_trim), ('hoodie', garments['hoodie'], (-.66, .86, -.24), (.66, 1.62, .22), 4600, 'top', lambda P, g: jersey_trim(P, g, True)),
            ('shorts', garments['shorts'], (-.32, .54, -.24), (.32, 1.06, .24), 3000, 'bottom', shorts_trim), ('joggers', garments['joggers'], (-.32, .1, -.24), (.32, 1.06, .24), 3600, 'bottom', lambda P, g: np.minimum(np.where(np.abs(P[:, 0]) > .1, np.abs(P[:, 2]) + .003, 1), P[:, 1] - .125)),
            ('socks', garments['socks'], (-.22, .04, -.12), (.22, .33, .1), 1300, 'sock', lambda P, g: np.minimum(np.abs(P[:, 1] - .283), 1) - .006), ('shoes', lambda P: shoes(P, g), (-.22, -.01, -.14), (.22, .16, .24), 2600, 'shoe', None), ('gloves', lambda P: gloves(P, g), (-top, .8, -.12), (top, 1.2, .13), 2400, 'glove', None), ('wrist', lambda P: band(P, g), (-top, .95, -.06), (top, 1.2, .07), 360, 'wrist', None)):
            V, N, I, ink = mesh(fn, lo, hi, H * (.8 if nm in ('shoes', 'gloves', 'socks', 'wrist') else 1), tr, .014 if nm not in ('shoes', 'gloves') else .009)
            ex = None; tm = None if trim is None else trim(V, g)
            if nm == 'shoes': fs = 1.1 if sex == 'm' else 1; tm = V[:, 1] / fs - .036; ax = (np.abs(V[:, 0]) - .118) / fs; zz = V[:, 2] / fs; ex = (ss(.03, .018, np.abs(ax - .003)) * ss(.0, .02, zz) * ss(.105, .085, zz) * (N[:, 1] > .3))
            uv = np.stack([V[:, 0] * np.where(V[:, 2] < 0, -1, 1), V[:, 1]], 1) if nm in ('tank', 'jersey', 'hoodie') else np.stack([V[:, 0], V[:, 2]], 1); out.add(f'{sex}_{nm}', sex, V, N, I, MAT[mt], ink, trim=tm, mass=mass_of(V) if nm not in ('socks', 'shoes', 'gloves') else None, extra=ex, uv=uv)
    lo, hi = (-.2, 1.42, -.25), (.2, 2.0, .2)
    for k, f in HAIR.items(): V, N, I, ink = mesh(f, lo, hi, .0055, 900 if k in ('fade',) else 2200 if k in ('curly', 'puff', 'spiky') else 1600, .01); out.add('hair_' + k, 'm', V, N, I, MAT['hair'], ink, extra=np.clip((1.62 - V[:, 1]) * 5, 0, 1) if k == 'long' else None)
    for k in ('dreads', 'braids', 'ponytail'):
        V, N, I, ink = mesh(h_fade if k == 'dreads' else h_ponybase, lo, hi, .0055, 700, .01); v, n, i, sw = strands(k); i2 = np.concatenate([I, i + len(V)]); s = np.concatenate([np.zeros(len(V), F), np.clip(sw / 1.25, 0, 1)]); a = np.concatenate([ink, np.clip(.55 - sw * .6, 0, 1)]); out.add('hair_' + k, 'm', np.concatenate([V, v]), np.concatenate([N, n]), i2, MAT['hair'], a, extra=s)
    for k, f, mt, t in (('headband', h_head_band, 'band', 700), ('bucket', h_bucket, 'hat', 1000), ('beanie', h_beanie, 'hat', 1100), ('cap', h_cap, 'hat', 1000), ('hoops', hoops, 'gold', 400)): V, N, I, ink = mesh(f, lo, hi, .0042 if k != 'hoops' else .003, t, .008); out.add('acc_' + k, 'm', V, N, I, MAT[mt], ink * .7)
def ns(fn, P, g, *a):
    """Garment as a solid (no hollow openings) for coverage tests."""
    global shell; keep = shell; globals()['shell'] = lambda P, d, i, z: d
    try: return fn(P, g, *a)
    finally: globals()['shell'] = keep

# ---------------------------------------------------------------------- glTF
def write(out, path):
    buf = bytearray(); views, acc = [], []
    def put(arr, comp, typ, target=None, norm=False, mm=False):
        while len(buf) % 4: buf.append(0)
        views.append({'buffer': 0, 'byteOffset': len(buf), 'byteLength': arr.nbytes, **({'target': target} if target else {})}); buf.extend(arr.tobytes()); a = {'bufferView': len(views) - 1, 'componentType': comp, 'count': len(arr), 'type': typ}
        if norm: a['normalized'] = True
        if mm: a['min'] = arr.min(0).tolist(); a['max'] = arr.max(0).tolist()
        acc.append(a); return len(acc) - 1
    nodes, skins, meshes, roots = [], [], [], []
    for sex in 'mf':
        g = RIG[sex]; base = len(nodes); pos = {b[0]: v3(*b[2]) for b in g.bones}
        for n, par, p in g.bones: nodes.append({'name': f'{sex}_{n}', 'translation': (pos[n] - (pos[par] if par else 0)).tolist()})
        for i, (n, par, p) in enumerate(g.bones):
            if par: nodes[base + g.ix[par]].setdefault('children', []).append(base + i)
        ibm = np.tile(np.eye(4, dtype=F), (len(g.bones), 1, 1))
        for i, b in enumerate(g.bones): ibm[i, 3, :3] = -pos[b[0]]
        skins.append({'name': sex, 'joints': list(range(base, base + len(g.bones))), 'skeleton': base, 'inverseBindMatrices': put(ibm.reshape(-1, 16), 5126, 'MAT4')}); roots.append(base)
    for name, m in out.meshes.items():
        small = len(m['pos']) < 65536; A = {'POSITION': put(m['pos'], 5126, 'VEC3', 34962, mm=True), 'NORMAL': put(np.concatenate([np.clip(np.round(m['nrm'] * 127), -127, 127).astype(np.int8), np.zeros((len(m['pos']), 1), np.int8)], 1), 5120, 'VEC3', 34962, True), 'TEXCOORD_0': put(m['uv'].astype(F), 5126, 'VEC2', 34962), 'JOINTS_0': put(m['joints'], 5121, 'VEC4', 34962), 'WEIGHTS_0': put(np.round(m['weights'] * 255).astype(np.uint8), 5121, 'VEC4', 34962, True), '_DATA': put(m['data'], 5121, 'VEC4', 34962, True), '_TAG': put(np.stack([m['mat'], m['mask'], 0*m['mat'], 0*m['mat']], 1), 5121, 'VEC4', 34962)}
        views[acc[A['NORMAL']]['bufferView']]['byteStride'] = 4
        meshes.append({'name': name, 'primitives': [{'attributes': A, 'indices': put(m['idx'].astype(np.uint16 if small else np.uint32).reshape(-1), 5123 if small else 5125, 'SCALAR', 34963)}]}); nodes.append({'name': 'mesh_' + name, 'mesh': len(meshes) - 1, 'skin': 0 if m['sex'] == 'm' else 1}); roots.append(len(nodes) - 1)
    while len(buf) % 4: buf.append(0)
    j = json.dumps({'asset': {'version': '2.0', 'generator': 'OFF THE WALL build_characters.py'}, 'scene': 0, 'scenes': [{'nodes': roots}], 'nodes': nodes, 'skins': skins, 'meshes': meshes, 'accessors': acc, 'bufferViews': views, 'buffers': [{'byteLength': len(buf)}]}, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb') as f: f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(buf)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(buf), 0x004E4942) + buf)
    print('wrote', path, os.path.getsize(path) // 1024, 'KB')
if __name__ == '__main__': build()

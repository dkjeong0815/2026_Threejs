# 종이 마을의 모든 조각. build()가 Paper와 등불 자리, 집 상자를 돌려줌
import math
import random
from mathutils import Matrix, Vector
from paper import Paper, T, T3, R, rect, circle, window

rnd = random.Random(1224)
STEP = 0.13
LAYERS = []  # (윤곽 함수, 높이)


def blob(cx, cy, rx, ry, seed, n=110):
    pts = []
    for i in range(n):
        a = math.tau * i / n
        k = 1 + 0.045 * math.sin(a * 3 + seed) + 0.03 * math.sin(a * 5 - seed * 1.7) + 0.016 * math.sin(a * 9 + seed * 2.3)
        pts.append((cx + math.cos(a) * rx * k, cy + math.sin(a) * ry * k))
    return pts


def inside(p, poly):
    x, y = p
    c = False
    for i in range(len(poly)):
        (x1, y1), (x2, y2) = poly[i - 1], poly[i]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            c = not c
    return c


for i in range(11):
    k = i / 10
    pair = i // 2 + (i % 2) * 0.24
    s = pair / 5.24
    LAYERS.append(blob(0.9 + s * 0.3, 1.5 + s * 1.7, 9.4 - s * 6.7, 5.7 - s * 4.0, 0.7 + s * 1.3))


def ground(x, y):
    return sum(STEP for l in LAYERS if inside((x, y), l))


def terrain(p):
    p.thin = 0
    p.density = 0.62
    for i, l in enumerate(LAYERS):
        t, z = STEP - 0.006, i * STEP
        if i + 1 == len(LAYERS):
            p.sheet(l, (), T3(0, 0, z), t=t, back=False)
            break
        nxt = LAYERS[i + 1]
        cx = sum(q[0] for q in nxt) / len(nxt)
        cy = sum(q[1] for q in nxt) / len(nxt)
        inner = [(cx + (x - cx) * 0.93, cy + (y - cy) * 0.93) for x, y in nxt]
        n = len(l)
        # 위에 덮여 보이지 않는 가운데는 비우고, 고리를 여러 조각으로 나눔
        for k in range(n):
            if k % 6 == 0:
                p.island()
            q = [l[k], l[(k + 1) % n], inner[(k + 1) % n], inner[k]]
            a = math.tau * (k // 6 * 6 + 3) / n + math.pi / 2  # 조각을 눕혀 자리를 아낌
            p.face([(x, y, z + t) for x, y in q], [(x * math.cos(a) + y * math.sin(a) + p.u, -x * math.sin(a) + y * math.cos(a)) for x, y in q])
        d = 0
        for k in range(n):
            a, b = l[k], l[(k + 1) % n]
            if k % 6 == 0:
                p.island()
                d = 0
            e = d + math.hypot(b[0] - a[0], b[1] - a[1])
            p.face([(*a, z), (*b, z), (*b, z + t), (*a, z + t)], [(d + p.u, 0), (e + p.u, 0), (e + p.u, t), (d + p.u, t)])
            d = e
    # 바닥에서 배경으로 말아 올린 큰 종이
    p.density = 0.2
    prof = [(-16, 0), (-8, 0), (0, 0), (8, 0), (13, 0)] + [(13 + 5 * math.sin(a), 5 - 5 * math.cos(a)) for a in [math.pi / 2 * i / 12 for i in range(1, 13)]] + [(18, 11), (18, 17)]
    s = 0
    p.island()
    for (y0, z0), (y1, z1) in zip(prof, prof[1:]):
        d = math.hypot(y1 - y0, z1 - z0)
        p.face([(-24, y0, z0), (24, y0, z0), (24, y1, z1), (-24, y1, z1)], [(p.u, s), (p.u + 48, s), (p.u + 48, s + d), (p.u, s + d)])
        s += d
    p.thin = 1


def shutters(p, m, cx, y, w, h, open_=2.0):
    """창에서 오려 내 바깥으로 접은 덧문"""
    for s in (-1, 1):
        fm = m @ T3(cx + s * w / 2, 0, T) @ R(s * (math.pi - open_), 'Y')
        a, b = (0, w / 2) if s < 0 else (-w / 2, 0)
        # 경첩에서 바깥쪽으로 펼쳐짐
        a, b = (-w / 2, 0) if s < 0 else (0, w / 2)
        p.sheet(rect(a, y, b, y + h), [rect(a + w * 0.11, y + h * 0.12, b - w * 0.11, y + h * 0.44), rect(a + w * 0.11, y + h * 0.56, b - w * 0.11, y + h * 0.88)], m @ T3(cx + s * w / 2, 0, T) @ R(-s * (math.pi - open_) * 0.42, 'Y'), t=0.012)


def roof(p, w, d, h, r, over=0.13, rows=6, scallops=9):
    """기왓장처럼 물결로 오린 띠를 겹쳐 붙인 지붕"""
    slope = math.hypot(w / 2, r)
    a = math.atan2(r, w / 2)
    L = slope + over
    D = d + over * 1.7
    for s in (-1, 1):
        # 지붕면 좌표: x 용마루 방향, y 처마 → 용마루, z 바깥
        e = Vector((s * (w / 2 + over * math.cos(a)), 0, h - over * math.sin(a)))
        ux = Vector((0, s, 0))
        uy = Vector((-s * math.cos(a), 0, math.sin(a)))
        uz = ux.cross(uy)
        m = Matrix(((ux.x, uy.x, uz.x, e.x), (ux.y, uy.y, uz.y, e.y), (ux.z, uy.z, uz.z, e.z), (0, 0, 0, 1)))
        p.sheet(rect(-D / 2, 0, D / 2, L + 0.004), (), m @ T3(0, 0, 0.004))
        rh = L / rows
        for i in range(rows):
            n = scallops + (i % 2)
            cw = D / scallops
            off = -D / 2 - (cw / 2 if i % 2 else 0)
            low = []
            for k in range(n):
                c = off + cw * (k + 0.5)
                low += [(c + math.cos(b) * cw * 0.485, -0.02 + math.sin(b) * cw * 0.36) for b in [math.pi + math.pi * j / 7 for j in range(8)]]
            low = [(max(-D / 2, min(D / 2, x)), y) for x, y in low]
            clean = []
            for q in low:
                if not clean or math.hypot(q[0] - clean[-1][0], q[1] - clean[-1][1]) > 1e-4:
                    clean.append(q)
            top = rh * 1.05 if i < rows - 1 else rh
            tilt = math.atan2(0.022, rh)
            p.sheet(clean + [(D / 2, top), (-D / 2, top)], (), m @ T3(0, rh * i + (0.05 if i == 0 else 0), T + 0.03) @ R(-tilt, 'X'), t=0.012, back_density=0.35)
    # 용마루 띠
    p.shell([[(-0.09 * math.cos(a), -D / 2, h + r - 0.09 * math.sin(a) + 0.075), (0, -D / 2, h + r + 0.075), (0, D / 2, h + r + 0.075), (-0.09 * math.cos(a), D / 2, h + r - 0.09 * math.sin(a) + 0.075)],
             [(0, -D / 2, h + r + 0.075), (0.09 * math.cos(a), -D / 2, h + r - 0.09 * math.sin(a) + 0.075), (0.09 * math.cos(a), D / 2, h + r - 0.09 * math.sin(a) + 0.075), (0, D / 2, h + r + 0.075)]], t=0.014)


def walls(w, d):
    front = T3(0, -d / 2 + T, 0) @ R(math.pi / 2, 'X')
    back = R(math.pi) @ front
    right = R(math.pi / 2) @ T3(0, -w / 2 + T, 0) @ R(math.pi / 2, 'X')
    left = R(-math.pi / 2) @ T3(0, -w / 2 + T, 0) @ R(math.pi / 2, 'X')
    return front, back, right, left


def house(p, x, y, ang, w, d, h, r, kind, base, low):
    p.density = 1.0
    keep = p.m
    p.m = T3(x, y, base) @ R(ang)
    # 비탈을 메우는 받침
    if base - low > 0.02:
        p.thin = 0
        p.sheet(rect(-w / 2 - 0.09, -d / 2 - 0.09, w / 2 + 0.09, d / 2 + 0.09), (), T3(0, 0, low - base), t=base - low, back=False)
        p.thin = 1
    fr, bk, rt, lf = walls(w, d)
    gable = [(-w / 2, 0), (w / 2, 0), (w / 2, h), (0, h + r), (-w / 2, h)]
    ww = w * 0.2
    wh = h * 0.34
    dw, dh = w * 0.21, h * 0.56
    arch = kind % 2 == 1
    dx = [-w * 0.24, 0, w * 0.22][kind % 3]
    door = rect(dx - dw / 2, 0.02, dx + dw / 2, dh * 0.8)[:2] + [(dx + math.cos(a) * dw / 2, dh * 0.8 + math.sin(a) * dw / 2) for a in [math.pi * i / 10 for i in range(11)]]
    holes = [door]
    if kind % 3 == 1:
        spots = [(-w * 0.31, h * 0.3), (w * 0.31, h * 0.3)]
    elif kind % 3 == 0:
        spots = [(w * 0.2, h * 0.3)]
    else:
        spots = [(-w * 0.2, h * 0.3)]
    for cx, cy in spots:
        holes += window(cx, cy, ww, wh, arch)
    if r > 0.5:
        holes += window(0, h * 1.04, w * 0.17, h * 0.3, True) if kind % 4 != 2 else [circle(0, h + r * 0.34, w * 0.085, 20)]
    p.sheet(gable, holes, fr)
    for cx, cy in spots:
        shutters(p, fr, cx, cy, ww, wh)
    # 오려 낸 문은 살짝 열린 채로
    p.sheet([(0, 0.02), (dw, 0.02)] + [(dw / 2 + math.cos(a) * dw / 2, dh * 0.8 + math.sin(a) * dw / 2) for a in [math.pi * i / 10 for i in range(11)]], [circle(dw * 0.82, dh * 0.42, 0.012, 8)], fr @ T3(dx - dw / 2, 0, T) @ R(-1.9, 'Y'), t=0.014)
    p.sheet(gable, window(0, h * 0.34, ww, wh, arch), bk)
    side = []
    n = 2 if d > 0.95 else 1
    for i in range(n):
        side += window((i - (n - 1) / 2) * d * 0.44, h * 0.34, ww, wh, arch)
    for m in (rt, lf):
        p.sheet(rect(-d / 2, 0, d / 2, h), side, m)
    roof(p, w, d, h, r, rows=5 if r < 0.6 else 6, scallops=max(6, round(d / 0.13)))
    # 굴뚝
    cs = 0.1
    cx, cy, cz = w * 0.27, d * 0.2, h + r * 0.35
    for a in range(4):
        p.sheet(rect(-cs, 0, cs, r * 0.62 + 0.12), (), T3(cx, cy, cz) @ R(a * math.pi / 2) @ T3(0, -cs, 0) @ R(math.pi / 2, 'X'), t=0.014)
    p.sheet(rect(-cs * 1.35, -cs * 1.35, cs * 1.35, cs * 1.35), [rect(-cs * 0.6, -cs * 0.6, cs * 0.6, cs * 0.6)], T3(cx, cy, cz + r * 0.62 + 0.12))
    light = [(p.m @ Vector((0, 0, h * 0.62)), 1.0)]
    top = h + r
    box = ([x, y, base + top / 2], [max(w, d) * 0.62, max(w, d) * 0.62, top * 0.58])
    p.m = keep
    return light, box


def star_disc(p, r, points, m, inner=0.6, droop=0.2, lift=0.07):
    """산과 골을 번갈아 접은 별 모양 종이"""
    q = []
    n = points * 2
    ring = [(math.cos(math.tau * i / n) * (r if i % 2 == 0 else r * inner), math.sin(math.tau * i / n) * (r if i % 2 == 0 else r * inner), (-droop * r if i % 2 == 0 else (-droop * inner + lift) * r)) for i in range(n)]
    c0 = 0.05
    core = [(math.cos(math.tau * i / n) * c0, math.sin(math.tau * i / n) * c0, 0.0) for i in range(n)]
    for i in range(n):
        j = (i + 1) % n
        q.append([core[i], ring[i], ring[j], core[j]])
    p.shell(q, t=0.012, m=m)


def tube(p, r0, r1, z0, z1, m, n=9):
    c = lambda r, i, z: (math.cos(math.tau * i / n) * r, math.sin(math.tau * i / n) * r, z)
    p.shell([[c(r0, i, z0), c(r0, i + 1, z0), c(r1, i + 1, z1), c(r1, i, z1)] for i in range(n)], t=0.008, m=m)


def disc_tree(p, x, y, z, R0, H, n, points, start=0.16):
    p.m = T3(x, y, z)
    tube(p, 0.06 * R0 + 0.02, 0.02, 0, H, Matrix.Identity(4))
    tips = []
    for i in range(n):
        k = i / (n - 1)
        rr = R0 * ((1 - k) ** 0.92 * 0.9 + 0.1)
        zz = H * (start + (1 - start) * (k ** 0.94) * 0.97)
        a = i * math.pi / points + rnd.random() * 0.06
        star_disc(p, rr, points, T3(0, 0, zz) @ R(a))
        for j in range(points):
            b = a + math.tau * j / points
            if i > 8 and (i + j) % 2:
                continue
            tips.append((x + math.cos(b) * rr * 0.985, y + math.sin(b) * rr * 0.985, z + zz - 0.2 * rr + 0.025))
    p.m = Matrix.Identity(4)
    return tips


def cone_tree(p, x, y, z, R0, H, tiers, folds):
    """주름 접은 고깔을 겹친 나무"""
    p.m = T3(x, y, z) @ R(rnd.random() * 3)
    tube(p, R0 * 0.13, R0 * 0.11, 0, H * 0.3, Matrix.Identity(4), 7)
    for t in range(tiers):
        k = t / tiers
        z0 = H * (0.13 + k * 0.72)
        z1 = min(H, z0 + H * (0.95 / tiers + 0.16))
        r = R0 * (1 - k * 0.72)
        n = folds * 2
        ring = [(math.cos(math.tau * i / n) * r * (1 if i % 2 == 0 else 0.8), math.sin(math.tau * i / n) * r * (1 if i % 2 == 0 else 0.8), z0 + (0 if i % 2 == 0 else 0.03 * R0)) for i in range(n)]
        p.shell([[ring[i], ring[(i + 1) % n], (0, 0, z1)] for i in range(n)], t=0.012)
    p.m = Matrix.Identity(4)


def fir(H, w, teeth):
    """톱니 모양으로 오린 전나무의 반쪽"""
    pts = [(0, 0), (w * 0.1, 0), (w * 0.1, H * 0.12)]
    for i in range(teeth):
        k = i / teeth
        k2 = (i + 1) / teeth
        r = w * (1 - k) ** 0.9
        pts += [(r, H * (0.12 + 0.88 * k) - H * 0.012), (max(0.012, w * (1 - k2) ** 0.9 * 0.62), H * (0.12 + 0.88 * k2) - H * 0.02)]
    pts.append((0, H))
    return pts


def fin_tree(p, x, y, z, w, H, fins, teeth):
    """옆모습을 오려 엇갈려 끼운 나무"""
    a0 = rnd.random() * 3
    for i in range(fins):
        p.sheet(fir(H, w, teeth), (), T3(x, y, z) @ R(a0 + math.tau * i / fins) @ R(math.pi / 2, 'X') @ T3(0, 0, -0.007), t=0.014)


def church(p, x, y, ang, z):
    keep = p.m
    p.m = T3(x, y, z) @ R(ang)
    w, d, h, r = 1.55, 2.0, 1.15, 1.0
    p.thin = 0
    p.sheet(rect(-w / 2 - 0.35, -d / 2 - 1.0, w / 2 + 0.35, d / 2 + 0.2), (), T3(0, 0, -0.3), t=0.34, back=False)
    p.thin = 1
    fr, bk, rt, lf = walls(w, d)
    gable = [(-w / 2, 0), (w / 2, 0), (w / 2, h), (0, h + r), (-w / 2, h)]
    p.sheet(gable, window(-w * 0.36, h * 0.3, 0.2, 0.62, True) + window(w * 0.36, h * 0.3, 0.2, 0.62, True), fr)
    p.sheet(gable, (), bk)
    for m in (rt, lf):
        p.sheet(rect(-d / 2, 0, d / 2, h), sum([window((i - 1) * 0.58, h * 0.26, 0.26, 0.68, True) for i in range(3)], []), m)
    roof(p, w, d, h, r, rows=8, scallops=15)
    # 종탑
    keep2 = p.m
    tw, th = 0.86, 2.75
    p.m = p.m @ T3(0, -d / 2 - 0.28, 0)
    rose = [circle(0, 1.55, 0.05, 14)]
    for i in range(8):
        a = math.tau * i / 8
        rose.append([(math.cos(a + b) * q, 1.55 + math.sin(a + b) * q) for q, b in [(0.085, -0.28), (0.2, -0.3), (0.225, -0.15), (0.23, 0), (0.225, 0.15), (0.2, 0.3), (0.085, 0.28)]])
    dw, dh = 0.36, 0.78
    door = [(-dw / 2, 0.02), (dw / 2, 0.02)] + [(math.cos(a) * dw / 2, dh - dw / 2 + math.sin(a) * dw / 2) for a in [math.pi * i / 12 for i in range(13)]]
    bell = window(0, 2.02, 0.4, 0.56, True, 0.02)
    for i, m in enumerate(walls(tw, tw)):
        p.sheet(rect(-tw / 2, 0, tw / 2, th), ([door] + rose if i == 0 else []) + bell, m)
    for s in (-1, 1):
        half = [(0, 0.02), (dw / 2, 0.02)] + [(math.cos(a) * dw / 2, dh - dw / 2 + math.sin(a) * dw / 2) for a in [math.pi / 2 * i / 7 for i in range(8)]]
        half = [(dw / 2 - q[0], q[1]) for q in half] if s < 0 else [(q[0] - dw / 2, q[1]) for q in half]
        p.sheet(half, (), walls(tw, tw)[0] @ T3(s * dw / 2, 0, T) @ R(s * 2.0, 'Y'), t=0.014)
    for zz, e in ((1.92, 0.05), (th, 0.1)):
        p.sheet(rect(-tw / 2 - e, -tw / 2 - e, tw / 2 + e, tw / 2 + e), [rect(-tw / 2 + 0.05, -tw / 2 + 0.05, tw / 2 - 0.05, tw / 2 - 0.05)], T3(0, 0, zz), t=0.035)
    # 뾰족지붕
    sr, sh = 0.74, 1.75
    n = 16
    ring = [(math.cos(math.tau * i / n) * sr * (1 if i % 2 == 0 else 0.86), math.sin(math.tau * i / n) * sr * (1 if i % 2 == 0 else 0.86), th + 0.035) for i in range(n)]
    p.shell([[ring[i], ring[(i + 1) % n], (0, 0, th + sh)] for i in range(n)], t=0.014)
    c = 0.035
    p.sheet([(-c, 0), (c, 0), (c, 0.27), (0.13, 0.27), (0.13, 0.27 + 2 * c), (c, 0.27 + 2 * c), (c, 0.46), (-c, 0.46), (-c, 0.27 + 2 * c), (-0.13, 0.27 + 2 * c), (-0.13, 0.27), (-c, 0.27)], (), T3(0, 0.01, th + sh - 0.06) @ R(math.pi / 2, 'X'), t=0.02)
    lights = [(p.m @ Vector((0, 0.02, 1.0)), 0.8), (p.m @ Vector((0, 0, 2.3)), 0.5), (keep2 @ Vector((0, 0.2, 0.75)), 1.5)]
    p.m = keep
    return lights, ([x, y - 0.4, z + 2.2], [1.1, 1.5, 2.4])


def ridge(width, base, peaks, seed, jag):
    r = random.Random(seed)
    pts = [(-width / 2, 0), (width / 2, 0)]
    n = 60
    for i in range(n, -1, -1):
        x = (i / n - 0.5) * width
        h = base
        for cx, hh, ww in peaks:
            h = max(h, base + hh * (1 - abs(x - cx) / ww))
        pts.append((x, h + r.random() * jag))
    return pts


def person(p, x, y, z, s):
    """고깔 외투와 동그란 머리"""
    m = T3(x, y, z)
    n = 14
    p.shell([[(math.cos(math.tau * i / n) * 0.1 * s, math.sin(math.tau * i / n) * 0.1 * s, 0), (math.cos(math.tau * (i + 1) / n) * 0.1 * s, math.sin(math.tau * (i + 1) / n) * 0.1 * s, 0), (0, 0, 0.36 * s)] for i in range(n)], t=0.006, m=m)
    for a in range(3):
        p.sheet(circle(0, 0, 0.068 * s, 18), (), m @ T3(0, 0, 0.375 * s) @ R(a * math.pi / 3) @ R(math.pi / 2, 'X') @ T3(0, 0, -0.005), t=0.01)
    n = 10
    p.shell([[(math.cos(math.tau * i / n) * 0.066 * s, math.sin(math.tau * i / n) * 0.066 * s, 0.4 * s), (math.cos(math.tau * (i + 1) / n) * 0.066 * s, math.sin(math.tau * (i + 1) / n) * 0.066 * s, 0.4 * s), (0, 0, 0.56 * s)] for i in range(n)], t=0.006, m=m)


HOUSES = [
    # x, y, 각도, 폭, 깊이, 벽, 지붕, 종류
    (-4.55, -0.35, 0.42, 1.25, 1.2, 0.95, 0.78, 0),
    (-2.75, 1.55, 0.22, 1.1, 1.05, 1.12, 0.92, 1),
    (3.5, -1.15, -0.42, 1.35, 1.2, 0.9, 0.85, 4),
    (5.75, 0.3, -0.55, 1.15, 1.1, 1.1, 0.8, 2),
    (4.0, 1.75, -0.25, 1.0, 1.05, 1.2, 0.95, 3),
    (-6.35, 1.7, 0.6, 1.15, 1.1, 1.05, 0.85, 5),
    (1.05, -0.45, -0.1, 1.05, 1.0, 0.88, 0.75, 1),
]


def build():
    p = Paper()
    terrain(p)
    lights = {}
    boxes = {}
    for i, (x, y, a, w, d, h, r, k) in enumerate(HOUSES):
        c = [ground(x + math.cos(a) * sx * w * 0.55 - math.sin(a) * sy * d * 0.55, y + math.sin(a) * sx * w * 0.55 + math.cos(a) * sy * d * 0.55) for sx in (-1, 0, 1) for sy in (-1, 0, 1)]
        p.id = i + 1
        lights[f'house{i + 1}'], boxes[f'house{i + 1}'] = house(p, x, y, a, w, d, h, r, k, max(c), min(c))
    p.id = 8
    lights['church'], boxes['church'] = church(p, 1.25, 3.25, -0.2, ground(1.25, 3.25))
    # 광장의 큰 나무
    p.id = 9
    tx, ty = -1.35, -1.75
    tz = ground(tx, ty)
    H = 3.7
    tips = disc_tree(p, tx, ty, tz, 1.28, H, 17, 12)
    lights['tree'] = [(Vector((tx + math.cos(i * 2.4) * 0.12, ty + math.sin(i * 2.4) * 0.12, tz + H * (0.2 + 0.72 * i / 7))), 1.0 - i * 0.1) for i in range(8)]
    boxes['tree'] = ([tx, ty, tz + H / 2], [1.2, 1.2, H * 0.55])
    p.id = 10  # 꼭대기 별
    q = []
    n = 10
    sm = T3(tx, ty, tz + H + 0.2) @ R(math.pi / 2, 'X') @ R(math.pi / 2)
    ring = [(math.cos(math.tau * i / n) * (0.3 if i % 2 == 0 else 0.125), math.sin(math.tau * i / n) * (0.3 if i % 2 == 0 else 0.125), 0) for i in range(n)]
    for i in range(n):
        q.append([ring[i], ring[(i + 1) % n], (0, 0, 0.08)])
        q.append([ring[(i + 1) % n], ring[i], (0, 0, -0.08)])
    p.shell(q, t=0.006, m=sm)
    # 숲
    p.id = 0
    p.density = 0.8
    taken = [(h[0], h[1], 1.05) for h in HOUSES] + [(1.25, 3.0, 1.9), (tx, ty, 1.75), (0.1, -3.6, 1.0), (2.2, -2.9, 0.9)]
    spots = [(-5.9, -1.3), (-3.35, -0.2), (-3.0, -2.6), (2.35, 0.35), (4.9, -1.35), (6.9, -0.6), (-4.2, 2.6), (-7.3, 0.4), (3.2, 3.6), (-0.9, 1.35), (7.4, 1.6), (-0.6, 3.6), (5.6, 2.9), (2.3, -1.75), (-5.4, 0.75), (4.75, 0.75), (-1.6, 2.9), (-4.4, -2.0), (6.2, -1.9), (-7.9, 2.4), (2.75, 1.7), (-3.6, 3.7), (8.4, 0.4), (-6.7, -0.75), (0.25, 0.75), (4.9, 4.0), (-2.0, 0.2), (3.0, -2.6)]
    for i, (x, y) in enumerate(spots):
        if any(math.hypot(x - a, y - b) < c * 0.86 for a, b, c in taken):
            continue
        s = rnd.uniform(0.78, 1.18)
        z = ground(x, y)
        if i % 3 == 0:
            disc_tree(p, x, y, z, 0.5 * s, 1.55 * s, 9, 9)
        elif i % 3 == 1:
            cone_tree(p, x, y, z, 0.42 * s, 1.5 * s, 3, 11)
        else:
            fin_tree(p, x, y, z, 0.42 * s, 1.75 * s, 8, 7)
    # 나무를 바라보는 두 사람
    p.density = 1.4
    for x, y, s in ((-0.5, -3.55, 1.5), (-0.17, -3.5, 0.98)):
        person(p, x, y, ground(x, y), s)
    # 울타리
    p.density = 0.9
    for x, y, a, n in ((-5.0, -1.75, 0.18, 13), (3.6, -2.35, -0.2, 15), (6.4, -1.0, -0.55, 9)):
        L = n * 0.115
        z = min(ground(x + math.cos(a) * k * L, y + math.sin(a) * k * L) for k in (0, 0.25, 0.5, 0.75, 1))
        pts = [(0, 0), (L, 0)]
        for i in range(n - 1, -1, -1):
            q0 = i * 0.115
            pts += [(q0 + 0.09, 0.09), (q0 + 0.09, 0.3), (q0 + 0.0575, 0.35), (q0 + 0.025, 0.3), (q0 + 0.025, 0.09)]
        p.sheet(pts, (), T3(x, y, z) @ R(a) @ R(math.pi / 2, 'X'), t=0.014)
    # 멀리 겹겹이 세운 산과 숲
    p.density = 0.36
    trees = [(-12, 0), (12, 0)]
    r = random.Random(5)
    x = 12
    while x > -12:
        w = r.uniform(0.32, 0.52)
        hh = r.uniform(1.0, 2.0) * (0.75 + 0.35 * abs(x) / 12)
        f = fir(hh, w, 5)[2:-1]
        trees += [(x - w + a, b + 0.18) for a, b in f] + [(x - w, hh + 0.18)] + [(x - w - a, b + 0.18) for a, b in f[::-1]]
        x -= w * 1.5
    ok = [trees[0], trees[1]]
    for q in trees[2:]:  # 겹친 나무의 윤곽이 되돌아가지 않게 함
        if q[0] < ok[-1][0] - 0.004:
            ok.append(q)
    p.sheet(ok, (), T3(0, 7.7, 0) @ R(math.pi / 2, 'X'), t=0.03)
    p.density = 0.3
    stand = R(math.pi / 2, 'X')
    p.sheet(ridge(34, 1.4, [(-7.5, 2.2, 5), (5.5, 1.6, 6), (12, 2.6, 5)], 1, 0.12), (), T3(0, 9.0, 0) @ stand, t=0.04)
    p.sheet(ridge(38, 1.6, [(-3.5, 3.1, 5.5), (9, 3.4, 6), (-13, 3, 6)], 2, 0.13), (), T3(0, 10.4, 0) @ stand, t=0.04)
    p.sheet(ridge(42, 2.2, [(3.5, 4.1, 7), (-9.5, 4.3, 7), (15, 3.6, 6)], 3, 0.14), (), T3(0, 11.8, 0) @ stand, t=0.04)
    # 실에 매단 구름과 달
    def cloud(cx, cz, y, s):
        pts = [(-1.5, 0), (1.5, 0)] + circle(1.2, 0.32, 0.36, 8, -0.9, 1.7) + circle(0.55, 0.62, 0.5, 10, 0.25, 2.2) + circle(-0.35, 0.5, 0.52, 10, 0.75, 2.6) + circle(-1.15, 0.3, 0.34, 8, 1.1, 4.0)
        p.sheet([(a * s, b * s) for a, b in pts], (), T3(cx, y, cz) @ stand, t=0.03)
        for o in (-0.6, 0.6):
            p.sheet(rect(o * s - 0.006, 0.6 * s, o * s + 0.006, 9), (), T3(cx, y + 0.02, cz) @ stand, t=0.006)
    cloud(-9.0, 6.3, 11.45, 0.9)
    cloud(7.4, 6.6, 11.5, 1.1)
    p.id = 11
    p.density = 0.7
    p.sheet(circle(0, 0, 1.12, 72), (), T3(-5.3, 11.4, 6.35) @ stand, t=0.05)
    p.id = 0
    p.sheet(rect(-0.007, 1.1, 0.007, 8), (), T3(-5.3, 11.42, 6.35) @ stand, t=0.006)
    return p, lights, boxes, tips

# 종이 한 장을 오리고 접는 도구. 모든 면은 앞·뒤·자른 단면을 따로 가져 빛을 따로 구울 수 있음
import math
from mathutils import Matrix, Vector
from mathutils.geometry import tessellate_polygon

T = 0.022  # 종이 두께


class Paper:
    def __init__(self):
        self.v, self.f, self.uv, self.mat, self.pid, self.dens, self.isl = [], [], [], [], [], [], []
        self.id = 0
        self.density = 1.0
        self.thin = 1  # 1 빛이 비치는 얇은 종이 · 0 두꺼운 종이
        self.m = Matrix.Identity(4)
        self.u = 0.0  # 조각마다 종이 결의 자리를 옮김

    def face(self, pts, uvs, density=None):
        n = len(self.v)
        self.v += [self.m @ Vector(p) for p in pts]
        self.f.append(tuple(range(n, n + len(pts))))
        self.uv.append(uvs)
        self.mat.append(self.thin)
        self.pid.append(self.id)
        self.dens.append(density or self.density)
        self.isl.append(round(self.u / 37.0))

    def island(self):
        self.u += 37.0

    def sheet(self, outline, holes=(), m=None, t=T, back=True, warp=None, back_density=None):
        """윤곽선과 구멍을 오린 종이. 앞면은 +z"""
        keep = self.m
        if m is not None:
            self.m = keep @ m
        w = warp or (lambda x, y: 0.0)
        loops = [list(outline)] + [list(h) for h in holes]
        def area(l):
            return sum(l[i - 1][0] * l[i][1] - l[i][0] * l[i - 1][1] for i in range(len(l)))
        loops = [l if (area(l) > 0) == (i == 0) else l[::-1] for i, l in enumerate(loops)]
        flat = [p for l in loops for p in l]
        tris = tessellate_polygon([[Vector((x, y, 0)) for x, y in l] for l in loops])
        for side in ((1, -1) if back else (1,)):
            self.island()
            for tri in tris:
                q = [flat[i] for i in tri]
                a = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1])
                if abs(a) < 1e-9:
                    continue
                if (a > 0) != (side > 0):
                    q = q[::-1]
                z = t if side > 0 else 0
                self.face([(x, y, z + w(x, y)) for x, y in q], [(x * side + self.u, y) for x, y in q], None if side > 0 else back_density)
        for l in loops:
            self.island()
            s = 0
            for i in range(len(l)):
                a, b = l[i], l[(i + 1) % len(l)]
                d = math.hypot(b[0] - a[0], b[1] - a[1])
                if d < 1e-6:
                    continue
                if s > 1.6:
                    s = 0
                    self.island()
                za, zb = w(*a), w(*b)
                self.face([(*a, za), (*b, zb), (*b, zb + t), (*a, za + t)], [(s + self.u, 0), (s + d + self.u, 0), (s + d + self.u, t), (s + self.u, t)])
                s += d
        self.m = keep

    def shell(self, quads, t=T, m=None):
        """접은 면들. quads: 3D 점 목록들(서로 이어진 면). 면마다 펼쳐 놓고 안쪽 면도 만듦"""
        keep = self.m
        if m is not None:
            self.m = keep @ m
        for q in quads:
            q = [Vector(p) for p in q]
            n = (q[1] - q[0]).cross(q[2] - q[0])
            if n.length < 1e-9:
                continue
            n.normalize()
            x = (q[1] - q[0]).normalized()
            y = n.cross(x)
            for side in (1, -1):
                self.island()
                pts = q if side > 0 else q[::-1]
                self.face([p + n * (t * 0.5 * side) for p in pts], [((p - q[0]).dot(x) * side + self.u, (p - q[0]).dot(y)) for p in pts])
        self.m = keep


def T3(x=0, y=0, z=0):
    return Matrix.Translation((x, y, z))


def R(a, axis='Z'):
    return Matrix.Rotation(a, 4, axis)


def rect(x0, y0, x1, y1):
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


def circle(cx, cy, r, n=28, a0=0.0, a1=math.tau):
    full = abs(a1 - a0 - math.tau) < 1e-6
    k = n if full else n + 1
    return [(cx + math.cos(a0 + (a1 - a0) * i / n) * r, cy + math.sin(a0 + (a1 - a0) * i / n) * r) for i in range(k)]


def window(cx, y, w, h, arch=False, bar=0.022):
    """창살이 있는 창: 네 칸의 구멍"""
    b = bar / 2
    x0, x1 = cx - w / 2, cx + w / 2
    spring = y + h - (w / 2 if arch else 0)
    mid = y + (spring - y) * (0.5 if not arch else 0.52)
    out = [rect(x0, y, cx - b, mid - b), rect(cx + b, y, x1, mid - b)]
    if arch:
        r = w / 2
        up = lambda s: [(cx + s * b, mid + b), (cx + s * r, mid + b)] + [(cx + s * max(b, math.cos(a) * r), spring + math.sin(a) * r) for a in [math.pi / 2 * i / 9 for i in range(10)]]
        out += [up(-1), up(1)]
    else:
        out += [rect(x0, mid + b, cx - b, y + h), rect(cx + b, mid + b, x1, y + h)]
    return out

// One amber point-cloud reconstruction per project. Each has two states, A and B,
// that show what the work does. Points begin as snow, gather into A, then move to B.
import * as THREE from 'three';
import bunny from 'bunny';
import teapot from 'teapot';
import { COMMON_VS } from './street.js';

let s = 99;
const R = () => {
  s = (s * 16807) % 2147483647;
  return s / 2147483647;
};
const G = () => Math.sqrt(-2 * Math.log(R() + 1e-9)) * Math.cos(6.2832 * R());
const AMBER = [1, 0.47, 0.09],
  PALE = [1, 0.78, 0.5],
  DIM = [0.55, 0.24, 0.05],
  ICE = [0.5, 0.74, 0.9],
  BLUE = [0.16, 0.45, 1];
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

function fit(mesh, height, rot = 0) {
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  mesh.positions.forEach(p =>
    p.forEach((v, i) => {
      lo[i] = Math.min(lo[i], v);
      hi[i] = Math.max(hi[i], v);
    }),
  );
  const k = height / (hi[1] - lo[1]),
    c = Math.cos(rot),
    n = Math.sin(rot);
  return {
    cells: mesh.cells,
    positions: mesh.positions.map(p => {
      const x = (p[0] - (lo[0] + hi[0]) / 2) * k,
        y = (p[1] - lo[1]) * k,
        z = (p[2] - (lo[2] + hi[2]) / 2) * k;
      return [x * c + z * n, y, -x * n + z * c];
    }),
  };
}
function surface(mesh, n) {
  const { positions: P, cells: C } = mesh,
    cum = [];
  let t = 0;
  const cr = f => {
    const [a, b, c] = f.map(i => P[i]),
      u = b.map((v, i) => v - a[i]),
      w = c.map((v, i) => v - a[i]);
    return [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
  };
  const N = C.map(cr);
  N.forEach(v => cum.push((t += Math.hypot(...v))));
  return Array.from({ length: n }, () => {
    const r = R() * t;
    let l = 0,
      h = cum.length - 1;
    while (l < h) {
      const m = (l + h) >> 1;
      cum[m] < r ? (l = m + 1) : (h = m);
    }
    let u = R(),
      v = R();
    if (u + v > 1) {
      u = 1 - u;
      v = 1 - v;
    }
    const [a, b, c] = C[l].map(i => P[i]),
      L = Math.hypot(...N[l]) || 1;
    return { p: a.map((x, i) => x + (b[i] - x) * u + (c[i] - x) * v), n: N[l].map(x => x / L) };
  });
}
const boxPts = (n, c, d, rot) =>
  surface(triBox(c, d, rot), n).map(q => Object.assign(q.p, { n: q.n }));
function triBox(c, d, rot) {
  const g = new THREE.BoxGeometry(...d);
  if (rot) g.applyMatrix4(rot);
  g.translate(...c);
  return fromGeo(g);
}
function fromGeo(g) {
  const p = g.attributes.position,
    ix = g.index.array,
    P = [],
    C = [];
  for (let i = 0; i < p.count; i++) P.push([p.getX(i), p.getY(i), p.getZ(i)]);
  for (let i = 0; i < ix.length; i += 3) C.push([ix[i], ix[i + 1], ix[i + 2]]);
  return { positions: P, cells: C };
}

/* Curvy: planar cross-sections become a surface */
function curvy(n) {
  const m = fit(bunny, 3.3, 0.35),
    planes = 13,
    S = Array.from({ length: planes }, () => []),
    out = [];
  for (let k = 0; k < planes; k++) {
    const y = (3.3 * (k + 0.5)) / planes;
    for (const f of m.cells) {
      const v = f.map(i => m.positions[i]),
        hit = [];
      for (const [a, b] of [
        [0, 1],
        [1, 2],
        [2, 0],
      ]) {
        const p = v[a],
          q = v[b];
        if ((p[1] - y) * (q[1] - y) < 0) {
          const t = (y - p[1]) / (q[1] - p[1]);
          hit.push([p[0] + (q[0] - p[0]) * t, y, p[2] + (q[2] - p[2]) * t]);
        }
      }
      if (hit.length === 2) S[k].push(hit);
    }
  }
  for (const q of surface(m, n)) {
    const k = Math.min(planes - 1, Math.floor((q.p[1] / 3.3) * planes));
    let best = null,
      bd = 1e9;
    for (let j = 0; j < 14 && S[k].length; j++) {
      const [a, b] = S[k][Math.floor(R() * S[k].length)],
        t = R(),
        c = a.map((v, i) => v + (b[i] - v) * t),
        d = (c[0] - q.p[0]) ** 2 + (c[2] - q.p[2]) ** 2;
      if (d < bd) {
        bd = d;
        best = c;
      }
    }
    out.push({ a: best || q.p, b: q.p, ca: PALE, cb: [1, 0.6, 0.24], n: q.n, s: 0.03 });
  }
  return { pts: out, y: 1.75, spin: 0.12, turn: -2.6 };
}
/* MVGaussian: a loose cloud pulled onto a surface by a ring of cameras */
function mvg(n) {
  const m = fit(teapot, 2.1),
    L = [];
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * 6.2832,
      r = 3.35,
      c = [Math.cos(a) * r, 1.5 + (k % 2) * 0.9, Math.sin(a) * r];
    const f = [-Math.cos(a), -0.18 - (k % 2) * 0.2, -Math.sin(a)],
      u = [-Math.sin(a), 0, Math.cos(a)];
    const q = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([i, j]) => [
      c[0] + f[0] * 0.55 + u[0] * i * 0.34,
      c[1] + f[1] * 0.55 + j * 0.24,
      c[2] + f[2] * 0.55 + u[2] * i * 0.34,
    ]);
    q.forEach((p, i) => L.push(c, p, p, q[(i + 1) % 4]));
  }
  // painted porcelain: cream body, cobalt petals, coral lid and band, gold handle and spout
  const CREAM = [1, 0.93, 0.8],
    COBALT = [0.1, 0.3, 0.95],
    CORAL = [1, 0.3, 0.24],
    GOLD = [1, 0.68, 0.16],
    TEAL = [0.08, 0.72, 0.66],
    ALL = [CREAM, COBALT, CORAL, GOLD, TEAL];
  const paint = ([x, y, z]) => {
    const r = Math.hypot(x + 0.14, z),
      t = Math.atan2(z, x + 0.14); // the body sits slightly off centre
    if (r > 1.45 || (r > 1.3 && Math.abs(z) < 0.3)) return GOLD;
    if (y > 1.78) return GOLD;
    if (y > 1.5) return CORAL;
    if (y > 1.36) return TEAL;
    if (y < 0.16) return COBALT;
    if (y < 0.3) return CORAL;
    const u = (((((t / 6.2832) * 8) % 1) + 1) % 1) - 0.5,
      v = (y - 0.82) / 0.42,
      petal = Math.abs(u) * 2.5 + Math.abs(v);
    return petal < 0.4 ? CORAL : petal < 1 ? COBALT : CREAM;
  };
  return {
    pts: surface(m, n).map(q => {
      const c = paint(q.p);
      return {
        a: [G() * 0.95, 1.6 + G() * 0.7, G() * 0.95],
        b: q.p.map((v, i) => v + (i === 1 ? 0.5 : 0) + G() * 0.006),
        ca: mix([0, 0, 0], ALL[Math.floor(R() * 5)], 0.8),
        cb: c,
        n: q.n,
        s: 0.034 + R() * 0.026,
      };
    }),
    solid: true,
    lines: L,
    y: 1.75,
    spin: 0.16,
    turn: -1.5,
  };
}
/* DesignSense: two layouts, one preferred */
function design(n) {
  const W = 2.05,
    H = 2.9,
    pts = [],
    L = [];
  const good = [
    [0.1, 0.52, 0.8, 0.38, 1],
    [0.1, 0.4, 0.62, 0.07, 2],
    [0.1, 0.3, 0.8, 0.025, 0],
    [0.1, 0.25, 0.8, 0.025, 0],
    [0.1, 0.2, 0.55, 0.025, 0],
    [0.1, 0.07, 0.3, 0.075, 2],
  ];
  const bad = [
    [0.3, 0.38, 0.68, 0.34, 1],
    [0.05, 0.66, 0.82, 0.07, 2],
    [0.22, 0.52, 0.76, 0.025, 0],
    [0.02, 0.45, 0.7, 0.025, 0],
    [0.4, 0.86, 0.5, 0.025, 0],
    [0.64, 0.3, 0.3, 0.075, 2],
  ];
  const place = (lay, cx, tint) => {
    const area = lay.reduce((t, r) => t + r[2] * r[3], 0);
    lay.forEach((r, j) => {
      const c = Math.ceil(((n / 2) * r[2] * r[3]) / area),
        col = mix([DIM, AMBER, PALE][r[4]], [0.3, 0.36, 0.4], tint),
        o = bad[j];
      for (let i = 0; i < c; i++) {
        const u = R(),
          v = R(),
          at = q => [
            cx + (q[0] + u * q[2] - 0.5) * W,
            0.55 + (q[1] + v * q[3]) * H,
            (j % 3) * 0.09 * (tint ? -1 : 1),
          ];
        pts.push({
          a: at(o),
          b: at(r),
          ca: mix([DIM, AMBER, PALE][r[4]], [0.3, 0.36, 0.4], 0.35),
          cb: col,
          s: 0.03,
        });
      }
    });
  };
  place(good, 1.3, 0);
  place(bad, -1.3, 0.75);
  for (const cx of [-1.3, 1.3]) {
    const q = [
      [-0.5, 0],
      [0.5, 0],
      [0.5, 1],
      [-0.5, 1],
    ].map(([a, b]) => [cx + a * (W + 0.16), 0.47 + b * (H + 0.16), 0]);
    q.forEach((p, i) => L.push(p, q[(i + 1) % 4]));
  }
  const t = [
    [0.92, 3.86, 0],
    [1.2, 3.62, 0],
    [1.72, 4.16, 0],
  ];
  for (const d of [0, 0.03, 0.06])
    L.push(
      t[0].map((v, i) => v + (i === 1 ? d : 0)),
      t[1].map((v, i) => v + (i === 1 ? d : 0)),
      t[1].map((v, i) => v + (i === 1 ? d : 0)),
      t[2].map((v, i) => v + (i === 1 ? d : 0)),
    );
  return { pts, lines: L, y: 2.1, spin: 0, sway: 0.16 };
}
/* HIRE: coarse features enriched until fine print is readable */
function hire(n) {
  const c = document.createElement('canvas');
  c.width = 300;
  c.height = 340;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.fillStyle = '#fff';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  [
    ['E', 92, 50],
    ['F P', 62, 126],
    ['T O Z', 44, 184],
    ['L P E D', 32, 230],
    ['P E C F D', 23, 268],
    ['E D F C Z P', 16, 298],
    ['F E L O P Z D', 11, 322],
  ].forEach(([t, z, y]) => {
    x.font = `800 ${z}px Arial, sans-serif`;
    x.fillText(t, 150, y);
  });
  const d = x.getImageData(0, 0, 300, 340).data,
    on = [];
  for (let i = 0; i < 300 * 340; i++) if (d[i * 4 + 3] > 120) on.push(i);
  const pts = [],
    k = 3.5 / 340,
    cell = 34;
  for (let i = 0; i < n; i++) {
    const ink = i < n * 0.9,
      id = ink ? on[Math.floor(R() * on.length)] : Math.floor(R() * 102000),
      px = (id % 300) + R(),
      py = Math.floor(id / 300) + R();
    const gx = (Math.floor(px / cell) + 0.12 + R() * 0.76) * cell,
      gy = (Math.floor(py / cell) + 0.12 + R() * 0.76) * cell;
    pts.push({
      a: [(gx - 150) * k, 4 - gy * k, -0.5],
      b: [(px - 150) * k, 4 - py * k, ink ? 0.25 : -0.5],
      ca: AMBER,
      cb: ink ? PALE : DIM,
      s: ink ? 0.017 : 0.014,
    });
  }
  const L = [],
    f = (z, w) => {
      const q = [
        [-150, 0],
        [150, 0],
        [150, 340],
        [-150, 340],
      ].map(p => [p[0] * k * w, 4 - p[1] * k, z]);
      q.forEach((p, i) => L.push(p, q[(i + 1) % 4]));
    };
  f(-0.5, 1);
  f(0.25, 1);
  return { pts, lines: L, y: 2.25, spin: 0, sway: 0.3 };
}
/* Medical colorization: grey slices take on colour */
function medical(n) {
  // a head cut down the middle: x is the ear-to-ear axis, z points out of the face
  const pts = [],
    sl = 34,
    K = 1.75;
  while (pts.length < n) {
    const cut = R() < 0.5,
      k = Math.floor(R() * sl),
      y = cut ? R() * 2.35 - 1.35 : -1.35 + (2.35 * (k + 0.5)) / sl;
    const x = cut ? -R() * 0.03 : -R(),
      z = R() * 2.4 - 1.2;
    const nose =
      0.24 * Math.exp(-(((y + 0.24) / 0.13) ** 2)) +
      0.07 * Math.exp(-(((y + 0.52) / 0.07) ** 2)) +
      0.1 * Math.exp(-(((y + 0.8) / 0.12) ** 2));
    const neck = y < -0.75,
      front =
        neck && y < -0.95
          ? 0.3
          : 0.86 - Math.max(0, -y - 0.3) * 0.12 + nose * Math.exp(-((x / 0.16) ** 2)),
      back = -0.98 + Math.max(0, -y - 0.35) * 0.62;
    const top = y > -0.1 ? Math.sqrt(Math.max(0, 1 - ((y + 0.1) / 1.1) ** 2)) : 1,
      mid = (front + back) / 2,
      half = ((front - back) / 2) * top,
      wide = (y < -0.35 ? 0.76 - (-0.35 - y) * 0.42 : 0.76) * top;
    const d = Math.sqrt((x / wide) ** 2 + ((z - mid) / half) ** 2);
    if (!(d < 1)) continue;
    const by = (y - 0.32) / 0.56,
      bd = Math.sqrt((x / 0.6) ** 2 + by * by + ((z + 0.08) / 0.76) ** 2),
      rim = Math.min((1 - d) * Math.min(half, wide), (1 - y) * 0.9);
    const fold =
      Math.sin(z * 19 + Math.sin(y * 13) * 2.1) * Math.sin(y * 21 + Math.sin(z * 12 + x * 9) * 2.2);
    const cb = Math.hypot((z + 0.48) / 0.26, (y + 0.3) / 0.17, x / 0.4),
      stem = Math.abs(z + 0.12 + y * 0.12) < 0.09 && y < -0.1 && x > -0.12;
    let g, c;
    if (rim < 0.045) {
      g = 0.55;
      c = [0.98, 0.62, 0.42];
    } else if (bd < 1) {
      const m = fold > -0.12;
      g = m ? 0.72 : 0.2;
      c = m ? [1, 0.5, 0.46] : [0.5, 0.05, 0.12];
      if (bd < 0.42) {
        g = 0.95;
        c = [1, 0.85, 0.68];
      }
    } else if (cb < 1) {
      const m = Math.sin(Math.atan2(y + 0.3, z + 0.48) * 14) > 0;
      g = m ? 0.75 : 0.3;
      c = m ? [0.95, 0.42, 0.36] : [0.55, 0.1, 0.14];
    } else if (stem) {
      g = 0.9;
      c = [1, 0.84, 0.62];
    } else if (bd < 1.13 && y > -0.25) {
      g = 1;
      c = [1, 0.95, 0.82];
    } else {
      if (R() < 0.62) continue;
      g = 0.28;
      c = [0.72, 0.2, 0.15];
    }
    const p = [x * K, 2.75 + y * K, z * K];
    pts.push({
      a: p,
      b: p,
      ca: [g * 0.7, g * 0.83, g * 0.92],
      cb: c,
      s: cut ? 0.026 : 0.022,
      sweep: (1 - y) / 2.35,
    });
  }
  return { pts, y: 2.3, spin: 0, sway: 0.4, turn: -1.35 };
}
/* Drone: descends onto a visual target */
function drone(n) {
  const pts = [],
    M = (a, b) =>
      new THREE.Matrix4().makeRotationY(a).multiply(new THREE.Matrix4().makeTranslation(b, 0, 0));
  const add = (P, col, sz = 0.022, drop = 1.9) =>
      P.forEach(p =>
        pts.push({ a: [p[0], p[1] + drop, p[2]], b: p, n: p.n, ca: col, cb: col, s: sz }),
      ),
    Y = 1.35;
  add(boxPts(n * 0.17, [0, Y, 0], [0.8, 0.26, 1.05]), PALE);
  add(boxPts(n * 0.06, [0, Y + 0.2, 0], [0.5, 0.14, 0.7]), AMBER);
  add(boxPts(n * 0.04, [0, Y - 0.2, 0.5], [0.22, 0.2, 0.2]), ICE);
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + (k * Math.PI) / 2,
      x = Math.cos(a) * 1.5,
      z = -Math.sin(a) * 1.5;
    add(boxPts(n * 0.05, [0, Y, 0], [1.4, 0.09, 0.14], M(a, 0.8)), AMBER);
    add(
      surface(
        fromGeo(new THREE.CylinderGeometry(0.16, 0.19, 0.3, 16).translate(x, Y + 0.1, z)),
        n * 0.03,
      ).map(q => Object.assign(q.p, { n: q.n })),
      PALE,
    );
    add(boxPts(n * 0.012, [x, Y - 0.35, z], [0.05, 0.6, 0.05]), DIM);
    for (let i = 0; i < n * 0.045; i++) {
      const t = R() * 6.2832,
        r = 0.8 * Math.sqrt(R());
      const rim = R() < 0.4 ? 0.8 : r;
      add(
        [[x + Math.cos(t) * rim, Y + 0.3, z + Math.sin(t) * rim]],
        rim === 0.8 ? AMBER : DIM,
        0.016,
      );
    }
  }
  for (let i = 0; i < n * 0.16; i++) {
    const e = R() < 0.35,
      u = (R() - 0.5) * 2.2,
      v = (R() - 0.5) * 2.2,
      p = e
        ? R() < 0.5
          ? [Math.sign(u) * 1.1, 0.24, v]
          : [u, 0.24, Math.sign(v) * 1.1]
        : [u, 0.24, v];
    add([p], BLUE, 0.024, 0);
  }
  return { pts, y: 1.9, spin: 0.1, hover: true };
}
/* Robot arm: wire skeleton gains a rendered skin */
function arm(n) {
  const pts = [],
    L = [],
    J = [
      [0, 0.2, 0],
      [0, 1.15, 0],
      [-0.75, 2.65, 0],
      [0.95, 3.25, 0],
      [1.6, 2.5, 0],
    ],
    W = [0.36, 0.27, 0.22, 0.15];
  const seg = (a, b, w, c) => {
    const v = new THREE.Vector3(...b).sub(new THREE.Vector3(...a)),
      l = v.length(),
      g = new THREE.CylinderGeometry(w * 0.82, w, l, 18, 1);
    g.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize()),
    );
    g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    push(g, c);
  };
  const push = (g, c, col = AMBER) => {
    const m = fromGeo(g),
      E = [];
    m.cells.forEach(f =>
      [
        [0, 1],
        [1, 2],
        [2, 0],
      ].forEach(([i, j]) => {
        if (R() < 0.3) E.push([m.positions[f[i]], m.positions[f[j]]]);
      }),
    );
    surface(m, Math.round(n * c)).forEach(q => {
      let best = q.p,
        bd = 9;
      for (let k = 0; k < 9; k++) {
        const [a, b] = E[Math.floor(R() * E.length)] || [q.p, q.p],
          t = R(),
          p = a.map((v, i) => v + (b[i] - v) * t),
          d = Math.hypot(p[0] - q.p[0], p[1] - q.p[1], p[2] - q.p[2]);
        if (d < bd) {
          bd = d;
          best = p;
        }
      }
      pts.push({
        a: best,
        b: q.p,
        ca: DIM,
        cb: col === AMBER ? [1, 0.6, 0.24] : col,
        n: q.n,
        s: 0.03,
        sweep: 1 - q.p[1] / 3.6,
      });
    });
  };
  push(new THREE.CylinderGeometry(0.75, 0.9, 0.22, 24, 1).translate(0, 0.2, 0), 0.13);
  for (let i = 0; i < 4; i++) seg(J[i], J[i + 1], W[i], [0.15, 0.2, 0.17, 0.07][i]);
  for (let i = 1; i < 4; i++)
    push(
      new THREE.CylinderGeometry(W[i] * 1.35, W[i] * 1.35, W[i] * 3, 20, 1)
        .rotateX(Math.PI / 2)
        .translate(...J[i]),
      0.06,
      ICE,
    );
  for (const z of [-0.17, 0.17])
    push(new THREE.BoxGeometry(0.1, 0.55, 0.09).rotateZ(0.55).translate(1.76, 2.22, z), 0.022, ICE);
  push(new THREE.BoxGeometry(0.42, 0.42, 0.42).translate(2.0, 1.72, 0), 0.05, BLUE);
  return { pts, lines: L, y: 1.95, spin: 0, sway: 0.55, turn: 0.15 };
}
export const STATIONS = [curvy, mvg, design, hire, medical, drone, arm];

const VS =
  COMMON_VS +
  /* glsl */ `
    attribute vec3 aB, aSn, cA, cB, aN;
    attribute vec3 aK;
    uniform float uR, uM, uPx, uT;
    varying vec3 vC;
    varying float vA;
    void main() {
      float m = smoothstep(0., 1., uM*1.6-aK.y*.6), r = smoothstep(0., 1., uR*1.7-aK.z*.7);
      vec3 p = mix(position, aB, m*m*(3.-2.*m));
      vec3 sn = aSn;
      sn.y = mod(sn.y-uTime*(.7+aK.z), 9.);
      sn.x += sin(uTime*.6+aK.z*50.)*.4;
      p.y += uT*(1.-step(aB.y, .3));
      p += vec3(sin(uTime*1.7+aK.z*90.), cos(uTime*1.3+aK.z*70.), sin(uTime*1.1+aK.z*40.))*.008;
      float w = 1.-r;
      vec3 q = mix(p, sn, w);
      q += vec3(sin(q.y*2.+aK.z*6.), 0., cos(q.y*2.3+aK.z*6.))*w*r*1.6;
      vec4 W = modelMatrix*vec4(q, 1.), v = viewMatrix*W;
      float scan = exp(-pow((fract(uTime*.16)*5.-.4-q.y)*7., 2.))*r;
      // Phong shading for points that know their surface normal
      vec3 k = mix(cA, cB, m);
      if(dot(aN, aN)>.1) {
        vec3 N = normalize(mat3(modelMatrix)*aN), V = normalize(uCam-W.xyz),
            Rt = normalize(cross(vec3(0., 1., 0.), V)),
            L = normalize(V*.75+vec3(0., .85, 0.)-Rt*.75);
        float nl = max(dot(N, L), 0.), rv = pow(max(dot(reflect(-L, N), V), 0.), 26.);
        k = mix(k, k*(.26+.95*nl)+vec3(1., .93, .82)*rv*.75, m);
      }
      vC = mix(mix(vec3(.93), vec3(.62, .7, .76), uNight), k*(1.+scan*.9)+scan*vec3(.25, .12, .02),
          smoothstep(.55, .95, r));
      float d = -v.z;
      gl_PointSize = clamp(aK.x*(1.+w*.5)*uPx/d*1.25, 1.2, 40.);
      vA = smoothstep(.4, 2.2, d)*mix(.55, .9, r)*smoothstep(0., .12, uR+.02)
          *exp(-pow(d*uFogD*.6, 1.6));
      gl_Position = projectionMatrix*v;
    }
  `;
// solid shapes hide what is behind them, so they use harder edges and full opacity
const FS = solid =>
  `
    uniform float uNight;
    varying vec3 vC;
    varying float vA;
    void main() {
      float r = length(gl_PointCoord-.5)*2.;
      float a = smoothstep(1., .3, r)*vA;
      if(a<${solid ? '.3' : '.01'})discard;
      gl_FragColor = vec4(vC*a, a*${solid ? '1.' : 'mix(1.,.55,uNight)'});
    }
  `;

export function buildEchoes(scene, U, n, theme) {
  return STATIONS.map((make, i) => {
    const e = make(n),
      N = e.pts.length,
      group = new THREE.Group(),
      g = new THREE.BufferGeometry();
    const F = k => new Float32Array(N * k),
      A = F(3),
      B = F(3),
      S = F(3),
      CA = F(3),
      CB = F(3),
      K = F(3),
      NN = F(3);
    e.pts.forEach((p, j) => {
      A.set(p.a, j * 3);
      B.set(p.b, j * 3);
      CA.set(p.ca, j * 3);
      CB.set(p.cb, j * 3);
      if (p.n) NN.set(p.n, j * 3);
      S.set([(R() - 0.5) * 13, R() * 9, (R() - 0.5) * 16], j * 3);
      K.set([p.s, p.sweep ?? R(), R()], j * 3);
    });
    for (const [k, v] of [
      ['position', A],
      ['aB', B],
      ['aSn', S],
      ['cA', CA],
      ['cB', CB],
      ['aK', K],
      ['aN', NN],
    ])
      g.setAttribute(k, new THREE.BufferAttribute(v, 3));
    const u = { ...U, uR: { value: 0 }, uM: { value: 0 }, uT: { value: 0 } };
    const opts = {
      uniforms: u,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    };
    const P = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        ...opts,
        depthWrite: !!e.solid,
        vertexShader: VS,
        fragmentShader: FS(e.solid),
      }),
    );
    P.frustumCulled = false;
    P.renderOrder = 3;
    const spin = new THREE.Group();
    spin.add(P);
    group.add(spin);
    if (e.lines?.length) {
      const lg = new THREE.BufferGeometry();
      lg.setAttribute('position', new THREE.Float32BufferAttribute(e.lines.flat(), 3));
      const l = new THREE.LineSegments(
        lg,
        new THREE.ShaderMaterial({
          ...opts,
          vertexShader: `
            void main() {
              gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.);
            }
          `,
          fragmentShader: `
            uniform float uR;
            void main() {
              float a = smoothstep(.55, 1., uR)*.8;
              gl_FragColor = vec4(vec3(1., .55, .18)*a, a*.4);
            }
          `,
        }),
      );
      l.frustumCulled = false;
      l.renderOrder = 3;
      spin.add(l);
    }
    // survey ring on the snow
    const ring = new THREE.Mesh(
      new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        ...opts,
        vertexShader: `
          varying vec2 vP;
          void main() {
            vP = position.xz;
            gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.);
          }
        `,
        fragmentShader: `
          uniform float uR, uTime;
          varying vec2 vP;
          void main() {
            float r = length(vP), t = atan(vP.y, vP.x)/6.28318+.5, w = fwidth(r)*1.2;
            float R = 2.2+uR*1.4;
            float a = (1.-smoothstep(.02, .02+w, abs(r-R)))*step(fract(t+.25), uR);
            a += (1.-smoothstep(.05, .05+w, abs(r-R-.2)))*step(fract(t*48.), .14)*.6;
            a += (1.-smoothstep(.035, .035+w, abs(r-R+.18)))*step(fract(t-uTime*.03), .16);
            a += smoothstep(R, 0., r)*.10;
            a *= smoothstep(.15, .7, uR);
            gl_FragColor = vec4(vec3(1., .48, .1)*a, a*.35);
          }
        `,
      }),
    );
    if (theme === 'dossier') ring.scale.setScalar(0.92);
    ring.position.y = theme === 'dossier' ? 0.06 : 0.2;
    ring.renderOrder = 2;
    group.add(ring);
    group.position.z = -40 * (i + 1);
    group.visible = false;
    scene.add(group);
    return {
      group,
      focusY: e.y,
      update(r, m, t) {
        u.uR.value = r;
        u.uM.value = m;
        spin.rotation.y =
          (e.turn || 0) + (e.spin ? t * e.spin : 0) + (e.sway ? Math.sin(t * 0.35) * e.sway : 0);
        u.uT.value = e.hover ? Math.sin(t * 1.4) * 0.05 * (1 - m) : 0;
      },
    };
  });
}

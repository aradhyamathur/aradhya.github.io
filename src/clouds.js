// The dossier world: seven model platforms adrift in heavy cloud, strung together
// by bands of data. Each platform is built from the idea its hologram explains.
import * as THREE from 'three';
import { COMMON_VS, INST_VS, mat, instanced, makeSun } from './street.js';

let seed = 41;
const rnd = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};
const rr = (a, b) => a + rnd() * (b - a);

// t, elevation, azimuth, key light, ambient, horizon, zenith, night, fog, below
// prettier-ignore
const KEYS = [
  [0.00, 62, 8, [0.30, 0.32, 0.36], [0.020, 0.023, 0.040], [0.0025, 0.003, 0.011], [0.012, 0.014, 0.021], 1.0, 0.0115, [0.0006, 0.0008, 0.0045]],
  [0.09, 60, 8, [0.60, 0.66, 0.62], [0.060, 0.070, 0.080], [0.030, 0.036, 0.044], [0.085, 0.100, 0.092], 0.9, 0.0130, [0.004, 0.005, 0.013]],
  [0.17, 58, 12, [2.10, 2.35, 2.00], [0.150, 0.180, 0.175], [0.170, 0.205, 0.180], [0.330, 0.390, 0.320], 0.25, 0.0150, [0.018, 0.022, 0.034]],
  [0.31, 50, 16, [2.30, 2.40, 1.95], [0.150, 0.175, 0.170], [0.190, 0.220, 0.190], [0.300, 0.350, 0.290], 0.25, 0.0150, [0.020, 0.024, 0.036]],
  [0.44, 15, 21, [4.40, 2.30, 0.95], [0.130, 0.125, 0.135], [0.330, 0.220, 0.145], [0.150, 0.150, 0.150], 0.45, 0.0150, [0.022, 0.016, 0.020]],
  [0.56, 9, 17, [3.60, 1.35, 0.42], [0.085, 0.075, 0.095], [0.210, 0.098, 0.056], [0.050, 0.046, 0.062], 0.7, 0.0150, [0.010, 0.007, 0.013]],
  [0.68, 58, -14, [0.34, 0.37, 0.48], [0.030, 0.032, 0.055], [0.0075, 0.0072, 0.018], [0.018, 0.018, 0.029], 1.0, 0.0140, [0.0008, 0.0008, 0.005]],
  [1.00, 58, -14, [0.40, 0.42, 0.50], [0.030, 0.032, 0.054], [0.006, 0.0058, 0.015], [0.017, 0.017, 0.027], 1.0, 0.0135, [0.0007, 0.0007, 0.0045]],
];
const CON = [0.42, 0.43, 0.41],
  STEEL = [0.17, 0.19, 0.22],
  INK = [0.045, 0.05, 0.062],
  PALE = [0.62, 0.63, 0.58];

export function buildClouds(scene, U, small) {
  const sun = makeSun(scene, U, small, KEYS, false);

  /* murk */
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(300, 32, 24),
    mat(
      U,
      `
        varying vec3 vP;
        void main() {
          vP = position;
          vec4 p = projectionMatrix*mat4(mat3(viewMatrix))*vec4(position, 1.);
          gl_Position = p.xyww;
        }
      `,
      `
        varying vec3 vP;
        void main() {
          vec3 d = normalize(vP);
          vec3 c = sky(d);
          vec2 q = vec2(atan(d.x, -d.z)*1.6, d.y*3.2);
          float n = fbm(q*1.5+vec2(uTime*.006, 0.)), m = fbm(q*3.3+n*1.3-vec2(uTime*.01, 0.));
          float body = smoothstep(.34, .72, n*.65+m*.5-d.y*.12);
          c *= mix(1.18, .52, body);
          c += (uHor+uTop)*.20*smoothstep(.52, .36, abs(n-.5)*2.+m*.4)*smoothstep(-.5, .1, d.y);
          float top = exp(-pow(length(vec2(d.x+.10, d.y-.62)*vec2(1., 1.25))*1.9, 2.));
          // the one lamp overhead
          c += uTop*top*1.5;
          gl_FragColor = vec4(finish(c, uCam+d*.01), 1.);
        }
      `,
      { side: THREE.BackSide, depthWrite: false },
    ),
  );
  dome.renderOrder = -1;
  scene.add(dome);

  /* model-making material: matt, grubby, lit from above */
  const model = mat(
    U,
    INST_VS,
    /* glsl */ `
      varying vec3 vW, vN, vP;
      flat varying vec4 vS;
      void main() {
        vec3 n = normalize(gl_FrontFacing?vN:-vN);
        vec2 uv = abs(n.y)>.5?vW.xz:vec2(vW.x+vW.z, vW.y);
        float g = fbm(uv*1.3), g2 = fbm(uv*7.);
        vec3 alb = lin(vS.rgb)*(.55+.55*g+.3*g2);
        float D = distance(vW, uCam);
        if(vS.a>.5&&n.y>.5) {
          vec2 s = abs(fract(uv/1.5)-.5);
          vec2 w = fwidth(uv/1.5);
          float j = max(smoothstep(.485-w.x, .495, s.x), smoothstep(.485-w.y, .495, s.y))
              *smoothstep(.4, .05, w.x);
          alb *= 1.-.55*j;
          alb *= 1.-.4*smoothstep(.45, .62, g2+g*.3);
        }
        if(vS.a>.5&&n.y<.5) {
          float r = smoothstep(.86, .95, fract(vW.y*3.));
          alb *= 1.-.5*r;
          alb *= .65+.35*smoothstep(-2.2, 0., vW.y);
        }
        vec3 N = bumpN(n, vW, g2*.02, smoothstep(24., 5., D));
        vec3 c = phong(alb, N, vW, .14, 22., mix(.5, 1., n.y*.5+.5));
        float rim = pow(1.-max(dot(normalize(uCam-vW), n), 0.), 3.);
        c += (uTop*.9+uSunCol*.03)*rim*.35*(n.y*.5+.5);
        gl_FragColor = vec4(finish(c, vW), 1.);
      }
    `,
    { side: THREE.DoubleSide },
  );

  const box = [],
    cyl = [],
    glow = [],
    lines = [],
    hot = [];
  const at = (k, x, y, z) => [x, y, -40 * k + z];
  const B = (k, x, y, z, w, h, d, c = INK, a = 0, r) =>
    box.push({ p: at(k, x, y + h / 2, z), s: [w, h, d], a: [...c, a], r });
  const C = (k, x, y, z, rad, h, c = INK, r) =>
    cyl.push({ p: at(k, x, y + h / 2, z), s: [rad, h, rad], a: [...c, 0], r });
  const L = (k, a, b, to = lines) => to.push(...at(k, ...a), ...at(k, ...b));
  const slab = (k, x, z, w, d, r = 0, t = 0.75) => {
    // deck, girders and ragged under-structure
    B(k, x, -t, z, w, t, d, CON, 1, [0, r, 0]);
    B(k, x, -t - 0.16, z, w * 0.985, 0.16, d * 0.985, INK, 0, [0, r, 0]);
    B(k, x, -t - 0.75, z, w * 0.9, 0.6, d * 0.86, STEEL, 1, [0, r, 0]);
    for (let i = 0; i < 9; i++) {
      const q = rr(-0.42, 0.42) * w,
        s = rr(-0.4, 0.4) * d,
        c = Math.cos(r),
        n = Math.sin(r);
      B(
        k,
        x + q * c + s * n,
        -t - rr(1.1, 2.3),
        z - q * n + s * c,
        rr(0.4, w * 0.24),
        1.2,
        rr(0.4, d * 0.24),
        STEEL,
        1,
        [0, r, 0],
      );
    }
  };
  const person = (k, x, z) => {
    C(k, x, 0, z, 0.06, 0.24);
  };
  const mast = (k, x, z, h) => {
    for (const a of [-0.13, 0.13])
      for (const b of [-0.13, 0.13]) B(k, x + a, 0, z + b, 0.03, h, 0.03);
    for (let y = 0.3; y < h; y += 0.42) B(k, x, y, z, 0.29, 0.025, 0.29);
    glow.push([...at(k, x, h + 0.08, z), 1, 0.25, 0.08, 0.5]);
  };
  const block = (k, x, z, w, d, h) => {
    B(k, x, 0, z, w, h, d, INK);
    B(k, x + w * 0.2, h, z, w * 0.3, 0.22, d * 0.3, STEEL);
    for (let i = 0; i < 3; i++)
      if (rnd() < 0.55)
        glow.push([
          ...at(k, x + rr(-0.4, 0.4) * w, rr(0.25, 0.85) * h, z + d / 2 + 0.02),
          1,
          0.6,
          0.25,
          0.16,
        ]);
  };

  /* 1 Curvy: the ground itself arrives in parallel slices */
  for (let i = 0; i < 9; i++) {
    const z = 5.6 - i * 1.45,
      w = 13 - Math.abs(i - 4) * 0.9 + rr(-0.8, 0.8);
    slab(1, rr(-0.5, 0.5), z, w, 0.92, 0, 0.6);
    for (const s of [-1, 1])
      if (rnd() < 0.85) {
        const x = s * rr(4.6, 5.6),
          h = rr(0.7, 2.3);
        B(1, x, 0, z, 1.0, h, 0.62);
        if (rnd() < 0.5) B(1, x - s * 0.9, 0, z, 0.6, h * 0.55, 0.62);
      }
    L(1, [-7.4, 0.02, z], [-w / 2 - 0.2, 0.02, z], hot);
  }
  /* 2 MVGaussian: a round stage watched by rigs of cameras */
  cyl.push(
    { p: at(2, 0, -0.4, 0), s: [7.6, 0.8, 7.6], a: [...CON, 1] },
    { p: at(2, 0, -1.2, 0), s: [6.7, 0.8, 6.7], a: [...STEEL, 1] },
    { p: at(2, 0, -2.1, 0), s: [3.6, 1.2, 3.6], a: [...STEEL, 1] },
  );
  for (let i = 0; i < 14; i++) {
    const a = ((i + 0.5) / 14) * 6.2832,
      x = Math.cos(a) * 6.1,
      z = Math.sin(a) * 6.1,
      h = 1.3 + (i % 3) * 0.75;
    if (Math.abs(x) < 2.4 && z > 0) continue;
    for (let j = 0; j < 3; j++) {
      const t = (j / 3) * 6.2832 + a;
      cyl.push({
        p: at(2, x + Math.cos(t) * 0.18, h / 2, z + Math.sin(t) * 0.18),
        s: [0.022, h * 1.02, 0.022],
        a: [...INK, 0],
        r: [Math.sin(t) * 0.24, 0, -Math.cos(t) * 0.24],
      });
    }
    B(2, x, h, z, 0.42, 0.3, 0.6, INK, 0, [0, -a + Math.PI / 2, 0]);
    cyl.push({
      p: at(2, x - Math.cos(a) * 0.38, h + 0.15, z - Math.sin(a) * 0.38),
      s: [0.12, 0.28, 0.12],
      a: [...STEEL, 0],
      r: [0, -a, Math.PI / 2],
    });
    glow.push([
      ...at(2, x + Math.cos(a) * 0.3, h + 0.33, z + Math.sin(a) * 0.3),
      1,
      0.3,
      0.1,
      0.22,
    ]);
    if (i % 2) L(2, [x * 0.92, h + 0.15, z * 0.92], [0, 1.5, 0]);
  }
  /* 3 DesignSense: a square of billboards */
  slab(3, 0, 0, 14.5, 12);
  slab(3, 9.4, -1.5, 3.4, 7, 0, 0.5);
  for (const [x, z, w, h, r] of [
    [-5.6, -3.2, 3.2, 2.1, 0.5],
    [5.6, -3.4, 3.0, 2.5, -0.5],
    [-6.1, 1.6, 2.2, 1.5, 0.95],
    [6.2, 1.5, 2.3, 1.6, -0.95],
    [9.4, -2.5, 2.4, 1.5, -0.6],
  ]) {
    const c = Math.cos(r),
      n = Math.sin(r),
      f = (u, v, y, a, b, q, t) =>
        B(3, x + u * c + v * n, y, z - u * n + v * c, a, b, q, t, 0, [0, r, 0]);
    f(0, 0, 0.9, w, h, 0.12, INK);
    for (const u of [-0.36, 0, 0.36]) f(u * w, -0.12, 0, 0.09, 1, 0.09, INK);
    f(-w * 0.12, 0.08, 0.9 + h * 0.45, w * 0.62, h * 0.42, 0.03, PALE);
    f(-w * 0.16, 0.08, 0.9 + h * 0.28, w * 0.54, h * 0.09, 0.03, PALE);
    f(-w * 0.24, 0.08, 0.9 + h * 0.13, w * 0.38, h * 0.06, 0.03, [0.75, 0.32, 0.08]);
  }
  for (let i = 0; i < 26; i++) {
    const s = rnd() < 0.5 ? -1 : 1;
    person(3, s * rr(3.1, 6.8), rr(-1.5, 5.4));
  }
  /* 4 HIRE: coarse blocks refine into fine ones */
  slab(4, 0, 0, 15, 12.5);
  for (const s of [-1, 1])
    for (let lv = 0; lv < 4; lv++) {
      const u = 1.7 / 2 ** lv,
        x0 = 3.3 + [2.4, 1.15, 0.45, 0][lv];
      for (let a = 0; a * u < 9; a++)
        for (let b = 0; b < (lv ? 2 : 1); b++) {
          const x = s * (x0 + b * u + u / 2),
            h = rr(0.25, 1) * u * 1.7;
          if (rnd() < 0.94) B(4, x, 0, -4.8 + a * u, u * 0.9, h, u * 0.9, lv > 1 ? STEEL : INK);
        }
    }
  /* 5 Medical: scanner gantry over stacked plates */
  slab(5, 0, 0, 14, 12);
  for (const s of [-1, 1])
    for (let i = 0; i < 13; i++) {
      const t = i / 12,
        w = 2.3 * Math.sin(Math.PI * (0.18 + t * 0.7));
      cyl.push({
        p: at(5, s * 5.2, 0.15 + i * 0.2, -2.4),
        s: [w * 0.62, 0.07, w * 0.78],
        a: [...(i % 4 === 2 ? [0.6, 0.27, 0.12] : STEEL), 0],
      });
    }
  for (const s of [-1, 1]) {
    B(5, s * 5.4, 0, 2.6, 1.6, 1.0, 2.6);
    B(5, s * 5.4, 1, 2.6, 1.2, 0.35, 1.8, STEEL);
    mast(5, s * 6.4, 4.9, 2.6);
  }
  /* 6 Aerial: pad, hangars, masts and a runway that ends in air */
  slab(6, 0, 0.2, 13.5, 11);
  slab(6, 8.6, -5.4, 16, 2.6, 0.42, 0.45);
  for (let i = 0; i < 9; i++) {
    const t = -7 + i * 1.75;
    box.push({
      p: at(6, 8.6 + t * Math.cos(0.42), 0.012, -5.4 - t * Math.sin(0.42)),
      s: [0.9, 0.02, 0.09],
      a: [...PALE, 0],
      r: [0, 0.42, 0],
    });
  }
  for (const z of [-3.6, -1.1])
    cyl.push({
      p: at(6, -5.4, 0.25, z),
      s: [1.05, 2.1, 1.05],
      a: [...INK, 0],
      r: [Math.PI / 2, 0, 0],
    });
  B(6, 5.7, 0, -1, 1.5, 0.8, 2.6);
  C(6, 5.4, 0.8, -1.4, 0.28, 1.6);
  C(6, 5.4, 2.4, -1.4, 0.62, 0.42, STEEL);
  mast(6, -6, 3.6, 3.4);
  mast(6, 6, 3.9, 2.6);
  /* 7 Robotics: a small works */
  slab(7, 0, 0, 14.5, 12);
  slab(7, -9.4, -2, 3.2, 6.5, 0, 0.5);
  for (const [x, z, h] of [
    [-5.9, -4.2, 4.2],
    [-4.6, -4.7, 3.4],
    [-9.4, -3.6, 3.2],
  ]) {
    C(7, x, 0, z, 0.34, h);
    C(7, x, h - 0.1, z, 0.38, 0.12, STEEL);
    glow.push([...at(7, x, h + 0.1, z), 1, 0.3, 0.1, 0.5]);
  }
  for (const s of [-1, 1]) {
    block(7, s * 5.6, -1.6, 1.8, 2.6, 1.3);
    block(7, s * 5.8, 2.1, 1.5, 2.0, 0.85);
    B(7, s * 3.9, 0, -5.2, 0.16, 3.4, 0.16);
  }
  B(7, 0, 3.3, -5.2, 8.2, 0.2, 0.26);
  B(7, 1.4, 2.9, -5.2, 0.6, 0.45, 0.5, STEEL);
  L(7, [1.4, 2.9, -5.2], [1.4, 1.2, -5.2]);

  // guy lines running up into the light, and annotation ticks beside every platform
  for (let k = 1; k <= 7; k++) {
    for (let i = 0; i < 12; i++)
      L(k, [rr(-7, 7), 0, rr(-5, -2)], [rr(-24, 24), rr(16, 34), rr(-30, -6)]);
    for (const s of [-1, 1]) {
      const x = s * rr(8.6, 9.6),
        y = rr(1.2, 2.6),
        z = rr(-2, 2);
      for (let j = 0; j < 7; j++) {
        const l = [1.7, 0.5, 1.1, 0.3, 1.4, 0.7, 0.4][j];
        L(k, [x, y - j * 0.17, z], [x + s * l, y - j * 0.17, z], hot);
      }
      L(k, [x - s * 0.12, y + 0.1, z], [x - s * 0.12, y - 1.15, z], hot);
    }
  }
  scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), model, box));
  scene.add(instanced(new THREE.CylinderGeometry(1, 1, 1, 40), model, cyl));
  const arch = new THREE.TorusGeometry(4.6, 0.34, 14, 90, Math.PI);
  const gantry = instanced(arch, model, [
    { p: at(5, 0, 0, -4.2), a: [...STEEL, 0] },
    { p: at(5, 0, 0, -4.75), s: [1.09, 1.09, 0.5], a: [...INK, 0] },
  ]);
  scene.add(gantry);

  const seg = (arr, col, o) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    const l = new THREE.LineSegments(
      g,
      new THREE.ShaderMaterial({
        uniforms: U,
        transparent: true,
        depthWrite: false,
        vertexShader: `
          varying vec3 vW;
          void main() {
            vW = position;
            gl_Position = projectionMatrix*viewMatrix*vec4(position, 1.);
          }
        `,
        fragmentShader: `
          uniform vec3 uCam;
          uniform float uFogD, uWhite;
          varying vec3 vW;
          void main() {
            float d = distance(vW, uCam);
            gl_FragColor = vec4(${col},${o}*exp(-pow(d*uFogD*1.1, 1.5))*(1.-uWhite)
                *smoothstep(1., 4., d)*smoothstep(34., 10., vW.y));
          }
        `,
      }),
    );
    l.frustumCulled = false;
    l.renderOrder = 2;
    scene.add(l);
  };
  seg(lines, '.80,.84,.80', '.30');
  seg(hot, '1.,.42,.12', '.85');

  /* bands of data running the length of the flight */
  const band = new THREE.Mesh(
    new THREE.PlaneGeometry(13, 400, 1, 200).rotateX(-Math.PI / 2).translate(0, -3.4, -160),
    mat(
      U,
      COMMON_VS +
        `
          varying vec3 vW;
          varying float vX;
          void main() {
            vec3 p = position;
            vX = p.x;
            p.y += sin(p.z*.035)*1.1;
            p.x += sin(p.z*.021)*3.2;
            vW = p;
            gl_Position = projectionMatrix*viewMatrix*vec4(p, 1.);
          }
        `,
      `
        varying vec3 vW;
        varying float vX;
        void main() {
          float u = vX/.27, id = floor(u), f = abs(fract(u)-.5);
          float r = h21(vec2(id, 3.)), sp = mix(2., 9., h21(vec2(id, 8.)));
          float w = fwidth(u);
          float ln = smoothstep(.30+w, .30-w*.2, f)*step(.28, r)/(1.+w*.8);
          float z = vW.z+uTime*sp;
          float cell = mix(.16, .5, h21(vec2(id, 5.)));
          float dash = step(.22, fract(z/cell))*step(.16, vn(vec2(z*.21, id*7.)));
          float edge = smoothstep(6.4, 5., abs(vX)+vn(vec2(id, floor(vW.z*.08)))*2.4);
          vec3 c = r>.72?vec3(1., .36, .05):r>.55?vec3(1., .70, .10):vec3(.80, .82, .74);
          float d = distance(vW, uCam);
          float a = ln*dash*edge*exp(-pow(d*uFogD*1.35, 1.5))*(1.-uWhite)*mix(.35, 1., uNight);
          gl_FragColor = vec4(c*a, a);
        }
      `,
      {
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      },
    ),
  );
  band.frustumCulled = false;
  band.renderOrder = 1;
  scene.add(band);

  /* far below, a network that lights up as night falls */
  const net = new THREE.Mesh(
    new THREE.PlaneGeometry(260, 420).rotateX(-Math.PI / 2).translate(0, -15, -170),
    mat(
      U,
      `
        varying vec3 vW;
        void main() {
          vW = position;
          gl_Position = projectionMatrix*viewMatrix*vec4(position, 1.);
        }
      `,
      `
        varying vec3 vW;
        void main() {
          vec2 p = vW.xz/13., ip = floor(p), fp = fract(p);
          vec2 mg, mr;
          float md = 8.;
          for(int j = -1;j<=1;j++)for(int i = -1;i<=1;i++) {
            vec2 g = vec2(i, j), o = vec2(h21(ip+g), h21(ip+g+17.)), r = g+o-fp;
            float d = dot(r, r);
            if(d<md) {
              md = d;
              mr = r;
              mg = g;
            }
          }
          float e = 8.;
          for(int j = -2;j<=2;j++)for(int i = -2;i<=2;i++) {
            vec2 g = mg+vec2(i, j), o = vec2(h21(ip+g), h21(ip+g+17.)), r = g+o-fp;
            if(dot(mr-r, mr-r)>.0001)e = min(e, dot(.5*(mr+r), normalize(r-mr)));
          }
          float w = fwidth(p.x)*1.2;
          float ln = smoothstep(.012+w, .006, e)*.75;
          float id = h21(ip+mg+5.);
          float R = sqrt(md);
          float hub = exp(-R*R*160.)*1.6+exp(-R*R*14.)*.42*step(.45, id);
          float pr = fract(uTime*.12+id);
          float pulse = smoothstep(.014+w, .0, abs(R-pr*.42))*(1.-pr)*step(.55, id);
          vec2 s = floor(vW.xz*2.2);
          float em = step(.985, h21(s))*exp(-R*R*8.)*(.5+.5*sin(uTime*2.+h21(s+2.)*40.));
          vec3 c = vec3(1., .50, .12)*(ln+em*1.4)+vec3(1., .34, .08)*(hub+pulse*1.5);
          float d = distance(vW, uCam);
          float a = smoothstep(.72, 1., uNight)*exp(-pow(d*uFogD*.95, 1.5))*(1.-uWhite);
          gl_FragColor = vec4(c*a, 1.);
        }
      `,
      { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending },
    ),
  );
  net.frustumCulled = false;
  scene.add(net);

  /* broken rings of light: one gate at the start, one at the end */
  for (const [z, s, y, ph] of [
    [-13, 9.5, 3.7, 0],
    [-300, 11, 4, 3],
  ]) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      mat(
        { ...U, uPh: { value: ph } },
        `
          varying vec2 vQ;
          varying vec3 vW;
          void main() {
            vQ = position.xy;
            vec4 w = modelMatrix*vec4(position, 1.);
            vW = w.xyz;
            gl_Position = projectionMatrix*viewMatrix*w;
          }
        `,
        `
          uniform float uPh;
          varying vec2 vQ;
          varying vec3 vW;
          void main() {
            float r = length(vQ), t = atan(vQ.y, vQ.x)/6.28318+.5;
            vec3 c = vec3(0.);
            float fw = fwidth(r);
            for(int i = 0;i<11;i++) {
              float k = float(i), h = h21(vec2(k, uPh+1.)), R = .13+k*.078+h*.02,
                  wd = mix(.004, .017, h21(vec2(k, uPh+4.)));
              float a = fract(t+uTime*mix(-.018, .018, h)+h*3.);
              float n = floor(mix(46., 230., h21(vec2(k, uPh+7.))));
              float cell = floor(a*n), cf = fract(a*n);
              float on = step(.42, h21(vec2(cell, k+uPh)))*step(.12, cf);
              float arc = step(.38, vn(vec2(a*7., k*3.+uPh))+.12*h);
              float bd = smoothstep(wd+fw, wd-fw*.3, abs(r-R));
              float hair = smoothstep(.0014+fw, .0, abs(r-R-wd*1.9))
                  *step(.52, vn(vec2(a*5., k+9.)));
              float v = h21(vec2(cell, k+2.));
              vec3 q = v>.86?vec3(1., .93, .78):v>.42?vec3(1., .60, .10):vec3(1., .27, .05);
              c += q*bd*on*arc*(.35+.75*v)+vec3(1., .45, .12)*hair*.6;
              c += vec3(1., .30, .05)*arc*exp(-abs(r-R)*46.)*.055;
            }
            for(int i = 0;i<3;i++) {
              float a = (float(i)*.37+.09+uPh*.1)*6.28318+uTime*.02;
              vec2 d = vec2(cos(a), sin(a));
              float l = dot(vQ, d), o = abs(dot(vQ, vec2(-d.y, d.x)));
              c += vec3(1., .55, .18)*smoothstep(.0012+fw, .0, o)*step(0., l)
                  *step(l, .55+.3*h21(vec2(a, 1.)))*.55;
            }
            c += vec3(1., .62, .28)*exp(-r*r*900.)*1.6+vec3(1., .30, .07)*exp(-r*r*46.)*.55;
            float d = distance(vW, uCam);
            c *= smoothstep(1., 7., d)*exp(-pow(d*uFogD*.7, 1.5))*(1.-uWhite);
            gl_FragColor = vec4(c, 1.);
          }
        `,
        {
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
        },
      ),
    );
    m.scale.setScalar(s);
    m.position.set(0, y, z);
    m.renderOrder = 2;
    scene.add(m);
  }

  /* small lights */
  const gg = new THREE.BufferGeometry();
  gg.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      glow.flatMap(a => a.slice(0, 3)),
      3,
    ),
  );
  gg.setAttribute(
    'aC',
    new THREE.Float32BufferAttribute(
      glow.flatMap(a => a.slice(3)),
      4,
    ),
  );
  const gp = new THREE.Points(
    gg,
    mat(
      U,
      `
        attribute vec4 aC;
        varying vec3 vC, vW;
        uniform float uPx;
        void main() {
          vC = aC.rgb;
          vW = position;
          vec4 m = viewMatrix*vec4(position, 1.);
          gl_PointSize = min(aC.a*uPx/-m.z*1.8, 300.);
          gl_Position = projectionMatrix*m;
        }
      `,
      `
        varying vec3 vC, vW;
        void main() {
          float r = length(gl_PointCoord-.5)*2.;
          float a = (exp(-r*r*7.)*.45+exp(-r*r*90.)*1.3)*smoothstep(1., .6, r)*mix(.5, 1., uNight);
          float d = distance(vW, uCam);
          gl_FragColor = vec4(vC*a*exp(-pow(d*uFogD*.8, 1.5))*(1.-uWhite), 1.);
        }
      `,
      { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending },
    ),
  );
  gp.frustumCulled = false;
  gp.renderOrder = 2;
  scene.add(gp);

  /* cloud banks around and beneath the platforms */
  const size = 256,
    px = new Uint8Array(size * size * 4),
    h2 = (x, y) => {
      const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
      return v - Math.floor(v);
    };
  const ns = (x, y, w) => {
    const i = Math.floor(x),
      j = Math.floor(y),
      a = x - i,
      b = y - j,
      u = a * a * (3 - 2 * a),
      v = b * b * (3 - 2 * b),
      q = (m, n) => h2(((m % w) + w) % w, (((n % w) + w) % w) + w * 7);
    return (
      (q(i, j) * (1 - u) + q(i + 1, j) * u) * (1 - v) +
      (q(i, j + 1) * (1 - u) + q(i + 1, j + 1) * u) * v
    );
  };
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let v = 0,
        a = 0.5;
      for (let o = 0; o < 6; o++) {
        const w = 4 << o;
        v += a * (1 - Math.abs(ns((x / size) * w, (y / size) * w, w) * 2 - 1) * 0.9);
        a *= 0.5;
      }
      px.set([v * 255, 0, 0, 255], (y * size + x) * 4);
    }
  const tex = new THREE.DataTexture(px, size, size);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  const puffs = [],
    N = small ? 70 : 130;
  for (let i = 0; i < N; i++) {
    const side = i % 3,
      z = 8 - (i / N) * 330 + rr(-6, 6);
    puffs.push(
      side === 0
        ? { p: [rr(-16, 16), rr(-8.5, -4.6), z], s: rr(9, 17) }
        : { p: [(side === 1 ? -1 : 1) * rr(14, 34), rr(-7, 7), z], s: rr(12, 26) },
    );
  }
  const q = new THREE.InstancedBufferGeometry(),
    pl = new THREE.PlaneGeometry(1, 1);
  q.index = pl.index;
  q.setAttribute('position', pl.attributes.position);
  q.setAttribute(
    'aP',
    new THREE.InstancedBufferAttribute(new Float32Array(puffs.flatMap(p => [...p.p, p.s])), 4),
  );
  q.instanceCount = N;
  const cl = new THREE.Mesh(
    q,
    mat(
      { ...U, uTex: { value: tex } },
      `
        attribute vec4 aP;
        uniform float uTime;
        varying vec2 vQ;
        varying vec3 vW;
        varying float vR;
        void main() {
          vQ = position.xy*2.;
          vR = fract(aP.x*7.13+aP.z*3.7);
          vec3 c = aP.xyz;
          c.x += sin(uTime*.03+vR*9.)*1.6;
          vec3 r = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]),
              u = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          vW = c+(r*position.x+u*position.y*.62)*aP.w;
          gl_Position = projectionMatrix*viewMatrix*vec4(vW, 1.);
        }
      `,
      `
        uniform sampler2D uTex;
        varying vec2 vQ;
        varying vec3 vW;
        varying float vR;
        void main() {
          vec2 u = vQ*.23+vR*vec2(3.7, 8.1);
          float n = texture2D(uTex, u+vec2(uTime*.0016, 0.)).r,
              m = texture2D(uTex, u*2.3+n*.12-vec2(uTime*.003, 0.)).r;
          float e = 1.-dot(vQ, vQ);
          float den = smoothstep(.0, .75, e*(.35+1.25*(n*.72+m*.35-.32)));
          float d = distance(vW, uCam);
          float up = clamp(vQ.y*.5+.5+(m-.5)*.7, 0., 1.);
          vec3 v = (vW-uCam)/d;
          float fw = pow(max(dot(v, uSunDir), 0.), 3.);
          vec3 c = uAmb*.55+mix(uLow*2., uTop*.9+uHor*.45, up)+uSunCol*(up*.075+fw*.10);
          vec3 e2 = uE-vW;
          c += vec3(1., .38, .08)*uEi*1.6/(8.+dot(e2, e2));
          float a = den*.62*smoothstep(3., 15., d);
          if(a<.004)discard;
          gl_FragColor = vec4(finish(c, vW), a*exp(-pow(d*uFogD*.6, 2.)));
        }
      `,
      { transparent: true, depthWrite: false },
    ),
  );
  cl.frustumCulled = false;
  cl.renderOrder = 1;
  scene.add(cl);

  /* loose pages of redacted text, tumbling */
  const PN = small ? 26 : 54,
    pg = new THREE.InstancedBufferGeometry();
  pg.index = pl.index;
  pg.setAttribute('position', pl.attributes.position);
  pg.setAttribute(
    'aP',
    new THREE.InstancedBufferAttribute(
      new Float32Array(
        Array.from({ length: PN }, (_, i) => [
          (rnd() < 0.5 ? -1 : 1) * rr(4.5, 15),
          rr(-3, 9),
          12 - (i / PN) * 310,
          rnd(),
        ]).flat(),
      ),
      4,
    ),
  );
  pg.instanceCount = PN;
  const pages = new THREE.Mesh(
    pg,
    mat(
      U,
      `
        attribute vec4 aP;
        uniform float uTime;
        varying vec2 vQ;
        varying vec3 vW, vN;
        varying float vR;
        void main() {
          vQ = position.xy+.5;
          vR = aP.w;
          float t = uTime*(.15+aP.w*.2)+aP.w*40.;
          float a = t, b = sin(t*.7)*1.1;
          mat3 A = mat3(cos(a), 0., -sin(a), 0., 1., 0., sin(a), 0., cos(a)),
              B = mat3(1., 0., 0., 0., cos(b), sin(b), 0., -sin(b), cos(b));
          vec3 p = vec3(position.x*.62, position.y*.88, sin(position.y*3.+t)*.05);
          vN = A*B*vec3(0., 0., 1.);
          vec3 c = aP.xyz;
          c.y += sin(t*.5)*.7;
          c.x += cos(t*.37)*.6;
          vW = c+A*B*p;
          gl_Position = projectionMatrix*viewMatrix*vec4(vW, 1.);
        }
      `,
      `
        varying vec2 vQ;
        varying vec3 vW, vN;
        varying float vR;
        void main() {
          vec3 n = normalize(gl_FrontFacing?vN:-vN);
          float v = (vQ.y-.08)/.84, row = floor(v*17.), f = fract(v*17.);
          float r = h21(vec2(row, floor(vR*99.)));
          float x = (vQ.x-.12)/.76;
          float bar = step(0., x)*step(x, .45+.55*r)*step(0., v)*step(v, 1.)*step(.2, f)
              *step(f, .86)*step(.12, h21(vec2(row, floor(x*5.)+vR)));
          if(r>.86)bar *= step(.5, x);
          vec3 alb = mix(lin(vec3(.78, .79, .73))*(.8+.3*vn(vQ*30.)), vec3(.012), bar*.96);
          vec3 c = phong(alb, n, vW, .02, 8., 1.)+alb*uTop*.35*(1.-n.y*.3);
          gl_FragColor = vec4(finish(c, vW), smoothstep(1.2, 3.5, distance(vW, uCam)));
        }
      `,
      { side: THREE.DoubleSide, transparent: true },
    ),
  );
  pages.frustumCulled = false;
  scene.add(pages);

  /* dust, some of it far out of focus */
  const DN = small ? 1800 : 4200,
    dp = new Float32Array(DN * 3),
    dr = new Float32Array(DN);
  for (let i = 0; i < DN; i++) {
    dp.set([rnd() * 40, rnd() * 24, rnd() * 44], i * 3);
    dr[i] = rnd();
  }
  const dg = new THREE.BufferGeometry();
  dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
  dg.setAttribute('aR', new THREE.BufferAttribute(dr, 1));
  const du = new THREE.Points(
    dg,
    mat(
      U,
      `
        attribute float aR;
        uniform float uPx, uTime;
        uniform vec3 uCam;
        varying float vA, vB;
        varying vec3 vW;
        void main() {
          vec3 B = vec3(40., 24., 44.);
          vec3 q = position;
          q += vec3(uTime*.22+sin(uTime*.3+aR*50.)*.5, -uTime*(.06+aR*.14), sin(uTime*.21+aR*80.)
              *.6);
          vec3 o = uCam-vec3(20., 12., 38.);
          q = mod(q-o, B)+o;
          vW = q;
          vec4 m = viewMatrix*vec4(q, 1.);
          float d = -m.z;
          float coc = abs(1./d-1./11.)*step(.93, aR)*.9;
          float s = (.012+.02*aR*aR)*uPx/d;
          float bl = coc*uPx*.055;
          gl_PointSize = clamp(s+bl, 1.2, 60.);
          vB = bl/(s+bl);
          vA = smoothstep(.4, 1.4, d)*(1.-smoothstep(26., 40., d))
              *min(1., s*s/((s+bl)*(s+bl))*4.+.10);
          gl_Position = projectionMatrix*m;
        }
      `,
      `
        varying float vA, vB;
        varying vec3 vW;
        void main() {
          float r = length(gl_PointCoord-.5)*2.;
          float a = mix(smoothstep(1., .2, r), smoothstep(1., .86, r)*(.7+.3*r), vB)*vA;
          if(a<.01)discard;
          vec3 e = uE-vW;
          vec3 c = uAmb*1.6+uTop*1.3+uSunCol*.10+vec3(.05)+vec3(1., .42, .10)*uEi
              *2.6/(3.+dot(e, e));
          gl_FragColor = vec4(finish(c, uCam+normalize(vW-uCam)*.5), a*.85);
        }
      `,
      { transparent: true, depthWrite: false },
    ),
  );
  du.frustumCulled = false;
  du.renderOrder = 5;
  scene.add(du);
  return sun;
}

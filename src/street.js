// A snowed-in avenue that runs from winter afternoon to night. Everything is
// procedural (no textures, no models) and lit with a Phong model in linear light:
// sky ambient + sun or moon with shadow map + street lamps + the hologram's glow.
import * as THREE from 'three';
import {
  mergeVertices,
  toCreasedNormals,
  mergeGeometries,
} from 'three/examples/jsm/utils/BufferGeometryUtils.js';

let seed = 7;
const rnd = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};
const rr = (a, b) => a + rnd() * (b - a);
const LEN = 420;

/* ---------- time of day: t runs 0..1 along the walk ---------- */
// t, elevation, azimuth off the avenue, sun, sky ambient, horizon, zenith, night, fog
// prettier-ignore
const KEYS = [
  [0.00, 33, 23, [3.0, 2.7, 2.3], [0.42, 0.52, 0.66], [0.56, 0.66, 0.76], [0.13, 0.27, 0.50], 0.0, 0.0075],
  [0.20, 24, 17, [3.1, 2.5, 1.8], [0.40, 0.47, 0.60], [0.62, 0.66, 0.70], [0.13, 0.25, 0.46], 0.0, 0.0080],
  [0.33, 9, 4.5, [3.8, 1.9, 0.75], [0.31, 0.33, 0.46], [0.92, 0.56, 0.32], [0.14, 0.20, 0.36], 0.12, 0.0095],
  [0.45, 3.4, 1.6, [2.9, 0.95, 0.28], [0.20, 0.21, 0.34], [0.72, 0.31, 0.19], [0.07, 0.10, 0.22], 0.5, 0.0105],
  [0.55, -2, 0, [0, 0, 0], [0.095, 0.125, 0.22], [0.16, 0.15, 0.24], [0.022, 0.038, 0.10], 0.9, 0.0125],
  [0.56, 47, -25, [0, 0, 0], [0.09, 0.12, 0.21], [0.14, 0.14, 0.23], [0.02, 0.035, 0.09], 0.92, 0.0125],
  [0.68, 47, -25, [0.17, 0.23, 0.36], [0.040, 0.058, 0.10], [0.034, 0.050, 0.084], [0.005, 0.010, 0.026], 1.0, 0.0140],
  [1.00, 47, -25, [0.17, 0.23, 0.36], [0.036, 0.052, 0.092], [0.030, 0.045, 0.078], [0.004, 0.008, 0.022], 1.0, 0.0145],
];

export const COMMON = /* glsl */ `
  uniform vec3 uE, uCam, uSunDir, uSunCol, uAmb, uHor, uTop, uLow, uPaper;
  uniform float uFogD, uEi, uWhite, uTime, uNight, uLamp;
  uniform highp sampler2D uShadow;
  uniform mat4 uShM;
  uniform float uShT;
  float h21(vec2 p) {
    p = fract(p*vec2(123.34, 456.21));
    p += dot(p, p+45.32);
    return fract(p.x*p.y);
  }
  float vn(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f*f*(3.-2.*f);
    return mix(mix(h21(i), h21(i+vec2(1, 0)), f.x), mix(h21(i+vec2(0, 1)), h21(i+vec2(1, 1)), f.x),
        f.y);
  }
  float fbm(vec2 p) {
    return vn(p)*.5+vn(p*2.1+7.)*.25+vn(p*4.3+3.)*.125+vn(p*8.7)*.0625;
  }
  vec3 lin(vec3 c) {
    return c*(c*(c*.305306+.682171)+.012523);
  }
  vec3 sky(vec3 d) {
    float s = max(dot(d, uSunDir), 0.);
    vec3 c = d.y>0.?mix(uHor, uTop, pow(clamp(d.y*1.15, 0., 1.), .55)):mix(uHor, uLow,
        smoothstep(0., .55, -d.y));
    float glow = (1.-uNight*.55);
    return c+uSunCol*(pow(s, 7.)*.07+pow(s, 60.)*.16)*glow;
  }
  vec3 finish(vec3 c, vec3 w) {
    float d = distance(w, uCam);
    float f = 1.-exp(-pow(d*uFogD, 1.5));
    vec3 v = (w-uCam)/max(d, .001);
    c = mix(c, sky(normalize(vec3(v.x, v.y*.55+.015, v.z))), f);
    c = (c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);
    c = pow(clamp(c, 0., 1.), vec3(1./2.2));
    float wf = 1.-exp(-pow(d*uWhite*uWhite*.22, 1.6));
    return mix(c, uPaper, clamp(max(wf, uWhite*uWhite*uWhite), 0., 1.));
  }
  float shadow(vec3 w, vec3 n) {
    vec4 q = uShM*vec4(w+n*.09, 1.);
    vec3 p = q.xyz*.5+.5;
    if(p.x<.01||p.y<.01||p.x>.99||p.y>.99||p.z>1.)return 1.;
    float r = h21(gl_FragCoord.xy)*6.283, s = 0.;
    vec2 a = vec2(cos(r), sin(r))*uShT*1.4;
    for(int i = 0;i<5;i++) {
      vec2 o = i==4?vec2(0.):a;
      s += step(p.z-.0009, texture2D(uShadow, p.xy+o).r);
      a = vec2(-a.y, a.x);
    }
    return s*.2;
  }
  // Phong: ka*ambient + kd*(N.L) + ks*(R.V)^shininess, summed over every light
  vec3 phong(vec3 alb, vec3 N, vec3 w, float ks, float sh, float ao) {
    vec3 V = normalize(uCam-w), R = reflect(-V, N);
    vec3 o = alb*uAmb*(.62+.38*N.y)*ao;
    // bounce off the snow
    o += alb*uSunCol*vec3(1., .95, .9)*max(-N.y*.5+.5, 0.)*.05*ao;
    float nl = max(dot(N, uSunDir), 0.);
    if(nl>0.&&uSunCol.r>.001) {
      float s = shadow(w, N);
      o += uSunCol*s*(alb*nl+ks*pow(max(dot(R, uSunDir), 0.), sh)*(sh+8.)*.04);
    }
    // four nearest lamps
    if(uLamp>.02)for(int i = 0;i<4;i++) {
      float sd = (i<2)?-1.:1., off = (i<2)?0.:20., k = floor((w.z+off)/40.)+float(i==1||i==3);
      vec3 l = vec3(sd*5.4, 5.7, k*40.-off)-w;
      float d2 = dot(l, l);
      l /= sqrt(d2);
      float cone = smoothstep(-.1, .75, l.y);
      vec3 c = vec3(1., .60, .27)*uLamp*cone*15./(4.+d2);
      o += c*(alb*max(dot(N, l), 0.)*1.25+ks*pow(max(dot(R, l), 0.), sh)*(sh+8.)*.05);
    }
    if(uEi>.01) {
      vec3 l = uE-w;
      float d2 = dot(l, l);
      l /= sqrt(d2);
      vec3 c = vec3(1., .36, .06)*uEi*mix(7., 3.6, uNight)/(6.+d2);
      o += c*(alb*(max(dot(N, l), 0.)*.8+.2)*1.7+ks*pow(max(dot(R, l), 0.), sh)*(sh+8.)*.05);
    }
    return o;
  }
  // normal from a height field
  vec3 bumpN(vec3 N, vec3 w, float h, float k) {
    vec3 dx = dFdx(w), dy = dFdy(w), a = cross(dy, N), b = cross(N, dx);
    float det = dot(dx, a);
    vec3 g = sign(det)*(dFdx(h)*a+dFdy(h)*b);
    return normalize(abs(det)*N-k*g);
  }
`;

// vertex shaders only need the uniforms and the noise
export const COMMON_VS = COMMON.replace(/float shadow[\s\S]*$/, '');

export const mat = (U, vs, fs, o = {}) =>
  new THREE.ShaderMaterial({ uniforms: U, vertexShader: vs, fragmentShader: COMMON + fs, ...o });
export const INST_VS = /* glsl */ `
  attribute vec4 aSeed;
  varying vec3 vW, vN, vP;
  flat varying vec4 vS;
  void main() {
    vec4 w = modelMatrix*instanceMatrix*vec4(position, 1.);
    vW = w.xyz;
    vS = aSeed;
    vP = position;
    vN = normalize(mat3(instanceMatrix)*(normal/vec3(dot(instanceMatrix[0].xyz,
        instanceMatrix[0].xyz), dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz),
        dot(instanceMatrix[2].xyz, instanceMatrix[2].xyz))));
    gl_Position = projectionMatrix*viewMatrix*w;
  }
`;

export function instanced(geo, material, items, cast = true) {
  const g = geo.clone(),
    m = new THREE.InstancedMesh(g, material, items.length),
    s = new Float32Array(items.length * 4),
    o = new THREE.Object3D();
  items.forEach((it, i) => {
    o.position.set(...it.p);
    o.scale.set(...(it.s || [1, 1, 1]));
    o.rotation.set(...(it.r || [0, 0, 0]));
    o.updateMatrix();
    m.setMatrixAt(i, o.matrix);
    s.set(it.a || [0.2, 0.2, 0.2, 0], i * 4);
  });
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(s, 4));
  m.frustumCulled = false;
  if (cast) m.layers.enable(1);
  return m;
}

// sun or moon: colours over time plus one shadow map that follows the camera
export function makeSun(scene, U, small, KEYS, lamps) {
  const V3 = () => new THREE.Vector3(),
    SH = small ? 1024 : 2048;
  const target = new THREE.WebGLRenderTarget(SH, SH, {
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
  });
  target.depthTexture = new THREE.DepthTexture(SH, SH, THREE.UnsignedIntType);
  Object.assign(U, {
    uSunDir: { value: V3() },
    uSunCol: { value: V3() },
    uAmb: { value: V3() },
    uHor: { value: V3() },
    uTop: { value: V3() },
    uLow: { value: V3() },
    uNight: { value: 0 },
    uLamp: { value: 0 },
    uShadow: { value: target.depthTexture },
    uShM: { value: new THREE.Matrix4() },
    uShT: { value: 1 / SH },
  });

  /* ---------- sun position, colours and the shadow map ---------- */
  const lc = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 260),
    R = small ? 26 : 32;
  lc.layers.set(1);
  Object.assign(lc, { left: -R, right: R, top: R, bottom: -R });
  lc.updateProjectionMatrix();
  const depth = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: `
      void main() {
        gl_Position = projectionMatrix*viewMatrix*instanceMatrix*vec4(position, 1.);
      }
    `,
    fragmentShader: `
      void main() {
        gl_FragColor = vec4(1.);
      }
    `,
  });
  const c = V3(),
    dir = V3(),
    rt = V3(),
    up = V3(),
    Y = new THREE.Vector3(0, 1, 0);
  let key = '';
  const lerp = (a, b, t) => a + (b - a) * t;
  return {
    setTime(t) {
      let k = 0;
      while (k < KEYS.length - 2 && t > KEYS[k + 1][0]) k++;
      const A = KEYS[k],
        Z = KEYS[k + 1],
        f = Math.min(1, Math.max(0, (t - A[0]) / (Z[0] - A[0])));
      const el = (lerp(A[1], Z[1], f) * Math.PI) / 180,
        az = (lerp(A[2], Z[2], f) * Math.PI) / 180;
      U.uSunDir.value.set(-Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
      [
        ['uSunCol', 3],
        ['uAmb', 4],
        ['uHor', 5],
        ['uTop', 6],
      ].forEach(([n, i]) => U[n].value.set(...A[i].map((v, j) => lerp(v, Z[i][j], f))));
      U.uNight.value = lerp(A[7], Z[7], f);
      U.uLamp.value = lamps ? U.uNight.value : 0;
      U.uLow.value.set(...(A[9] || A[5]).map((v, j) => lerp(v, (Z[9] || Z[5])[j], f)));
      U.uFogD.value = lerp(A[8], Z[8], f);
    },
    castShadows(renderer, cam) {
      dir.copy(U.uSunDir.value);
      if (dir.y < 0.02) dir.y = 0.02;
      dir.normalize();
      c.set(0, 2, Math.round((cam.position.z - R * 0.72) / 2) * 2);
      const id = [c.z, dir.x.toFixed(4), dir.y.toFixed(4), U.uSunCol.value.x > 0.001].join();
      if (id === key) return;
      key = id;
      if (U.uSunCol.value.x <= 0.001) return;
      rt.crossVectors(Y, dir).normalize();
      up.crossVectors(dir, rt);
      const tx = (2 * R) / SH; // snap to texels so edges stay still
      const a = c.dot(rt),
        b = c.dot(up);
      c.addScaledVector(rt, Math.round(a / tx) * tx - a).addScaledVector(
        up,
        Math.round(b / tx) * tx - b,
      );
      lc.position.copy(c).addScaledVector(dir, 170);
      lc.up.copy(Y);
      lc.lookAt(c);
      lc.updateMatrixWorld();
      U.uShM.value.multiplyMatrices(lc.projectionMatrix, lc.matrixWorldInverse);
      scene.overrideMaterial = depth;
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(scene, lc);
      renderer.setRenderTarget(null);
      scene.overrideMaterial = null;
    },
  };
}

function carGeometry(suv) {
  const sh = new THREE.Shape(),
    P = suv
      ? [
          [-2.2, 0.32],
          [-2.3, 0.62],
          [-2.26, 1.0],
          [-2.08, 1.12],
          [-1.86, 1.66],
          [-1.5, 1.76],
          [0.3, 1.78],
          [0.62, 1.7],
          [1.18, 1.14],
          [2.02, 1.02],
          [2.24, 0.86],
          [2.28, 0.5],
          [2.2, 0.32],
        ]
      : [
          [-2.25, 0.3],
          [-2.36, 0.55],
          [-2.32, 0.88],
          [-2.16, 0.98],
          [-1.5, 1.02],
          [-0.95, 1.36],
          [-0.6, 1.46],
          [0.35, 1.47],
          [0.66, 1.39],
          [1.3, 0.99],
          [2.05, 0.88],
          [2.3, 0.72],
          [2.34, 0.48],
          [2.24, 0.3],
        ];
  P.forEach((p, i) => (i ? sh.lineTo(...p) : sh.moveTo(...p)));
  let g = new THREE.ExtrudeGeometry(sh, {
    depth: 1.44,
    bevelEnabled: true,
    bevelSize: 0.1,
    bevelThickness: 0.17,
    bevelSegments: 4,
    steps: 6,
  });
  g.translate(0, 0, -0.72);
  const p = g.attributes.position,
    belt = suv ? 1.1 : 1.0;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i);
    p.setZ(
      i,
      p.getZ(i) * (1 - Math.max(0, y - belt) * 0.3) * (1 - 0.13 * Math.pow(Math.abs(x) / 2.4, 4)),
    );
  }
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  g = toCreasedNormals(mergeVertices(g, 1e-3), 0.75);
  return g;
}
function treeGeometry() {
  const parts = [],
    up = new THREE.Vector3(0, 1, 0);
  const grow = (a, dir, len, r, d) => {
    const b = a.clone().addScaledVector(dir, len),
      g = new THREE.CylinderGeometry(r * 0.66, r, len, d > 3 ? 7 : d > 1 ? 4 : 3, 1, true);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, dir));
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    parts.push(g);
    if (!d) return;
    const n = d > 3 ? 3 : 2 + (rnd() < 0.45);
    for (let i = 0; i < n; i++) {
      const t = rnd() * 6.283,
        s = rr(0.35, 0.72),
        v = dir
          .clone()
          .add(new THREE.Vector3(Math.cos(t) * s, rr(-0.05, 0.28), Math.sin(t) * s))
          .normalize();
      grow(b, v, len * rr(0.6, 0.85), r * 0.62, d - 1);
    }
  };
  grow(new THREE.Vector3(), new THREE.Vector3(rr(-0.04, 0.04), 1, 0).normalize(), 2.1, 0.13, 5);
  return mergeGeometries(
    parts.map(g => {
      g.deleteAttribute('uv');
      return g;
    }),
  );
}

export function buildStreet(scene, U, small) {
  const sun = makeSun(scene, U, small, KEYS, true);

  /* sky, with sun, moon, cloud and stars */
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(300, 32, 20),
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
          vec3 c = sky(vec3(d.x, max(d.y, 0.), d.z));
          vec2 q = d.xz/(max(d.y, 0.)+.16);
          float n = fbm(q*1.1+uTime*.004)+.35*fbm(q*3.1-uTime*.006);
          float cl = smoothstep(.42, .85, n)*smoothstep(-.02, .16, d.y);
          float s = max(dot(d, uSunDir), 0.);
          vec3 lit = mix(uHor*1.05+uAmb*.35, uSunCol*.33+uHor*.3, pow(s, 3.)*.75)
              *(1.25-.5*smoothstep(.6, 1.1, n));
          c = mix(c, lit, cl*mix(.75, .5, uNight));
          float disc = smoothstep(.99955, .99975, s)*(1.-cl*.8);
          c += disc*mix(uSunCol*5., vec3(.75, .8, .85)*(.7+.4*vn(d.xy*160.)), step(.55, uNight)
              *step(.3, uSunDir.y));
          vec2 g = floor(d.xz/(d.y+.3)*190.);
          c += step(.9975, h21(g))*h21(g+3.)*.35*smoothstep(.85, 1., uNight)*(1.-cl)
              *smoothstep(.1, .4, d.y);
          gl_FragColor = vec4(finish(c, uCam+d*.01), 1.);
        }
      `,
      { side: THREE.BackSide, depthWrite: false },
    ),
  );
  dome.renderOrder = -1;
  scene.add(dome);

  /* ground */
  const g = new THREE.PlaneGeometry(64, LEN, small ? 80 : 140, small ? 300 : 560);
  g.rotateX(-Math.PI / 2);
  g.translate(0, 0, -LEN / 2 + 40);
  scene.add(
    new THREE.Mesh(
      g,
      mat(
        U,
        COMMON_VS +
          /* glsl */ `
            varying vec3 vW, vN;
            float H(vec2 p) {
              float b = exp(-pow((abs(p.x)-6.85)/.8, 2.));
              return b*(.22+.8*vn(p*vec2(.7, .3))+.16*vn(p*2.3))+.05*vn(p*1.4)
                  +smoothstep(7.4, 7.7, abs(p.x))*.12+smoothstep(9., 10.3, abs(p.x))*.14*vn(p*.8);
            }
            void main() {
              vec3 q = position;
              q.y = H(q.xz);
              float e = .25;
              vN = normalize(vec3(H(q.xz-vec2(e, 0))-H(q.xz+vec2(e, 0)), 2.*e, H(q.xz-vec2(0, e))
                  -H(q.xz+vec2(0, e))));
              vW = q;
              gl_Position = projectionMatrix*viewMatrix*vec4(q, 1.);
            }
          `,
        /* glsl */ `
          varying vec3 vW, vN;
          void main() {
            vec2 p = vW.xz;
            float D = distance(vW, uCam);
            float n = fbm(p*1.7), n2 = fbm(p*6.3);
            float road = 1.-smoothstep(4.9, 6., abs(p.x)+n*.8);
            float x = p.x+sin(p.y*.045)*.45, tr = 0.;
            for(int i = 0;i<4;i++) {
              float c = i==0?-3.15:i==1?-1.55:i==2?1.45:3.05;
              tr = max(tr, 1.-smoothstep(.13, .42, abs(x-c+sin(p.y*.11+float(i))*.1)+(n2-.45)*.35));
            }
            tr *= road;
            float slush = road*smoothstep(.40, .66, n+n2*.35-.12);
            float walk = smoothstep(8., 8.5, abs(p.x))*smoothstep(10.2, 9.6, abs(p.x))
                *smoothstep(.34, .6, n+n2*.2);
            float bare = clamp(max(max(tr*.96, slush*.55), walk*.5), 0., 1.);
            vec3 snow = lin(vec3(.93, .95, .98))*(.80+.22*n);
            // plowed grit
            snow = mix(snow, lin(vec3(.50, .46, .42)), smoothstep(.45, .75, n2+n*.4)
                *exp(-pow((abs(p.x)-5.9)/.9, 2.))*.65);
            vec3 tar = lin(vec3(.17, .175, .185))*(.65+.7*n2);
            float ln = 1.-smoothstep(.05, .07, abs(abs(p.x)-.13));
            tar = mix(tar, lin(vec3(.62, .46, .12)), ln*.7*step(.35, n2));
            tar = mix(tar, lin(vec3(.42, .42, .41))*(.7+.4*n2)
                *mix(.55, 1., smoothstep(.0, .04, abs(fract(p.y/1.6)-.5))), step(7.5, abs(p.x)));
            vec3 alb = mix(snow, tar, bare);
            float hgt = (1.-bare)*(n*.10+n2*.05+vn(p*23.)*.008)-tr*.05;
            vec3 N = bumpN(normalize(vN), vW, hgt, smoothstep(45., 4., D));
            float wet = bare*(1.-step(7.5, abs(p.x))*.6)*smoothstep(.62, .3, n2);
            float ao = mix(.62, 1., smoothstep(10.6, 7.5, abs(p.x)))
                *mix(.8, 1., smoothstep(0., .3, vW.y+.12));
            vec3 c = phong(alb, N, vW, mix(.035, .32, wet), mix(9., 46., wet), ao);
            vec3 V = normalize(uCam-vW);
            float fr = pow(1.-max(dot(V, N), 0.), 5.);
            vec3 Rr = reflect(-V, N);
            Rr.y = abs(Rr.y);
            c += sky(Rr)*fr*wet*.55;
            vec2 id = floor(p*46.);
            float sp = step(.992, h21(id))*smoothstep(13., 2., D)*(1.-bare);
            c += sp*(uSunCol*.35*shadow(vW, N)+uAmb*.8+vec3(1., .6, .3)*uNight*.08);
            gl_FragColor = vec4(finish(c, vW), 1.);
          }
        `,
      ),
    ),
  );

  /* buildings: aSeed = seed, hue, height, share of windows lit */
  const B = [],
    esc = [],
    roof = [],
    trim = [],
    ac = [],
    awn = [];
  const stone = [
      [0.5, 0.46, 0.41, 1],
      [0.6, 0.57, 0.52, 1],
      [0.42, 0.42, 0.43, 1],
    ],
    dk = [0.06, 0.065, 0.07, 1];
  for (const s of [-1, 1]) {
    let z = 34;
    while (z > -LEN + 40) {
      const w = rr(11, 20),
        h = Math.round(rr(5, 12) * (rnd() < 0.18 ? 1.7 : 1)) * 3.6 + 2.4,
        d = rr(14, 20),
        x = s * (10.6 + d / 2),
        cross = rnd() < 0.16;
      const sd = Math.floor(rnd() * 97) + 0.5,
        hue = rnd(),
        zc = z - w / 2,
        col = stone[Math.floor(rnd() * 3)];
      B.push({ p: [x, h / 2, zc], s: [d, h, w - 0.06], a: [sd, hue, h, rr(0.3, 0.6)] });
      if (rnd() < 0.5) {
        const h2 = h + Math.round(rr(3, 11)) * 3.6;
        B.push({
          p: [x + s * 3.5, h2 / 2, zc],
          s: [d - 5, h2, w * 0.66],
          a: [Math.floor(rnd() * 97) + 0.5, rnd(), h2, rr(0.3, 0.55)],
        });
      }
      trim.push(
        { p: [x - s * 0.42, h + 0.16, zc], s: [d + 0.1, 0.62, w + 0.08], a: col },
        { p: [x - s * 0.24, h - 0.4, zc], s: [d, 0.5, w - 0.04], a: col },
      );
      for (let k = 0.5; k < w; k += 0.95)
        if (z - k > z - w)
          trim.push({ p: [s * 10.24, h - 0.42, z - k], s: [0.5, 0.5, 0.26], a: col });
      trim.push({ p: [s * 10.38, 4.62, zc], s: [0.56, 0.42, w - 0.1], a: hue > 0.5 ? col : dk });
      // real sills and lintels where the facade shader draws its windows
      const cw = 2.3 + Math.floor(hue * 3) * 0.35,
        off = sd * 3.7,
        fl = Math.round((h - 2.4) / 3.6);
      const i0 = Math.ceil((z - w + off) / cw - 0.2),
        i1 = Math.floor((z + off) / cw - 0.8);
      for (let i = i0; i <= i1; i++) {
        const wz = (i + 0.5) * cw - off;
        for (let f = 1; f < fl; f++) {
          const y = 1.6 + f * 3.6;
          if (y + 3 > h) continue;
          trim.push({ p: [s * 10.52, y + 0.66, wz], s: [0.36, 0.13, cw * 0.62], a: col });
          if (!small)
            trim.push({ p: [s * 10.56, y + 2.92, wz], s: [0.2, 0.26, cw * 0.62], a: col });
          if (rnd() < 0.085)
            ac.push({
              p: [s * 10.32, y + 0.98, wz],
              s: [0.62, 0.46, 0.72],
              a: [0.55, 0.56, 0.55, 1],
            });
        }
      }
      if (rnd() < 0.55 && fl > 4) {
        // fire escape
        const fz = (Math.round((zc + off) / cw - 0.5) + 0.5) * cw - off,
          n = Math.min(9, fl - 2);
        for (let f = 1; f <= n; f++) {
          const y = 1.5 + f * 3.6;
          for (const e of [-0.45, -0.15, 0.15, 0.45])
            esc.push({ p: [s * 9.85 + e, y, fz], s: [0.2, 0.05, 4.4], a: dk });
          for (const q of [0.5, 0.95])
            esc.push(
              { p: [s * 9.3, y + q, fz], s: [0.04, 0.04, 4.4], a: dk },
              { p: [s * 9.88, y + q, fz - 2.2], s: [1.1, 0.04, 0.04], a: dk },
              { p: [s * 9.88, y + q, fz + 2.2], s: [1.1, 0.04, 0.04], a: dk },
            );
          for (let e = -2.2; e <= 2.21; e += 0.55)
            esc.push({ p: [s * 9.3, y + 0.48, fz + e], s: [0.03, 0.96, 0.03], a: dk });
          if (f < n) {
            const dr = f % 2 ? 1 : -1;
            for (const q of [-0.3, 0.3])
              esc.push({
                p: [s * 9.85 + q, y + 1.8, fz],
                s: [0.05, 0.12, 4.95],
                r: [dr * 0.83, 0, 0],
                a: dk,
              });
            for (let k = 1; k < 11; k++)
              esc.push({
                p: [s * 9.85, y + k * 0.327, fz - dr * (k / 11 - 0.5) * 3.3],
                s: [0.6, 0.03, 0.2],
                a: dk,
              });
          }
        }
      }
      if (rnd() < 0.6) {
        const aw = rr(3, Math.min(6, w - 3));
        awn.push({
          p: [s * 9.75, 3.55, zc + rr(-2, 2)],
          s: [1.75, 0.07, aw],
          r: [0, 0, s * 0.42],
          a: [
            ...[
              [0.42, 0.09, 0.08],
              [0.07, 0.22, 0.17],
              [0.1, 0.15, 0.3],
              [0.35, 0.33, 0.3],
            ][Math.floor(rnd() * 4)],
            1,
          ],
        });
      }
      if (rnd() < 0.55) roof.push([x - s * rr(0, 3), h, zc + rr(-3, 3)]);
      z -= w + (cross ? 12 : 0);
    }
  }
  // far towers stand above the street wall
  for (let i = 0; i < 26; i++) {
    const s = i % 2 ? 1 : -1,
      z = 10 - i * 17 + rr(-6, 6),
      h = rr(26, 48) * 2,
      w = rr(16, 24),
      x = s * rr(38, 60);
    B.push({ p: [x, h / 2, z], s: [w, h, w], a: [i + 0.5, rr(0.72, 0.99), h, 0.45] });
    if (rnd() < 0.6)
      B.push({
        p: [x, h * 0.62, z],
        s: [w * 0.6, h * 1.24, w * 0.6],
        a: [i + 40.5, 0.9, h * 1.24, 0.45],
      });
  }

  scene.add(
    instanced(
      new THREE.BoxGeometry(1, 1, 1),
      mat(
        U,
        INST_VS,
        /* glsl */ `
          varying vec3 vW, vN, vP;
          flat varying vec4 vS;
          void main() {
            vec3 n = normalize(vN);
            float D = distance(vW, uCam);
            vec3 V = normalize(uCam-vW);
            if(n.y>.5) {
              gl_FragColor = vec4(finish(phong(lin(vec3(.9, .93, .96)), n, vW, .03, 8., 1.), vW),
                  1.);
              return;
            }
            bool X = abs(n.x)>.5;
            float u = (X?vW.z:vW.x)+vS.x*3.7, v = vW.y;
            vec3 T = X?vec3(0., 0., 1.):vec3(1., 0., 0.);
            vec3 base = vS.y<.36?vec3(.44, .23, .17):vS.y<.6?vec3(.56, .44, .34):vS.y<.76
                ?vec3(.36, .21, .18):vec3(.50, .50, .49);
            float stain = fbm(vec2(u*.35, v*.12)), gr = fbm(vec2(u, v)*2.3);
            // brick courses with recessed mortar
            vec2 bq = vec2(u/.46, v/.15);
            bq.x += .5*mod(floor(bq.y), 2.);
            vec2 bf = abs(fract(bq)-.5);
            vec2 bw = fwidth(bq);
            float lod = smoothstep(.9, .25, max(bw.x, bw.y));
            bool brk = vS.y<.76;
            float mort = brk?max(smoothstep(.45-bw.x, .485, bf.x), smoothstep(.39-bw.y, .46, bf.y))
                *lod:0.;
            float bh = brk?h21(floor(bq)):.5;
            if(!brk) {
              vec2 sq = vec2(u/1.8, v/.9);
              sq.x += .5*mod(floor(sq.y), 2.);
              vec2 sf = abs(fract(sq)-.5), sw = fwidth(sq);
              mort = max(smoothstep(.485-sw.x, .497, sf.x), smoothstep(.47-sw.y, .494, sf.y))
                  *smoothstep(.5, .1, sw.y)*.7;
              bh = h21(floor(sq));
            }
            vec3 alb = lin(base*(.74+.30*mix(.5, bh, lod*.9)+.18*gr));
            alb = mix(alb, lin(vec3(.52, .49, .46))*.8, mort*.65);
            // soot
            alb *= mix(1., .55, smoothstep(.35, .7, stain));
            vec3 N = bumpN(n, vW, (1.-mort)*.012+gr*.006, smoothstep(26., 4., D));
            float ks = .05, sh = 14.;
            vec3 em = vec3(0.), refl = vec3(0.);
            float ao = mix(.42, 1., smoothstep(0., 24., v));
            if(v>4.8) {
              float cw = 2.3+floor(vS.y*3.)*.35;
              vec2 cell = vec2(cw, 3.6), q = vec2(u, v-1.6)/cell, id = floor(q), f = fract(q),
                  fw = fwidth(q)+.002;
              float top = step(vW.y, vS.z-1.6);
              vec2 a = smoothstep(vec2(.24, .2)-fw, vec2(.24, .2)+fw, f)
                  *smoothstep(vec2(.76, .78)+fw, vec2(.76, .78)-fw, f);
              float win = a.x*a.y*top;
              vec2 b = smoothstep(vec2(.265, .222)-fw, vec2(.265, .222)+fw, f)
                  *smoothstep(vec2(.735, .758)+fw, vec2(.735, .758)-fw, f);
              float pane = b.x*b.y*smoothstep(.006, .012+fw.y, abs(f.y-.49))
                  *mix(1., smoothstep(.005, .01+fw.x, abs(f.x-.5)), step(.4, vS.y));
              float r1 = h21(id+vS.x), r2 = h21(id*1.7+vS.x+9.), r3 = h21(id*2.3+vS.x+4.);
              if(win>.01) {
                vec3 frame = lin(mix(vec3(.80, .79, .75), vec3(.16, .17, .17), step(.45, vS.y)));
                // a small room behind the glass (interior mapping)
                vec3 rd = -V;
                vec3 dl = vec3(dot(rd, T), rd.y, dot(rd, -n));
                dl.z = max(dl.z, .02);
                vec3 o = vec3(f*cell, 0.), room = vec3(cw, 3.6, 3.4);
                vec3 tt = (mix(vec3(0.), room, step(0., dl))-o)/(dl+sign(dl)*1e-4);
                tt.z = room.z/dl.z;
                float t = min(tt.x, min(tt.y, tt.z));
                vec3 hp = o+dl*t;
                vec3 wall = mix(vec3(.62, .52, .40), vec3(.42, .50, .52), step(.55, r2))
                    *(t==tt.y?(dl.y>0.?1.15:.4):1.);
                wall *= t==tt.z?.8+.35*step(.5, vn(hp.xy*1.7+id*3.)):1.;
                vec3 lp = vec3(cw*.5, 3., 1.7)-hp;
                float fall = 1.5/(1.+dot(lp, lp)*.42);
                float on = step(r1, vS.w*mix(.12, 1., uNight));
                float shade = step(.62, r3);
                float drop = mix(.25, .95, r2);
                float bl = max(shade*step(1.-drop, (f.y-.2)/.58), step(.45, r2)
                    *step(abs(abs(f.x-.5)-.235), .055));
                vec3 warm = mix(vec3(1., .62, .28), mix(vec3(1., .80, .56), vec3(.72, .86, 1.),
                    step(.8, r3)), step(.5, r2));
                vec3 inside = wall*mix(uAmb*.10, warm*fall*.62*uNight+warm*fall*.10, on);
                vec3 cloth = lin(vec3(.80, .76, .68))*(.75+.25*step(.5, fract(f.y*34.)))
                    *mix(uAmb*.5, warm*(.10+.34*uNight), on);
                inside = mix(inside, cloth, bl);
                em += win*pane*inside;
                alb = mix(alb, frame, win);
                alb *= 1.-win*pane;
                ks = mix(ks, .6, win*pane);
                sh = mix(sh, 120., win*pane);
                float wob = vn(vec2(u, v)*1.6+id*7.)-.5;
                N = normalize(mix(N, n+T*wob*.035+vec3(0., (r1-.5)*.05, 0.), win));
                float fr = .07+.93*pow(1.-max(dot(V, n), 0.), 4.);
                vec3 R = reflect(-V, N);
                R.y = abs(R.y);
                float cover = smoothstep(.0, .5, R.y+.12);
                refl = sky(R)*fr*win*pane*mix(.35, 1., cover);
                // depth of the reveal
                ao *= mix(1., .35+.65*smoothstep(0., .13,
                    min(min(f.x-.24, .76-f.x), (.78-f.y)*1.6)), win);
              }
              if(!X) {
                float led = step(.22, f.x)*step(f.x, .78)*step(.155, f.y)*step(f.y, .2)*top;
                alb = mix(alb, lin(vec3(.85, .88, .92)), led);
              }
              // drips under the sill
              else alb *= 1.-.35*smoothstep(.13, .0, f.y)*step(.24, f.x)*step(f.x, .76)*top;
            }
            else {
              float q = u/4.4, f = fract(q), id = floor(q), fw = fwidth(q);
              float gl = smoothstep(.07, .07+fw, f)*smoothstep(.93, .93-fw, f)*step(.6, v)
                  *step(v, 3.7);
              float r = h21(vec2(id, vS.x)), shut = step(.52, r);
              alb = mix(lin(vec3(.17, .16, .155)), lin(vec3(.30, .27, .24)), step(.5, vS.y))
                  *(.7+.5*gr);
              if(shut>.5) {
                float sl = fract(v*7.);
                vec3 m = lin(vec3(.44, .46, .47))*(.55+.6*gr);
                float tag = smoothstep(.50, .53, fbm(vec2(u*1.1, v*1.5)+vS.x))*step(v, 2.6)
                    *step(.7, h21(vec2(id, 3.)));
                m = mix(m, lin(mix(vec3(.62, .18, .14), vec3(.16, .32, .52),
                    step(.5, h21(vec2(id, 8.))))), tag*.8);
                alb = mix(alb, m, gl);
                N = normalize(mix(N, normalize(n+vec3(0., (sl-.5)*1.1, 0.)), gl
                    *smoothstep(40., 10., D)));
                ks = mix(ks, .3, gl);
                sh = mix(sh, 26., gl);
              }
              else {
                float mu = smoothstep(.0, .008+fw, abs(f-.36))*smoothstep(.0, .008+fw, abs(f-.64))
                    *smoothstep(0., .05, abs(v-2.9));
                gl *= mu;
                float on = step(.72, h21(vec2(id, vS.x+2.)));
                vec3 rd = -V;
                float dz = max(dot(rd, -n), .05);
                vec2 hp = vec2(f*4.4, v)+vec2(dot(rd, T), rd.y)/dz*1.6;
                float goods = vn(hp*vec2(2.2, 1.4))*.6+vn(hp*5.)*.4;
                float shelf = step(.12, fract(hp.y*1.3));
                vec3 inside = lin(vec3(.52, .42, .32))*(.25+goods*shelf)
                    *mix(uAmb*.12, vec3(1., .60, .27)*(.28+uNight), on);
                em += gl*inside;
                alb *= 1.-gl;
                ks = mix(ks, .6, gl);
                sh = mix(sh, 90., gl);
                float fr = .06+.94*pow(1.-max(dot(V, n), 0.), 4.);
                vec3 R = reflect(-V, n);
                R.y = abs(R.y);
                refl = sky(R)*fr*gl*.45;
              }
              float drift = smoothstep(.95, .15, v+fbm(vec2(u*1.1, 1.))*.9);
              alb = mix(alb, lin(vec3(.86, .89, .93)), drift);
              em *= 1.-drift;
              refl *= 1.-drift;
              ks = mix(ks, .03, drift);
            }
            vec3 c = phong(alb, N, vW, ks, sh, ao)+em+refl;
            gl_FragColor = vec4(finish(c, vW), 1.);
          }
        `,
      ),
      B,
    ),
  );

  /* painted metal and stone with snow settled on top. aSeed.rgb = colour, a = snow */
  const snowy = mat(
    U,
    INST_VS,
    /* glsl */ `
      varying vec3 vW, vN, vP;
      flat varying vec4 vS;
      void main() {
        vec3 n = normalize(gl_FrontFacing?vN:-vN);
        float g = fbm(vW.xy*3.+vW.z*2.);
        float s = smoothstep(.3, .65, n.y+(vn(vW.xz*4.+vW.y)-.5)*.35)*vS.a;
        vec3 alb = mix(lin(vS.rgb)*(.65+.6*g), lin(vec3(.90, .93, .97)), s);
        float ao = mix(.5, 1., smoothstep(0., 16., vW.y));
        gl_FragColor = vec4(finish(phong(alb, n, vW, mix(.16, .03, s), mix(28., 8., s), ao), vW),
            1.);
      }
    `,
    { side: THREE.DoubleSide },
  );
  const box = new THREE.BoxGeometry(1, 1, 1);
  scene.add(instanced(box, snowy, [...trim, ...ac, ...awn, ...esc]));

  /* water towers */
  scene.add(
    instanced(
      new THREE.CylinderGeometry(1.7, 1.8, 3.6, 18),
      snowy,
      roof.map(p => ({ p: [p[0], p[1] + 4.6, p[2]], a: [0.36, 0.26, 0.19, 1] })),
    ),
  );
  scene.add(
    instanced(
      new THREE.ConeGeometry(1.95, 1.3, 18),
      snowy,
      roof.map(p => ({ p: [p[0], p[1] + 7.05, p[2]], a: [0.25, 0.24, 0.23, 1] })),
    ),
  );

  /* parked cars */
  const kinds = [[], []],
    wheels = [],
    hubs = [],
    blobs = [],
    cols = [
      [0.86, 0.58, 0.08],
      [0.14, 0.17, 0.21],
      [0.45, 0.08, 0.07],
      [0.55, 0.57, 0.58],
      [0.86, 0.58, 0.08],
      [0.06, 0.065, 0.07],
      [0.74, 0.75, 0.74],
      [0.1, 0.2, 0.34],
    ];
  for (let z = 12; z > -330; z -= rr(5.9, 11))
    for (const s of [-1, 1])
      if (rnd() < 0.76) {
        const ci = Math.floor(rnd() * cols.length),
          suv = ci !== 0 && ci !== 4 && rnd() < 0.42 ? 1 : 0;
        const ry = rr(-0.06, 0.06) + (rnd() < 0.08 ? rr(-0.4, 0.4) : 0) + (s > 0 ? 0 : Math.PI),
          x = s * rr(5.0, 5.35),
          zz = z + rr(-0.8, 0.8);
        kinds[suv].push({ p: [x, 0.05, zz], r: [0, ry + Math.PI / 2, 0], a: [...cols[ci], rnd()] });
        blobs.push({ p: [x, 0.13, zz], r: [0, ry, 0], s: [2.5, 1, 5.3] });
        for (const a of [-1, 1])
          for (const b of [-1.42, 1.42]) {
            const c = Math.cos(ry),
              n = Math.sin(ry),
              at = q => [x + a * q * c + b * n, 0.37, zz - a * q * n + b * c];
            wheels.push({ p: at(0.79), r: [0, ry, Math.PI / 2], a: [0.055, 0.055, 0.06, 0.5] });
            hubs.push({ p: at(0.905), r: [0, ry, Math.PI / 2], a: [0.55, 0.56, 0.57, 0] });
          }
      }
  const paint = suv =>
    mat(
      U,
      INST_VS,
      /* glsl */ `
        varying vec3 vW, vN, vP;
        flat varying vec4 vS;
        void main() {
          vec3 n = normalize(vN), P = vP;
          float belt=${suv ? '1.14' : '1.03'}, roof=${suv ? '1.68' : '1.40'};
          bool side = abs(P.z)>.62-(P.y-1.)*.12&&n.y<.62;
          float D = distance(vW, uCam);
          vec3 V = normalize(uCam-vW);
          vec3 col = lin(vS.rgb)*(.9+.12*vn(P.xy*2.));
          float ks = .55, sh = 70., gl = 0.;
          float fr=${suv ? '(1.12-(P.y-1.14)*.85)' : '(1.18-(P.y-1.)*1.45)'},
              bk=${suv ? '(-1.98+(P.y-1.14)*.35)' : '(-1.38+(P.y-1.)*1.5)'};
          bool cab = P.y>belt&&P.y<roof;
          if(cab&&P.x<fr&&P.x>bk) {
            gl = side?step(.055, abs(P.x-.02))*step(P.x, fr-.10)*step(bk+.10, P.x)
                *step(belt+.03, P.y)*step(P.y, roof-.05)${suv ? '*step(.05,abs(P.x+1.05))' : ''}:0.;
          }
          if(cab&&!side&&(P.x>fr-.32||P.x<bk+.32)&&n.y<.93)gl = 1.;
          if(side&&P.y<belt) {
            float dl = min(abs(P.x-.02), min(abs(P.x-1.02), abs(P.x+.98)));
            col *= mix(.35, 1., smoothstep(.006, .016, dl));
            col = mix(col, vec3(.4), step(abs(P.y-.86), .018)*step(abs(P.x-.4), .10)*.6);
          }
          float ar = min(length(P.xy-vec2(1.42, .32)), length(P.xy-vec2(-1.42, .32)));
          float arch = side?smoothstep(.47, .45, ar):0.;
          float trim = step(P.y, .44);
          col = mix(col, vec3(.018), max(arch, trim*.8));
          ks = mix(ks, .05, max(arch, trim));
          float hl = step(2.12, P.x)*step(.60, P.y)*step(P.y, .80)*step(.42, abs(P.z)),
              tl = step(P.x, -2.18)*step(.68, P.y)*step(P.y, .9)*step(.44, abs(P.z));
          col = mix(col, vec3(.62, .65, .68), hl);
          col = mix(col, vec3(.42, .012, .012), tl);
          col = mix(col, vec3(.02), step(2.18, P.x)*step(.46, P.y)*step(P.y, .62)
              *step(abs(P.z), .42));
          float edge = (vn(P.xz*3.1+vS.a*30.)-.5)*.34+(vn(P.xz*9.)-.5)*.12;
          float up = n.y+edge;
          float s = smoothstep(.36, .56, up)*(1.-gl*.45);
          // drift on the glass
          s = max(s, gl*smoothstep(.10, .0, P.y-belt+edge*.25)*step(.2, n.y));
          col = mix(col, vec3(.012, .016, .019), gl*(1.-s));
          ks = mix(ks, .8, gl);
          sh = mix(sh, 140., gl);
          float dirt = smoothstep(.85, .3, P.y+vn(P.xy*4.)*.25);
          col = mix(col, lin(vec3(.50, .48, .46)), dirt*.45*(1.-arch));
          ks *= 1.-dirt*.6;
          vec3 alb = mix(col, lin(vec3(.92, .945, .975))*(.9+.12*vn(P.xz*5.)), s);
          ks = mix(ks, .03, s);
          sh = mix(sh, 8., s);
          vec3 N = s>.01?bumpN(n, vW, s*.05+vn(P.xz*7.)*.012*s, smoothstep(30., 4., D)):n;
          vec3 c = phong(alb, N, vW, ks, sh, mix(.45, 1., smoothstep(.1, 1.1, P.y)));
          vec3 R = reflect(-V, N);
          float f = .04+.96*pow(1.-max(dot(V, N), 0.), 5.);
          R.y = abs(R.y);
          c += sky(R)*f*(1.-s)*(1.-max(arch, trim))*(1.-dirt*.7)
              *mix(.35, .9, smoothstep(0., .6, R.y))*.8;
          gl_FragColor = vec4(finish(c, vW), 1.);
        }
      `,
    );
  kinds.forEach((k, i) => scene.add(instanced(carGeometry(i), paint(i), k)));
  scene.add(instanced(new THREE.CylinderGeometry(0.35, 0.35, 0.23, 22), snowy, wheels));
  scene.add(instanced(new THREE.CylinderGeometry(0.2, 0.22, 0.03, 10), snowy, hubs, false));
  const blob = instanced(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      uniforms: U,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      vertexShader: `
        varying vec2 vQ;
        varying vec3 vW;
        void main() {
          vQ = position.xz*2.;
          vec4 w = instanceMatrix*vec4(position, 1.);
          vW = w.xyz;
          gl_Position = projectionMatrix*viewMatrix*w;
        }
      `,
      fragmentShader:
        COMMON +
        `
          varying vec2 vQ;
          varying vec3 vW;
          void main() {
            vec2 q = max(abs(vQ)-vec2(.45, .68), 0.)/vec2(.55, .32);
            float a = smoothstep(1., 0., length(q));
            gl_FragColor = vec4(0., .004, .01, a*.62*(1.-uWhite)
                *exp(-pow(distance(vW, uCam)*uFogD, 1.5)));
          }
        `,
    }),
    blobs,
    false,
  );
  blob.renderOrder = 1;
  scene.add(blob);

  /* bare street trees, bins, hydrants, rubbish bags */
  const bark = [0.23, 0.19, 0.165, 1],
    T = [[], []];
  for (let z = 4; z > -330; z -= rr(9, 17))
    for (const s of [-1, 1])
      if (rnd() < 0.72)
        T[rnd() < 0.5 ? 0 : 1].push({
          p: [s * 8.1, 0.05, z + rr(-2, 2)],
          r: [0, rnd() * 6.28, 0],
          s: Array(3).fill(rr(0.8, 1.12)),
          a: bark,
        });
  T.forEach(t => scene.add(instanced(treeGeometry(), snowy, t)));
  const bags = [],
    hyd = [];
  for (let z = 14; z > -330; z -= rr(7, 15)) {
    const s = rnd() < 0.5 ? -1 : 1;
    for (let k = 0; k < 2 + rnd() * 4; k++)
      bags.push({
        p: [s * rr(7.5, 8.3), rr(0.3, 0.55), z + rr(-0.9, 0.9)],
        s: [rr(0.3, 0.46), rr(0.26, 0.4), rr(0.3, 0.46)],
        r: [rr(-0.4, 0.4), rnd() * 6, 0],
        a: rnd() < 0.8 ? [0.05, 0.055, 0.06, 0.9] : [0.75, 0.77, 0.78, 0.9],
      });
  }
  for (let z = -9; z > -330; z -= 47)
    hyd.push(
      { p: [7.75, 0.5, z], a: [0.5, 0.1, 0.07, 1] },
      { p: [-7.8, 0.5, z - 22], a: [0.5, 0.1, 0.07, 1] },
    );
  const lump = new THREE.IcosahedronGeometry(1, 2);
  lump.deleteAttribute('uv');
  scene.add(instanced(lump, snowy, bags));
  scene.add(instanced(new THREE.CapsuleGeometry(0.16, 0.5, 4, 12), snowy, hyd));

  /* lamps, signals, festoon cables */
  const posts = [],
    glows = [],
    bulbs = [],
    steel = [0.17, 0.19, 0.19, 1];
  for (let k = -1; k < 9; k++)
    for (const s of [-1, 1]) {
      const z = -40 * k - (s > 0 ? 20 : 0);
      posts.push(
        { p: [s * 7.4, 3, z], s: [0.15, 6, 0.15], a: steel },
        { p: [s * 7.4, 0.4, z], s: [0.34, 0.8, 0.34], a: steel },
        { p: [s * 6.5, 5.97, z], s: [2, 0.09, 0.09], a: steel },
        { p: [s * 5.5, 5.9, z], s: [0.78, 0.14, 0.32], a: steel },
      );
      glows.push([s * 5.4, 5.76, z, 1, 0.7, 0.4, 1.9]);
    }
  for (const z of [-21, -101, -181, -261]) {
    posts.push(
      { p: [7.7, 3.4, z], s: [0.2, 6.8, 0.2], a: steel },
      { p: [4, 6.7, z], s: [7.4, 0.12, 0.12], a: steel },
    );
    for (const x of [0.6, 3.4]) {
      posts.push({ p: [x, 6.0, z], s: [0.36, 1.05, 0.3], a: [0.72, 0.5, 0.07, 1] });
      for (const q of [0.33, 0, -0.33])
        posts.push({ p: [x, 6 + q + 0.13, z + 0.22], s: [0.3, 0.03, 0.2], a: [0.1, 0.1, 0.1, 1] });
      glows.push([x, 6.33, z + 0.2, 1, 0.1, 0.05, -0.75]);
    }
  }
  for (let z = 6; z > -320; z -= 27)
    for (let i = 0; i <= 34; i++) {
      const t = i / 34,
        x = -10.4 + 20.8 * t,
        sag = q => 9.2 - Math.sin(q * Math.PI) * 1.5,
        y = sag(t),
        zz = z - t * 5;
      if (i < 34) {
        const y2 = sag((i + 1) / 34);
        posts.push({
          p: [x + 0.306, (y + y2) / 2 + 0.07, zz - 0.07],
          s: [0.64, 0.018, 0.018],
          r: [0, 0.24, Math.atan2(y2 - y, 0.612)],
          a: [0.05, 0.05, 0.05, 0],
        });
      }
      if (rnd() < 0.85) bulbs.push([x, y, zz, 1, 0.66, 0.34, 0.24]);
    }
  scene.add(instanced(box, snowy, posts));

  const G = [...glows, ...bulbs],
    gg = new THREE.BufferGeometry();
  gg.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      G.flatMap(a => a.slice(0, 3)),
      3,
    ),
  );
  gg.setAttribute(
    'aC',
    new THREE.Float32BufferAttribute(
      G.flatMap(a => a.slice(3)),
      4,
    ),
  );
  // a negative size marks lights that burn by day as well
  const gp = new THREE.Points(
    gg,
    mat(
      U,
      `
        attribute vec4 aC;
        varying vec3 vC, vW;
        varying float vK;
        uniform float uPx, uNight;
        void main() {
          vC = aC.rgb;
          vK = aC.a<0.?mix(.6, 1., uNight):smoothstep(.1, .8, uNight);
          vW = position;
          vec4 m = viewMatrix*vec4(position, 1.);
          gl_PointSize = min(abs(aC.a)*uPx/-m.z*1.8, 520.);
          gl_Position = projectionMatrix*m;
        }
      `,
      `
        varying vec3 vC, vW;
        varying float vK;
        void main() {
          float r = length(gl_PointCoord-.5)*2.;
          float a = exp(-r*r*6.5)*.42+exp(-r*r*36.)*.35+exp(-r*r*130.)*1.2;
          a *= smoothstep(1., .6, r)*vK;
          float d = distance(vW, uCam);
          a *= exp(-pow(d*uFogD*.7, 1.5))*(1.-uWhite);
          gl_FragColor = vec4(vC*a+pow(a, 3.)*.35, 1.);
        }
      `,
      { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending },
    ),
  );
  gp.frustumCulled = false;
  gp.renderOrder = 2;
  scene.add(gp);

  /* steam from the manholes */
  const st = [],
    sg = new THREE.BufferGeometry();
  for (const [x, z] of [
    [-2.4, 2],
    [2.8, -58],
    [-3, -99],
    [2.6, -138],
    [-2.8, -182],
    [3, -221],
    [-2.6, -262],
  ])
    for (let i = 0; i < 16; i++) st.push(x, z, i / 16, rnd());
  sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array((st.length / 4) * 3), 3));
  sg.setAttribute('aS', new THREE.Float32BufferAttribute(st, 4));
  const sp = new THREE.Points(
    sg,
    mat(
      U,
      `
        attribute vec4 aS;
        uniform float uTime, uPx;
        varying float vA, vR;
        varying vec3 vW;
        void main() {
          float t = fract(aS.z+uTime*.08);
          vW = vec3(aS.x+t*t*1.8+sin(aS.w*9.+t*4.)*.35*t, .2+t*4.8, aS.y+sin(aS.w*20.)*.5*t);
          vA = smoothstep(0., .15, t)*(1.-t)*(1.-t);
          vR = aS.w*40.;
          vec4 m = viewMatrix*vec4(vW, 1.);
          gl_PointSize = min((.8+t*3.4)*uPx/-m.z, 480.);
          gl_Position = projectionMatrix*m;
          vA *= smoothstep(2., 7., -m.z);
        }
      `,
      `
        varying float vA, vR;
        varying vec3 vW;
        void main() {
          vec2 q = gl_PointCoord-.5;
          float r = length(q)*2.;
          float a = smoothstep(1., 0., r)*(.35+1.1*fbm(gl_PointCoord*2.6+vR));
          a *= vA*.3;
          if(a<.004)discard;
          gl_FragColor = vec4(finish(phong(vec3(.62), vec3(0, 1, 0), vW, 0., 1., 1.), vW), a);
        }
      `,
      { transparent: true, depthWrite: false },
    ),
  );
  sp.frustumCulled = false;
  sp.renderOrder = 2;
  scene.add(sp);

  /* falling snow: a box of flakes that wraps around the camera */
  const N = small ? 3500 : 9000,
    sn = new Float32Array(N * 3),
    ss = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    sn.set([rnd() * 36, rnd() * 20, rnd() * 44], i * 3);
    ss[i] = rnd();
  }
  const fg = new THREE.BufferGeometry();
  fg.setAttribute('position', new THREE.BufferAttribute(sn, 3));
  fg.setAttribute('aR', new THREE.BufferAttribute(ss, 1));
  const fl = new THREE.Points(
    fg,
    mat(
      U,
      `
        attribute float aR;
        uniform float uPx, uTime, uWhite;
        uniform vec3 uCam;
        varying float vA;
        varying vec3 vW;
        void main() {
          vec3 B = vec3(36., 20., 44.);
          vec3 q = position;
          q.y -= uTime*(1.+aR*1.1);
          q.x += uTime*.55+sin(uTime*.7+aR*40.)*.5;
          q.z += sin(uTime*.5+aR*70.)*.4;
          vec3 o = uCam-vec3(18., 8., 36.);
          q = mod(q-o, B)+o;
          vW = q;
          vec4 m = viewMatrix*vec4(q, 1.);
          float d = -m.z;
          gl_PointSize = clamp((.022+.034*aR)*uPx/d, 1., 26.);
          vA = smoothstep(.3, 1.6, d)*(1.-smoothstep(24., 38., d))
              *mix(.8, 1., uWhite)/(1.+max(gl_PointSize-7., 0.)*.12);
          gl_Position = projectionMatrix*m;
        }
      `,
      `
        varying float vA;
        varying vec3 vW;
        void main() {
          float r = length(gl_PointCoord-.5)*2.;
          float a = smoothstep(1., .25, r)*vA;
          if(a<.01)discard;
          vec3 V = normalize(vW-uCam);
          vec3 c = uAmb*1.5+uSunCol*(.16+.5*pow(max(dot(V, uSunDir), 0.), 6.));
          for(int i = 0;i<2;i++) {
            float sd = i==0?-1.:1., off = i==0?0.:20.;
            vec3 l = vec3(sd*5.4, 5.7, floor((vW.z+off)/40.+.5)*40.-off)-vW;
            c += vec3(1., .62, .3)*uNight*9./(2.+dot(l, l));
          }
          vec3 e = uE-vW;
          c += vec3(1., .4, .08)*uEi*2.4/(3.+dot(e, e));
          gl_FragColor = vec4(finish(c+.05, uCam+V*.5), a);
        }
      `,
      { transparent: true, depthWrite: false },
    ),
  );
  fl.frustumCulled = false;
  fl.renderOrder = 5;
  scene.add(fl);

  return sun;
}

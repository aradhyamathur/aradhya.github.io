import * as THREE from 'three';
import { buildEchoes } from './echoes.js';
import { buildStreet } from './street.js';
import { buildClouds } from './clouds.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;

const root = document.documentElement;
const dossier = root.dataset.theme === 'dossier'; // the second look: floating platforms in cloud
const stops = $$('.stop'); // intro + one per project
const plates = stops.map(s => $('.plate', s));
const routeLinks = $$('.route a');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let paused = reduced.matches;

/* ---------- scroll model: every stop has a progress p from 0 to 1 ---------- */
let metrics = [];
function measure() {
  metrics = stops.map(s => {
    const top = s.getBoundingClientRect().top + scrollY;
    return { top, len: Math.max(1, s.offsetHeight - innerHeight) };
  });
}
const progress = (i, y) => (y - metrics[i].top) / metrics[i].len;

// Previews often run in an about:srcdoc frame, where changing the address throws.
function setHash(hash) {
  try {
    history.replaceState(null, '', hash);
  } catch {
    /* the scroll still happened */
  }
}

function goTo(i) {
  const m = metrics[i];
  scrollTo({
    top: i === 0 ? 0 : m.top + m.len * 0.5,
    behavior: reduced.matches ? 'auto' : 'smooth',
  });
}
$$('a[data-stop]').forEach(a =>
  a.addEventListener('click', e => {
    const i = stops.findIndex(s => '#' + s.id === a.getAttribute('href'));
    if (i < 0 || !root.classList.contains('live')) return;
    e.preventDefault();
    goTo(i);
    setHash(a.getAttribute('href'));
  }),
);
// ordinary in-page links; handled here too so they also work inside a sandboxed frame
$$('a[href^="#"]:not([data-stop])').forEach(a =>
  a.addEventListener('click', e => {
    const el = $(a.getAttribute('href'));
    if (!el) return;
    e.preventDefault();
    el.scrollIntoView({ behavior: 'auto', block: 'start' });
    el.tabIndex = -1;
    el.focus({ preventScroll: true });
    setHash(a.getAttribute('href'));
  }),
);
stops.forEach((s, i) =>
  s.addEventListener('focusin', () => {
    const p = progress(i, scrollY);
    if (i && root.classList.contains('live') && (p < 0.25 || p > 0.75)) goTo(i);
  }),
);

/* ---------- headings that type themselves on (dossier only) ---------- */
const type = [];
if (dossier)
  stops.forEach((s, k) => {
    if (!k) return;
    const h = $('h2', s),
      t = h.textContent;
    h.setAttribute('aria-label', t);
    h.textContent = '';
    type[k] = t
      .split(' ')
      .map(w => {
        const b = document.createElement('span');
        b.className = 'w';
        b.setAttribute('aria-hidden', 'true');
        const l = [...w].map(c => {
          const e = document.createElement('i');
          e.textContent = c;
          b.append(e);
          return e;
        });
        h.append(b, ' ');
        return l;
      })
      .flat();
  });
function typeTo(k, v) {
  const L = type[k],
    n = Math.round(v * L.length);
  if (L.n === n) return;
  L.n = n;
  L.forEach((e, i) => {
    e.className = i < n ? (i === n - 1 && n < L.length ? 'on cur' : 'on') : '';
  });
}

/* ---------- copy BibTeX ---------- */
$$('.copy').forEach(b =>
  b.addEventListener('click', async () => {
    const pre = b.parentElement.querySelector('pre');
    try {
      await navigator.clipboard.writeText(pre.textContent);
      b.textContent = 'Copied';
    } catch {
      getSelection().selectAllChildren(pre);
      b.textContent = 'Selected, press Ctrl+C';
    }
    setTimeout(() => (b.textContent = 'Copy BibTeX'), 1800);
  }),
);

/* ---------- 3D ---------- */
let renderer;
try {
  renderer = new THREE.WebGLRenderer({
    canvas: $('#scene'),
    antialias: true,
    powerPreference: 'high-performance',
  });
} catch {
  /* the page still reads as a normal document */
}

if (renderer) start();

function start() {
  root.classList.add('live');
  const small = Math.min(innerWidth, innerHeight) < 600;
  let dpr = Math.min(devicePixelRatio || 1, small ? 1.5 : 1.75);
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // shaders write display colour directly
  THREE.ColorManagement.enabled = false;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 400);
  const U = {
    uTime: { value: 0 },
    uFogD: { value: 0.01 },
    uWhite: { value: 0 },
    uPaper: {
      value: new THREE.Vector3(...(dossier ? [0.796, 0.808, 0.757] : [0.902, 0.925, 0.945])),
    },
    uE: { value: new THREE.Vector3() },
    uEi: { value: 0 },
    uPx: { value: 1 },
    uCam: { value: new THREE.Vector3() },
  };
  const world = (dossier ? buildClouds : buildStreet)(scene, U, small);
  const echoes = buildEchoes(scene, U, small ? 8000 : 16000, root.dataset.theme);
  const GAP = 40,
    zOf = i => -GAP * i; // stop i stands at z = -40 i

  function resize() {
    renderer.setPixelRatio(dpr);
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.fov = camera.aspect < 0.8 ? 64 : 48;
    U.uPx.value = (innerHeight * dpr) / (2 * Math.tan((camera.fov * Math.PI) / 360));
    measure();
    dirty = true;
  }

  const mouse = { x: 0, y: 0, sx: 0, sy: 0 };
  addEventListener(
    'pointermove',
    e => {
      if (e.pointerType === 'touch') return;
      mouse.x = e.clientX / innerWidth - 0.5;
      mouse.y = e.clientY / innerHeight - 0.5;
    },
    { passive: true },
  );

  const pos = new THREE.Vector3(),
    look = new THREE.Vector3(),
    ahead = new THREE.Vector3(),
    tgt = new THREE.Vector3();
  let shown = -1,
    active = -1,
    dirty = true;

  function frame(y, dt) {
    // which stop are we in?
    let i = 0;
    for (let k = 0; k < stops.length; k++) if (y >= metrics[k].top) i = k;
    let p = clamp(progress(i, y));
    if (reduced.matches) p = i ? 0.5 : 0; // cut between stops, no travel
    const side = stops[i].dataset.side === 'left' ? -1 : 1; // side the plate sits on
    const wide = innerWidth > 820;
    const last = stops.length - 1;

    let focus = 0;
    if (i === 0) {
      pos.set(
        lerp(-2.2, 0, smooth(0, 1, p)),
        lerp(1.75, 2.1, p),
        lerp(20, -16, p * p * 0.6 + p * 0.4),
      );
      look.set(lerp(1.5, 0, p), lerp(4.6, 2.4, p), pos.z - 24);
    } else {
      const zc = zOf(i),
        e = echoes[i - 1];
      // approach, slow orbit, then straight through the dissolving points
      const inn = smooth(0, 0.32, p),
        out = smooth(0.7, 1, p);
      const d = lerp(lerp(24, 9.4, inn), 8.2, smooth(0.3, 0.7, p));
      const a = lerp(-0.42, 0.42, smooth(0.12, 0.86, p)) * -side * smooth(0.02, 0.3, p) * (1 - out);
      pos.set(Math.sin(a) * d, lerp(2.1, 2.35, inn), zc + Math.cos(a) * d);
      pos.z = lerp(pos.z, zc - 16, out * out);
      pos.x *= 1 - out;
      focus = inn * (1 - smooth(0.66, 0.9, p));
      tgt.set(0, e.focusY, zc);
      ahead.set(0, 2.4, pos.z - 24);
      look.lerpVectors(ahead, tgt, focus);
    }
    if (dossier) {
      // stand back and look down, as at a model
      const near = i ? smooth(0, 0.32, p) * (1 - smooth(0.7, 1, p)) : 0;
      pos.y += 1.5 + near * 1.2;
      pos.z += near * 2.3;
      look.y += lerp(1.2, -0.45, focus);
      if (!i) {
        pos.x = look.x = 0;
        look.y = lerp(innerWidth > 820 ? -2.4 : -2.8, look.y, smooth(0.1, 0.8, p));
      } // the light ring sits above the title
    }
    mouse.sx += (mouse.x - mouse.sx) * Math.min(1, dt * 4);
    mouse.sy += (mouse.y - mouse.sy) * Math.min(1, dt * 4);
    if (!paused) {
      pos.x += mouse.sx * 0.9;
      pos.y -= mouse.sy * 0.5;
    }
    camera.position.copy(pos);
    camera.lookAt(look);
    if (!paused) camera.rotation.z += Math.sin(U.uTime.value * 0.5) * 0.0025;
    // slide the picture away from the plate
    const W = innerWidth,
      H = innerHeight;
    const ox = wide ? side * W * 0.2 * focus : 0,
      oy = wide ? 0 : H * 0.23 * focus;
    camera.setViewOffset(W, H, ox, oy, W, H);
    U.uCam.value.copy(camera.position);

    // echoes: snow gathers, holds, morphs, blows apart
    let glow = 0;
    echoes.forEach((e, k) => {
      const q = reduced.matches ? (k === i - 1 ? 0.5 : -1) : progress(k + 1, y);
      const on = q > -0.12 && q < 1.02;
      e.group.visible = on;
      if (!on) return;
      const r = smooth(-0.05, 0.3, q) * (1 - smooth(0.7, 0.97, q));
      const m = reduced.matches ? 1 : smooth(0.36, 0.6, q);
      e.update(r, m, U.uTime.value);
      if (r > glow) {
        glow = r;
        U.uE.value.set(0, e.focusY, zOf(k + 1));
      }
    });
    U.uEi.value = glow;

    // whiteout at the end of the avenue
    const w = smooth(0.74, 1, i === last ? progress(last, y) : 0);
    U.uWhite.value = w;

    // afternoon at the first stop, sunset by the third, night from the fifth
    world.setTime(clamp((i + p) / stops.length));
    root.style.setProperty('--night', U.uNight.value.toFixed(2));

    // plates travel through depth with the camera
    stops.forEach((s, k) => {
      const q = progress(k, y),
        pl = plates[k];
      if (q < -0.2 || q > 1.2) {
        if (pl.dataset.on !== '0') {
          pl.dataset.on = '0';
          pl.style.opacity = 0;
          pl.style.pointerEvents = 'none';
          pl.style.transform = 'none';
        }
        return;
      }
      const sd = s.dataset.side === 'left' ? -1 : 1;
      let o, z, ry, x;
      if (k === 0) {
        const u = smooth(0.12, 0.6, q);
        o = 1 - smooth(0.2, 0.55, q);
        z = u * 420;
        ry = 0;
        x = 0;
      } else {
        const inn = smooth(0.12, 0.36, q),
          out = smooth(0.68, 0.88, q);
        o = smooth(0.14, 0.3, q) * (1 - smooth(0.7, 0.84, q));
        z = lerp(-1100, 0, inn) + out * 620;
        ry = wide ? sd * (lerp(-58, -7, inn) - out * 50) : 0;
        x = sd * out * 160 * (wide ? 1 : 0);
      }
      if (reduced.matches) {
        o = k === i ? 1 : 0;
        z = ry = x = 0;
      }
      pl.dataset.on = '1';
      pl.style.opacity = o.toFixed(3);
      if (type[k]) typeTo(k, reduced.matches ? 1 : k ? smooth(0.24, 0.42, q) : 1);
      pl.style.transform = `translate3d(${x.toFixed(1)}px,0,${z.toFixed(1)}px) rotateY(${ry.toFixed(2)}deg)`;
      pl.style.pointerEvents = o > 0.6 ? 'auto' : 'none';
    });
    const end = metrics[last].top + metrics[last].len;
    const inWalk = y < end && w < 0.45;
    if (i !== active || inWalk !== shown) {
      active = i;
      shown = inWalk;
      routeLinks.forEach((a, k) =>
        k === i && inWalk
          ? a.setAttribute('aria-current', 'step')
          : a.removeAttribute('aria-current'),
      );
      root.classList.toggle('past', !inWalk);
    }
    if (y < end + innerHeight) {
      camera.updateMatrixWorld();
      world.castShadows(renderer, camera);
      renderer.render(scene, camera);
    }
  }

  let ySm = scrollY,
    prev = 0,
    slow = 0,
    raf = 0;
  function loop(t) {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.1, (t - prev) / 1000 || 0.016);
    prev = t;
    const target = scrollY;
    const before = ySm;
    if (Math.abs(target - ySm) > innerHeight * 6 || reduced.matches) ySm = target;
    ySm += (target - ySm) * (1 - Math.exp(-dt * 9));
    if (Math.abs(target - ySm) < 0.3) ySm = target;
    if (!paused) U.uTime.value += dt;
    else if (ySm === before && !dirty) return;
    dirty = false;
    frame(ySm, dt);
    // drop resolution if the machine is struggling
    slow = dt > 0.03 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 50 && dpr > 0.8) {
      dpr = Math.max(0.8, dpr * 0.8);
      slow = 0;
      resize();
    }
  }
  addEventListener('resize', resize);
  document.fonts?.ready.then(() => {
    measure();
    dirty = true;
  });
  addEventListener('load', () => {
    measure();
    dirty = true;
  });
  reduced.addEventListener('change', () => {
    setPaused(reduced.matches);
    dirty = true;
  });

  const btn = $('#motion');
  btn.hidden = false;
  function setPaused(v) {
    paused = v;
    btn.textContent = (v ? 'Play ' : 'Pause ') + (dossier ? 'motion' : 'snow');
  }
  btn.addEventListener('click', () => setPaused(!paused));
  setPaused(paused);

  resize();
  if (location.hash) {
    const k = stops.findIndex(s => '#' + s.id === location.hash);
    if (k > 0) scrollTo(0, metrics[k].top + metrics[k].len * 0.5);
    ySm = scrollY;
  }
  raf = requestAnimationFrame(loop);
  // handy when taking stills: portfolio.still(stopIndex, progress)
  window.portfolio = {
    still(k, p, time = 12) {
      cancelAnimationFrame(raf);
      measure();
      const y = metrics[k].top + metrics[k].len * p;
      scrollTo(0, y);
      U.uTime.value = time;
      frame(y, 1);
    },
  };
}

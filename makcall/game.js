// 막콜 본편(1단계: 주행 감각). THREE를 주입받아 장면(scene)을 만든다. 렌더러(renderer)는 밖에서.
import { Panel } from './panel.js';
import { createDelivery, won, CRUISE_KMH, MENU_W, MENU_H, WEATHER, BUILDINGS } from './delivery.js';
import { LANES, ROAD_HALF, BIKE_HALF, ALLEY, ALLEY_EDGE, centerX, slope, curvature, newBike, stepBike } from './ride.js';
import { createCity, crossNear, signalAt, STOP_BACK } from './city.js';
import { perks, PAINTS } from './progress.js';

export const ZONES = [
  { key: 'city',   name: '새빛대로',   hour: '18:12', len: 1100, top: [66, 72, 122],   hor: [250, 170, 112], fog: [196, 134, 118], near: 40, far: 330, amb: [1, 0.94, 0.9],    wet: 0.45, rain: 0, lamp: [255, 208, 140], bgm: 'dusk' },
  { key: 'tunnel', name: '긴고개터널', hour: '03:05', len: 900,  top: [24, 16, 14],    hor: [70, 46, 32],    fog: [78, 50, 34],    near: 25, far: 280, amb: [1, 0.92, 0.84],    wet: 0.35, rain: 0, lamp: [255, 176, 72],  bgm: 'night' },
  { key: 'river',  name: '강변길',     hour: '04:19', len: 1200, top: [12, 18, 46],    hor: [86, 104, 158],  fog: [52, 66, 112],   near: 20, far: 270, amb: [0.56, 0.62, 0.84], wet: 1.0,  rain: 1, lamp: [222, 234, 255], bgm: 'night' },
  { key: 'hills',  name: '솔마루길',   hour: '05:54', len: 1200, top: [134, 144, 188], hor: [248, 212, 188], fog: [204, 186, 196], near: 30, far: 300, amb: [0.92, 0.9, 0.96],  wet: 0.6,  rain: 0, lamp: [255, 238, 210], bgm: 'dawn' },
];
const LOOP = ZONES.reduce((a, z) => a + z.len, 0);
export const ALLEY_ZONE = { key: 'alley', name: '아파트', hour: '23:40', len: 1e9, top: [28, 34, 72], hor: [128, 104, 138], fog: [88, 76, 112], near: 26, far: 220, amb: [0.82, 0.82, 0.94], wet: 0.3, rain: 0, lamp: [255, 214, 160], bgm: 'dawn' };
/** n동 입구의 위치(단지 시작부터 m) */
export const dongAt = n => 45 + (n - 101) * 30;
export const BUMPS = [30, 62, 94, 126, 158];
export function zoneAt(s) {
  if (s >= ALLEY - 1000) return { i: ZONES.length, z: ALLEY_ZONE, into: s - ALLEY, left: 1e9 };
  let p = ((s % LOOP) + LOOP) % LOOP;
  for (let i = 0; i < ZONES.length; i++) { if (p < ZONES[i].len) return { i, z: ZONES[i], into: p, left: ZONES[i].len - p }; p -= ZONES[i].len; }
  return { i: 0, z: ZONES[0], into: 0, left: ZONES[0].len };
}

const CHUNK = 48, AHEAD = 8, BEHIND = 1;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (b - a) * t;
const hash = (a, b) => { let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

export function createGame(THREE, font, saved) {
  THREE.ColorManagement.enabled = false;
  const settings = Object.assign({ handling: 'normal', auto: true, shake: true, traffic: 1, pixels: 480 }, saved || {});
  const events = [];
  const emit = e => events.push(e);
  let seed = 4021;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  // ---------- 도형 모으기 ----------
  function builder() {
    const pos = [], col = [];
    const tri = (a, b, c, ca, cb, cc) => {
      pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      for (const k of [ca, cb || ca, cc || ca]) col.push(k[0] / 255, k[1] / 255, k[2] / 255);
    };
    const quad = (p0, p1, p2, p3, c, c1) => { // c1이 있으면 p2,p3 쪽 색
      tri(p0, p1, p2, c, c, c1 || c); tri(p0, p2, p3, c, c1 || c, c1 || c);
    };
    const shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
    const box = (x, y, z, w, h, d, c) => { // x,z는 중심, y는 바닥
      const a = x - w / 2, b = x + w / 2, t = y + h, n = z + d / 2, f = z - d / 2;
      quad([a, y, n], [b, y, n], [b, t, n], [a, t, n], c);
      quad([b, y, f], [a, y, f], [a, t, f], [b, t, f], shade(c, 0.8));
      quad([a, y, f], [a, y, n], [a, t, n], [a, t, f], shade(c, 0.68));
      quad([b, y, n], [b, y, f], [b, t, f], [b, t, n], shade(c, 0.68));
      quad([a, t, n], [b, t, n], [b, t, f], [a, t, f], shade(c, 1.16));
    };
    const geometry = () => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.computeBoundingSphere();
      return g;
    };
    return { tri, quad, box, shade, geometry, count: () => pos.length / 9 };
  }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0, 0, 0);
  scene.fog = new THREE.Fog(0x000000, 30, 300);
  const camera = new THREE.PerspectiveCamera(75, 270 / 480, 0.3, 900);
  camera.rotation.order = 'YXZ';
  scene.add(camera);

  const mat = {
    solid: new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }),
    ground: new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }),
    reflect: new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
  };

  // ---------- 하늘과 먼 풍경 ----------
  const skyT = [0, 0.04, 0.1, 0.2, 0.36, 0.6, 1.0], skyY = [-60, 4, 24, 52, 100, 180, 420];
  const skyGeo = new THREE.CylinderGeometry(420, 420, 1, 24, skyT.length - 1, true);
  {
    const p = skyGeo.attributes.position, rows = skyT.length, per = p.count / rows;
    for (let r = 0; r < rows; r++) for (let i = 0; i < per; i++) p.setY(r * per + i, skyY[rows - 1 - r]);
    skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(p.count * 3), 3));
  }
  const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false, depthWrite: false }));
  sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky);
  function paintSky(top, hor) {
    const c = skyGeo.attributes.color, p = skyGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const t = Math.sqrt(clamp(p.getY(i) / 190, 0, 1));
      c.setXYZ(i, mix(hor[0], top[0], t) / 255, mix(hor[1], top[1], t) / 255, mix(hor[2], top[2], t) / 255);
    }
    c.needsUpdate = true;
  }
  const skyline = (() => {
    const b = builder();
    for (let i = 0; i < 90; i++) {
      const a = i / 90 * Math.PI * 2, r = 360, w = 14 + hash(i, 2) * 16, h = 10 + hash(i, 5) ** 2 * 58;
      b.box(Math.sin(a) * r, -2, -Math.cos(a) * r, w, h, w, [255, 255, 255]);
    }
    const m = new THREE.Mesh(b.geometry(), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false, depthWrite: false }));
    m.renderOrder = -9; m.frustumCulled = false; scene.add(m); return m;
  })();
  const sun = (() => {
    const b = builder();
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * Math.PI * 2, c = (i + 1) / 16 * Math.PI * 2;
      b.tri([0, 0, 0], [Math.cos(a) * 17, Math.sin(a) * 17, 0], [Math.cos(c) * 17, Math.sin(c) * 17, 0], [255, 244, 214]);
    }
    const m = new THREE.Mesh(b.geometry(), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false, depthWrite: false }));
    m.renderOrder = -9.5; m.frustumCulled = false; scene.add(m); return m;
  })();

  // ---------- 번짐(halo) ----------
  const haloTex = (() => {
    const n = 32, d = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const r = Math.hypot(x - 15.5, y - 15.5) / 15.5, v = Math.round(255 * Math.max(0, 1 - r) ** 2), p = (y * n + x) * 4;
      d[p] = d[p + 1] = d[p + 2] = v; d[p + 3] = 255;
    }
    const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat); t.needsUpdate = true; return t;
  })();
  const HALOS = 320;
  const halo = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: haloTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), HALOS);
  halo.frustumCulled = false; halo.renderOrder = 5; scene.add(halo);
  const hm = new THREE.Matrix4(), hv = new THREE.Vector3(), hs = new THREE.Vector3(), hc = new THREE.Color();

  // ---------- 도로 조각(chunk) ----------
  const chunks = new Map();
  let weather = null; // 배달 중 날씨(clear·rain·fog·snow). null이면 구역 기본값
  const city = createCity({ THREE, builder, scene, mat, hash });
  function buildChunk(n) {
    const s0 = n * CHUNK, x0 = centerX(s0), { z } = zoneAt(s0 + CHUNK / 2);
    const snowy = weather === 'snow' && z.key !== 'tunnel';
    const wet = weather === 'rain' && z.key !== 'tunnel' ? 1 : weather === 'clear' ? z.wet * 0.6 : z.wet;
    const snow = (c, k) => (snowy ? c.map(v => v + (228 - v) * k) : c);
    const nearCross = (s, half) => z.key === 'city' && crossNear(s, half) !== null;
    const solid = builder(), ground = builder(), glow = builder(), ref = builder(), lamps = [];
    const P = (s, d, y) => [centerX(s) - x0 + d, y, -(s - s0)];
    const strip = (b, d0, d1, y0, y1, a, c, col, c1) => b.quad(P(a, d0, y0), P(a, d1, y1), P(c, d1, y1), P(c, d0, y0), col, c1);
    const STEP = 4;
    const tun = z.key === 'tunnel';
    const asphalt = snow(tun ? [72, 66, 66] : z.key === 'city' ? [80, 72, 78] : z.key === 'river' ? [58, 62, 78] : [98, 94, 108], 0.2);
    if (z.key === 'alley') return buildAlley(s0, solid, ground, glow, ref, lamps, P, strip, snow, wet);
    for (let a = s0; a < s0 + CHUNK; a += STEP) {
      const c = a + STEP;
      for (let lane = 0; lane < 4; lane++) {
        const d0 = -ROAD_HALF + lane * 3.5, k = 0.93 + hash(a / STEP, lane) * 0.14;
        strip(ground, d0, d0 + 3.5, 0, 0, a, c, solid.shade(asphalt, k));
      }
      strip(ground, -8.2, -ROAD_HALF, 0, 0, a, c, solid.shade(asphalt, 0.85));
      strip(ground, ROAD_HALF, 8.2, 0, 0, a, c, solid.shade(asphalt, 0.85));
    }
    const paint = (d, w, a, c, col) => strip(glow, d - w / 2, d + w / 2, 0.02, 0.02, a, c, col);
    const white = tun ? [190, 180, 164] : z.key === 'river' ? [150, 165, 200] : [196, 190, 188];
    for (let a = s0; a < s0 + CHUNK; a += STEP) {
      paint(-7.12, 0.12, a, a + STEP, [210, 160, 44]); paint(-6.86, 0.12, a, a + STEP, [210, 160, 44]); paint(7.0, 0.16, a, a + STEP, white);
    }
    for (let a = s0; a < s0 + CHUNK; a += 8) if (!nearCross(a + 2, STOP_BACK)) for (const d of [-3.5, 0, 3.5]) paint(d, 0.16, a, a + 3.4, white);
    if (z.key === 'city') for (let k = Math.floor(s0 / 4); k * 4 < s0 + CHUNK; k++) { // 교차로: 가로 도로, 정지선, 횡단보도
      const a = k * 4, c = crossNear(a + 2, 6.5);
      if (c !== null) for (const sd of [-1, 1]) strip(ground, sd * 8.2, sd * 46, 0.21, 0.21, a, a + 4, snow(solid.shade(asphalt, 0.94), 0.1));
    }
    if (z.key === 'city') for (let a = s0; a < s0 + CHUNK; a++) if (crossNear(a, 0.5) !== null) {
      const c = crossNear(a, 0.5);
      strip(glow, -6.7, 6.7, 0.025, 0.025, c - STOP_BACK - 0.35, c - STOP_BACK + 0.35, white); // 정지선
      for (const at of [c - 10.6, c + 7]) for (let d = -6.4; d < 6.5; d += 1.2) paint(d, 0.55, at, at + 3, white); // 횡단보도
    }

    // 지면 반사: 길 위에 길게 늘어난 빛
    const reflect = (s, d, col, len, w) => {
      if (wet <= 0 || snowy) return;
      const c = solid.shade(col, 0.42 * wet), o = [0, 0, 0];
      ref.quad(P(s - len, d - w, 0.035), P(s - len, d + w, 0.035), P(s, d + w * 0.5, 0.035), P(s, d - w * 0.5, 0.035), o, c);
      ref.quad(P(s, d - w * 0.5, 0.035), P(s, d + w * 0.5, 0.035), P(s + len * 0.5, d + w, 0.035), P(s + len * 0.5, d - w, 0.035), c, o);
    };
    const lampAt = (s, d, y, size) => { const p = P(s, d, y); lamps.push([p[0] + x0, p[1], p[2] - s0, z.lamp, size]); };

    if (tun) {
      for (let a = s0; a < s0 + CHUNK; a += STEP) {
        const c = a + STEP;
        for (const sd of [-1, 1]) {
          strip(solid, sd * 8.2, sd * 8.9, 0, 0.7, a, c, [150, 128, 108]);
          strip(solid, sd * 8.9, sd * 9.0, 0.7, 2.0, a, c, [178, 136, 94]);
          strip(glow, sd * 9.0, sd * 9.01, 2.0, 2.3, a, c, [220, 214, 196]);
          strip(solid, sd * 9.01, sd * 8.6, 2.3, 4.8, a, c, [164, 118, 80], [112, 76, 52]);
          strip(solid, sd * 8.6, sd * 5.0, 4.8, 6.8, a, c, [96, 64, 44]);
        }
        strip(solid, -5, 5, 6.8, 6.8, a, c, (a / STEP) % 3 ? [52, 38, 32] : [66, 48, 38]);
      }
      for (let a = s0 + 6; a < s0 + CHUNK; a += 16) {
        for (const d of [-3.6, 3.6]) {
          strip(glow, d - 0.14, d + 0.14, 6.6, 6.6, a, a + 2.4, [255, 204, 112]);
          lampAt(a + 1.2, d, 6.45, 1.9);
          reflect(a, d, [255, 170, 80], 7, 0.35);
        }
      }
    } else {
      const city = z.key === 'city', river = z.key === 'river', hills = z.key === 'hills';
      for (let a = s0; a < s0 + CHUNK; a += STEP) {
        const c = a + STEP;
        if (city) {
          if (!nearCross(a + 2, 6.5)) for (const sd of [-1, 1]) { strip(ground, sd * 8.2, sd * 12.4, 0.2, 0.2, a, c, snow((a / STEP) % 2 ? [152, 134, 128] : [140, 124, 120], 0.75)); strip(ground, sd * 8.2, sd * 8.2, 0, 0.2, a, c, [190, 178, 170]); }
        } else {
          for (const sd of [-1, 1]) {
            strip(solid, sd * 8.3, sd * 8.3, 0.55, 0.95, a, c, river ? [150, 160, 190] : [172, 168, 178]);
            strip(solid, sd * 8.45, sd * 8.45, 0, 0.55, a, a + 0.3, [84, 86, 102]);
          }
          if (river) {
            strip(ground, -90, -8.2, -0.4, -0.1, a, c, [34, 44, 62]);
            strip(ground, 8.2, 14, -0.1, -0.8, a, c, [52, 58, 70]);
            strip(ground, 14, 190, -0.8, -0.8, a, c, [30, 46, 88]);
          } else {
            for (const sd of [-1, 1]) strip(ground, sd * 8.2, sd * 70, -0.05, -0.6, a, c, snow((a / STEP) % 2 ? [82, 104, 96] : [76, 96, 92], 0.78));
          }
        }
      }
      if (city) {
        const walls = [[168, 142, 138], [122, 126, 146], [186, 166, 146], [108, 98, 108], [150, 124, 118]];
        const signs = [[224, 66, 66], [38, 142, 108], [50, 96, 192], [242, 186, 36], [234, 234, 224]];
        for (const sd of [-1, 1]) for (let j = 0; j < 3; j++) {
          const s = s0 + j * 16 + 8, w = 7 + hash(n * 3 + j, sd) * 4, hgt = 9 + hash(n * 3 + j, sd * 5) ** 1.5 * 22;
          if (nearCross(s, 15)) continue;
          const inner = sd * (12.6 + hash(n + j, sd * 9) * 1.2), col = walls[(hash(n * 3 + j, sd * 7) * 5) | 0];
          const p = P(s, inner + sd * w / 2, 0);
          solid.box(p[0], 0, p[2], w, hgt, 14.4, col);
          const face = (s1, s2, y1, y2, c, b = glow) => b.quad(P(s1, inner - sd * 0.06, y1), P(s2, inner - sd * 0.06, y1), P(s2, inner - sd * 0.06, y2), P(s1, inner - sd * 0.06, y2), c);
          // 1층 가게와 간판
          for (let k = 0; k < 4; k++) {
            const a = s - 7 + k * 3.5, h = hash(n * 11 + j * 4 + k, sd);
            face(a + 0.25, a + 3.2, 0.3, 2.5, [255, 222 - h * 30, 160 - h * 40]);
            face(a + 1.6, a + 1.8, 0.3, 2.5, [80, 66, 62], solid);
            const sc = signs[(h * 5) | 0];
            face(a + 0.15, a + 3.35, 2.75, 3.7, sc);
            const ink = sc[0] > 200 && sc[1] > 180 ? [40, 36, 36] : [250, 248, 240];
            for (let g = 0; g < 4; g++) if (hash(n + k, g + j) < 0.85) { face(a + 0.5 + g * 0.66, a + 0.95 + g * 0.66, 2.95, 3.5, ink); face(a + 0.65 + g * 0.66, a + 0.8 + g * 0.66, 3.1, 3.3, sc); }
          }
          // 창문
          for (let y = 4.6; y + 1.6 < hgt; y += 2.9) for (let a = s - 6.6; a < s + 6; a += 2.4) {
            const lit = hash((a * 10) | 0, (y * 7 + sd) | 0) < 0.34;
            face(a, a + 1.5, y, y + 1.55, lit ? [255, 210, 134] : solid.shade(col, 0.5), lit ? glow : solid);
          }
        }
        for (let a = s0 + 5; a < s0 + CHUNK; a += 12) if (!nearCross(a, 14)) for (const sd of [-1, 1]) { // 은행나무
          const p = P(a, sd * 9.2, 0), h = hash((a * 3) | 0, sd);
          solid.box(p[0], 0.2, p[2], 0.26, 2.4, 0.26, [96, 70, 56]);
          const leaf = [234 - h * 30, 170 - h * 24, 40];
          solid.box(p[0], 2.3, p[2], 1.9, 1.1, 1.7, leaf);
          solid.box(p[0] + (h - 0.5) * 0.5, 3.4, p[2], 1.3, 1.0 + h * 0.5, 1.2, solid.shade(leaf, 1.08));
          solid.box(p[0], 4.4 + h * 0.5, p[2], 0.6, 0.6, 0.6, solid.shade(leaf, 1.15));
        }
      }
      if (hills) {
        for (const sd of [-1, 1]) for (let j = 0; j < 9; j++) {
          const h = hash(n * 17 + j, sd), s = s0 + j * 5.4 + h * 3, d = sd * (10.5 + hash(n + j * 7, sd * 3) * 20), p = P(s, d, 0);
          const tall = 3 + h * 4, base = [50 + h * 20, 82 + h * 24, 84];
          for (let t = 0; t < 2; t++) {
            const y = 0.6 + t * tall * 0.34, r = (1.7 - t * 0.55) * (0.8 + h * 0.5), top = [p[0], y + tall * 0.6, p[2]];
            const q = [[p[0] - r, y, p[2] + r], [p[0] + r, y, p[2] + r], [p[0] + r, y, p[2] - r], [p[0] - r, y, p[2] - r]];
            for (let e = 0; e < 4; e++) solid.tri(q[e], q[(e + 1) % 4], top, solid.shade(base, [1, 0.7, 0.8, 0.9][e] + t * 0.1));
          }
        }
        for (let a = s0 + 12; a < s0 + CHUNK; a += 24) { // 전신주와 전선
          const p = P(a, 9.4, 0);
          solid.box(p[0], 0, p[2], 0.22, 9, 0.22, [78, 66, 70]);
          solid.box(p[0], 8.5, p[2], 1.8, 0.12, 0.12, [78, 66, 70]);
          for (const off of [-0.8, 0.8]) strip(solid, 9.4 + off, 9.44 + off, 8.55, 8.55, a, a + 24, [62, 56, 70]);
        }
      }
      if (river && n % 2 === 0) { // 강 건너 도시
        for (let j = 0; j < 4; j++) {
          const h = hash(n * 5 + j, 77), p = P(s0 + j * 24, 175 + h * 30, 0), hgt = 8 + h * 30;
          solid.box(p[0], -0.8, p[2], 10, hgt, 10, [30, 40, 70]);
          for (let y = 3; y < hgt - 2; y += 4) for (let k = -3; k <= 3; k += 3) if (hash(n + j * 13 + (y | 0), k) < 0.4) glow.box(p[0] - 5.1, y, p[2] + k, 0.2, 1.2, 1.4, [255, 204, 126]);
          if (h < 0.6) reflect(s0 + j * 24, 40 + h * 40, [255, 190, 110], 3, 4);
        }
      }
      for (let a = s0 + 10; a < s0 + CHUNK; a += 24) if (!nearCross(a, 14)) for (const sd of [-1, 1]) { // 가로등
        const p = P(a, sd * 8.7, 0);
        solid.box(p[0], 0, p[2], 0.18, 7, 0.18, [60, 62, 78]);
        const arm = P(a, sd * 7.9, 0);
        solid.box(arm[0], 6.9, arm[2], 1.7, 0.14, 0.2, [60, 62, 78]);
        const head = P(a, sd * 7.1, 0);
        glow.box(head[0], 6.75, head[2], 0.6, 0.16, 0.36, z.lamp);
        lampAt(a, sd * 7.1, 6.75, city ? 1.6 : 2.4);
        reflect(a, sd * 5.8, z.lamp, city ? 8 : 12, 0.4);
      }
    }
    return finishChunk(s0, solid, ground, glow, ref, lamps);
  }
  function finishChunk(s0, solid, ground, glow, ref, lamps) {
    const group = new THREE.Group();
    group.position.set(centerX(s0), 0, -s0);
    const add = (b, m, order) => { if (!b.count()) return; const mesh = new THREE.Mesh(b.geometry(), m); mesh.renderOrder = order; group.add(mesh); };
    add(ground, mat.ground, 0); add(solid, mat.solid, 1); add(glow, mat.glow, 2); add(ref, mat.reflect, 3);
    scene.add(group);
    return { group, lamps };
  }
  // 아파트 단지 골목: 좁은 길, 주차장 선, 과속방지턱, 양옆 아파트
  function buildAlley(s0, solid, ground, glow, ref, lamps, P, strip, snow, wet) {
    const lamp = ALLEY_ZONE.lamp;
    for (let a = s0; a < s0 + CHUNK; a += 4) {
      strip(ground, -4, 4, 0, 0, a, a + 4, snow([86, 82, 94], 0.3));
      for (const sd of [-1, 1]) {
        strip(ground, sd * 4, sd * 4.3, 0.16, 0.16, a, a + 4, [178, 172, 176]);
        strip(ground, sd * 4.3, sd * 24, 0.14, 0.14, a, a + 4, snow((a / 4) % 2 ? [112, 104, 112] : [104, 98, 108], 0.75));
        strip(solid, sd * 6.6, sd * 6.6, 0.14, 0.9, a, a + 3.4, snow([62, 100, 78], 0.4)); // 화단
      }
    }
    for (let a = s0; a < s0 + CHUNK; a += 6) strip(glow, -0.07, 0.07, 0.02, 0.02, a, a + 3, [190, 168, 90]);
    const first = s0 - ALLEY, last = first + CHUNK;
    for (const b of BUMPS) if (b >= first && b < last) for (let d = -4; d < 4; d += 1) strip(glow, d, d + 1, 0.09, 0.09, ALLEY + b - 0.45, ALLEY + b + 0.45, (d + 4) % 2 ? [236, 190, 40] : [44, 40, 46]);
    for (let m = -1; m < 10; m++) for (const sd of [-1, 1]) {
      const into = 45 + m * 30 + (sd < 0 ? 15 : 0);
      if (into < first || into >= last) continue;
      const s = ALLEY + into, p = P(s, sd * 14, 0), h = 30 + hash(m, sd) * 8, col = [[196, 186, 178], [176, 180, 194], [200, 180, 164]][(hash(m, sd * 3) * 3) | 0];
      solid.box(p[0], 0, p[2], 8, h, 23, col);
      const x = sd * 9.94;
      const face = (s1, s2, y1, y2, c, b) => b.quad(P(s1, x, y1), P(s2, x, y1), P(s2, x, y2), P(s1, x, y2), c);
      for (let y = 4; y + 2 < h; y += 3) for (let a = s - 10.6; a < s + 10; a += 3) {
        const lit = hash((a * 10) | 0, (y * 3 + sd) | 0) < 0.28;
        face(a, a + 1.9, y, y + 1.5, lit ? [255, 214, 140] : [78, 82, 104], lit ? glow : solid);
      }
      face(s - 1.6, s + 1.6, 0.14, 3, [255, 224, 170], glow); // 1층 출입구
      face(s - 0.06, s + 0.06, 0.14, 3, [70, 60, 60], solid);
      face(s - 10.6, s + 10.6, 3.2, 3.6, solid.shade(col, 0.7), solid);
    }
    for (let a = Math.ceil(first / 22) * 22; a < last; a += 22) for (const sd of [-1, 1]) {
      const p = P(ALLEY + a, sd * 5.2, 0);
      solid.box(p[0], 0.14, p[2], 0.14, 3.6, 0.14, [66, 68, 84]);
      glow.box(p[0], 3.7, p[2], 0.34, 0.24, 0.34, lamp);
      lamps.push([p[0], 3.8, p[2] - s0, lamp, 1.3]);
      if (wet > 0.5) ref.quad(P(ALLEY + a - 4, sd * 3, 0.035), P(ALLEY + a - 4, sd * 3.6, 0.035), P(ALLEY + a + 2, sd * 3.5, 0.035), P(ALLEY + a + 2, sd * 3.1, 0.035), [0, 0, 0], solid.shade(lamp, 0.3));
    }
    return finishChunk(s0, solid, ground, glow, ref, lamps);
  }
  function updateChunks(s) {
    const cur = Math.floor(s / CHUNK);
    for (const [n, c] of chunks) if (n < cur - BEHIND || n > cur + AHEAD) { scene.remove(c.group); for (const m of c.group.children) m.geometry.dispose(); chunks.delete(n); }
    for (let n = cur - BEHIND; n <= cur + AHEAD; n++) if (!chunks.has(n)) chunks.set(n, buildChunk(n));
  }

  // ---------- 차량 ----------
  const COLORS = [[232, 232, 238], [46, 50, 66], [154, 162, 178], [176, 42, 46], [54, 90, 154], [226, 144, 40]];
  const protos = new Map();
  function vehicleProto(type, ci) {
    const key = type + ci;
    if (protos.has(key)) return protos.get(key);
    const solid = builder(), glow = builder(), ref = builder(), c = COLORS[ci];
    const spec = { car: [1.9, 4.5], suv: [2.0, 4.7], truck: [2.35, 6.6], bus: [2.55, 10], rider: [0.8, 1.9] }[type];
    const [w, len] = spec, rear = len / 2;
    const wheels = (zs, r) => { for (const z of zs) for (const x of [-w / 2 + 0.16, w / 2 - 0.16]) solid.box(x, 0, z, 0.3, r, r * 1.3, [20, 20, 26]); };
    if (type === 'rider') {
      solid.box(0, 0, 0.6, 0.16, 0.62, 0.62, [22, 22, 28]);
      solid.box(0, 0.45, 0.1, 0.55, 0.45, 1.5, [52, 54, 66]);
      solid.box(0, 1.0, 0.72, 0.62, 0.55, 0.56, [34, 168, 146]); // 배달통
      glow.box(0, 1.22, 1.01, 0.3, 0.14, 0.02, [236, 240, 232]);
      solid.box(0, 0.95, 0.0, 0.5, 0.78, 0.42, [74, 78, 100]);
      solid.box(0, 1.73, -0.05, 0.38, 0.38, 0.38, [238, 238, 242]);
      for (const x of [-0.32, 0.32]) solid.box(x, 1.2, -0.3, 0.14, 0.14, 0.6, [74, 78, 100]);
      glow.box(0, 0.72, 0.88, 0.24, 0.12, 0.04, [255, 52, 44]);
    } else if (type === 'bus') {
      wheels([-len / 2 + 1.4, len / 2 - 2], 0.8);
      const body = [[44, 112, 188], [60, 146, 96]][ci % 2];
      solid.box(0, 0.45, 0, w, 2.75, len, body);
      solid.box(0, 1.75, rear + 0.01, w - 0.35, 0.95, 0.02, [44, 58, 86]);
      for (const x of [-w / 2 - 0.01, w / 2 + 0.01]) for (let z = -len / 2 + 1; z < len / 2 - 0.6; z += 1.5) glow.box(x, 1.75, z, 0.02, 0.85, 1.15, [232, 208, 150]);
      glow.box(0, 2.8, rear + 0.02, w - 1.0, 0.24, 0.02, [255, 184, 60]);
    } else if (type === 'truck') {
      wheels([-len / 2 + 1, len / 2 - 1.2], 0.8);
      solid.box(0, 0.75, 0.9, w, 2.1, len - 2.2, [208, 208, 204]);
      solid.box(0, 0.6, -len / 2 + 0.95, w, 1.7, 1.9, c);
      solid.box(0, 0.45, rear + 0.02, w, 0.22, 0.14, [66, 66, 74]);
      solid.box(0, 0.75, rear + 0.01, 0.06, 2.1, 0.02, [150, 150, 150]);
    } else {
      const tall = type === 'suv' ? 0.18 : 0;
      wheels([-len / 2 + 0.85, len / 2 - 0.9], 0.66);
      solid.box(0, 0.34, 0, w, 0.66 + tall, len, c);
      solid.box(0, 1.0 + tall, type === 'suv' ? 0.55 : 0.2, w - 0.24, 0.56, type === 'suv' ? 2.9 : 2.2, solid.shade(c, 0.9));
      solid.box(0, 1.08 + tall, type === 'suv' ? 2.01 : 1.31, w - 0.45, 0.4, 0.02, [36, 50, 76]);
      glow.box(0, 0.6, rear + 0.01, 0.56, 0.17, 0.02, [236, 236, 222]);
      solid.box(0, 0.34, rear + 0.02, w - 0.1, 0.2, 0.06, [40, 40, 48]);
    }
    const lights = [];
    if (type !== 'rider') for (const sd of [-1, 1]) {
      const x = sd * (w / 2 - 0.26);
      glow.box(x, 0.82, rear + 0.04, 0.4, 0.17, 0.03, [255, 46, 40]);
      lights.push([x, 0.9, rear + 0.1, [255, 40, 30], 0.95]);
    } else lights.push([0, 0.78, rear + 0.05, [255, 40, 30], 0.7]);
    for (const [x, , z] of lights) { // 노면에 비친 미등
      const o = [0, 0, 0], k = [120, 18, 16];
      ref.quad([x - 0.3, 0.04, z + 4.5], [x + 0.3, 0.04, z + 4.5], [x + 0.14, 0.04, z + 0.6], [x - 0.14, 0.04, z + 0.6], o, k);
    }
    const p = { solid: solid.geometry(), glow: glow.geometry(), ref: ref.geometry(), lights, w, len };
    protos.set(key, p);
    return p;
  }
  const cars = [];
  function placeCar(c, s) {
    const t = rand();
    c.type = t < 0.42 ? 'car' : t < 0.66 ? 'suv' : t < 0.77 ? 'truck' : t < 0.87 ? 'bus' : 'rider';
    c.lane = (rand() * 4) | 0; c.d = LANES[c.lane]; c.s = s; c.rel = undefined;
    c.v = c.type === 'rider' ? 13 + rand() * 7 : c.type === 'bus' || c.type === 'truck' ? 9 + rand() * 4 : 11 + rand() * 8;
    const p = vehicleProto(c.type, (rand() * COLORS.length) | 0);
    c.proto = p; c.w = p.w; c.len = p.len; c.cruise = c.v;
    if (!c.mesh) {
      c.mesh = new THREE.Group();
      for (const [m, o] of [[mat.solid, 1], [mat.glow, 2], [mat.reflect, 3]]) { const mesh = new THREE.Mesh(p.solid, m); mesh.renderOrder = o; c.mesh.add(mesh); }
      scene.add(c.mesh);
    }
    c.mesh.children[0].geometry = p.solid; c.mesh.children[1].geometry = p.glow; c.mesh.children[2].geometry = p.ref;
  }
  function resetTraffic(s) {
    const n = [9, 16, 24][settings.traffic];
    while (cars.length > n) scene.remove(cars.pop().mesh);
    while (cars.length < n) cars.push({});
    cars.forEach((c, i) => placeCar(c, s + 35 + (i + rand() * 0.7) * (300 / n)));
  }

  // ---------- 비 ----------
  const RAIN = 260;
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(RAIN * 18), 3));
  const rainDrops = Array.from({ length: RAIN }, (_, i) => [(hash(i, 1) - 0.5) * 26, hash(i, 2) * 14 - 5, -1.5 - hash(i, 3) * 26]);
  const rainMesh = new THREE.Mesh(rainGeo, new THREE.MeshBasicMaterial({ color: 0x8fa6d8, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  rainMesh.frustumCulled = false; rainMesh.renderOrder = 8; camera.add(rainMesh);
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(RAIN * 18), 3));
  const snowMesh = new THREE.Mesh(snowGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  snowMesh.frustumCulled = false; snowMesh.renderOrder = 8; snowMesh.visible = false; camera.add(snowMesh);
  const flakes = Array.from({ length: RAIN }, (_, i) => [(hash(i, 21) - 0.5) * 24, hash(i, 22) * 12 - 4, -2 - hash(i, 23) * 24]);
  const streakGeo = new THREE.BufferGeometry();
  const STREAKS = 46;
  streakGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(STREAKS * 18), 3));
  const streakMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const streakMesh = new THREE.Mesh(streakGeo, streakMat);
  streakMesh.frustumCulled = false; streakMesh.renderOrder = 9; camera.add(streakMesh);
  const streaks = Array.from({ length: STREAKS }, (_, i) => ({ a: hash(i, 8) * Math.PI * 2, r: 2.6 + hash(i, 9) * 4.5, z: -hash(i, 10) * 30 }));
  function setQuad(arr, i, a, b, c, d) { let k = i * 18; for (const p of [a, b, c, a, c, d]) { arr[k++] = p[0]; arr[k++] = p[1]; arr[k++] = p[2]; } }

  // ---------- 화면 위: 운전석과 계기 ----------
  const overlay = new THREE.Scene();
  const overlayCamera = new THREE.OrthographicCamera(0, 270, 0, 480, -10, 10);
  const flat = () => new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, depthTest: false, depthWrite: false, fog: false });
  const textured = tex => new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthTest: false, depthWrite: false, fog: false });
  function shape(polys) { // [[점들, 색], ...] 설계 좌표(270x480, 기준점은 아래 가운데)
    const b = builder();
    for (const [pts, col] of polys) for (let i = 1; i + 1 < pts.length; i++)
      b.tri([pts[0][0] - 135, pts[0][1] - 480, 0], [pts[i][0] - 135, pts[i][1] - 480, 0], [pts[i + 1][0] - 135, pts[i + 1][1] - 480, 0], col);
    return new THREE.Mesh(b.geometry(), flat());
  }
  function panelQuad(panel, x, y) { // 설계 좌표 왼쪽 위
    const g = new THREE.BufferGeometry(), a = x - 135, b = y - 480, w = panel.w, h = panel.h;
    g.setAttribute('position', new THREE.Float32BufferAttribute([a, b, 0, a + w, b, 0, a + w, b + h, 0, a, b, 0, a + w, b + h, 0, a, b + h, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2));
    return new THREE.Mesh(g, textured(panel.tex));
  }
  const cockpit = new THREE.Group(), bars = new THREE.Group();
  overlay.add(cockpit);
  const mirrorMats = [];
  const bodyShape = ([r, g, b]) => shape([
    [[[56, 480], [82, 430], [188, 430], [214, 480]], [r * 0.65, g * 0.6, b * 0.8]],
    [[[80, 480], [100, 436], [135, 432], [135, 480]], [r, g, b]],
    [[[135, 480], [135, 432], [170, 436], [190, 480]], [Math.min(255, r * 1.15 + 6), Math.min(255, g * 1.15 + 14), Math.min(255, b * 1.15 + 6)]],
    [[[127, 480], [131, 436], [139, 436], [143, 480]], [240, 238, 230]],
  ]);
  let bodyMesh;
  {
    const dark = [28, 28, 40], mid = [62, 66, 82], metal = [156, 158, 172], skin = [66, 52, 48], sleeve = [44, 62, 100];
    const X = (s, x) => 135 + s * x;
    bodyMesh = bodyShape(PAINTS[0].color);
    const handle = [
      [[[10, 446], [96, 424], [174, 424], [260, 446], [260, 456], [174, 438], [96, 438], [10, 456]], mid],
      [[[10, 446], [96, 424], [174, 424], [260, 446], [260, 449], [174, 428], [96, 428], [10, 449]], metal],
    ];
    const mirrors = [];
    for (const s of [-1, 1]) {
      handle.push(
        [[[X(s, 100), 432], [X(s, 140), 444], [X(s, 138), 470], [X(s, 96), 456]], dark],
        [[[X(s, 96), 428], [X(s, 122), 436], [X(s, 130), 462], [X(s, 106), 474], [X(s, 90), 452]], skin],
        [[[X(s, 96), 428], [X(s, 112), 426], [X(s, 122), 436], [X(s, 100), 438]], [96, 76, 66]],
        [[[X(s, 94), 466], [X(s, 128), 468], [X(s, 164), 520], [X(s, 98), 520]], sleeve],
        [[[X(s, 106), 432], [X(s, 110), 432], [X(s, 124), 316], [X(s, 120), 316]], dark],
        [[[X(s, 100), 290], [X(s, 134), 295], [X(s, 133), 320], [X(s, 105), 318]], dark],
      );
      const m = shape([[[[X(s, 103), 293], [X(s, 131), 298], [X(s, 130), 317], [X(s, 107), 315]], [255, 255, 255]]]);
      mirrorMats.push(m.material); mirrors.push(m);
    }
    const cluster = shape([
      [[[100, 384], [170, 384], [180, 434], [90, 434]], dark],
      [[[103, 388], [167, 388], [175, 430], [95, 430]], [44, 46, 62]],
      [[[62, 420], [70, 420], [68, 440], [64, 440]], dark], [[[200, 420], [208, 420], [206, 440], [202, 440]], dark],
    ]);
    bars.add(shape(handle), ...mirrors);
    for (const m of bars.children) m.geometry.translate(0, 45, 0); // 핸들 중심을 축으로 돌도록
    cockpit.add(bodyMesh, bars, cluster);
  }
  const dash = new Panel(THREE, font, 68, 46), order = new Panel(THREE, font, 76, 100), nav = new Panel(THREE, font, 76, 100);
  const dashQ = panelQuad(dash, 101, 386), orderQ = panelQuad(order, 24, 324), navQ = panelQuad(nav, 170, 324);
  cockpit.add(dashQ, orderQ, navQ);
  cockpit.children.forEach((m, i) => { if (!m.isGroup) m.renderOrder = i; });
  let hud = new Panel(THREE, font, 270, 140), hudQ = null, flash = null;
  function makeHud(W) {
    if (hudQ) { overlay.remove(hudQ); hudQ.geometry.dispose(); hud.tex.dispose(); }
    hud = new Panel(THREE, font, W, 150);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, W, 0, 0, W, 150, 0, 0, 0, 0, W, 150, 0, 0, 150, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2));
    hudQ = new THREE.Mesh(g, textured(hud.tex)); hudQ.renderOrder = 20; overlay.add(hudQ);
  }
  {
    const g = new THREE.PlaneGeometry(2, 2);
    flash = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xff3020, transparent: true, opacity: 0, depthTest: false, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    flash.renderOrder = 30; overlay.add(flash);
  }

  function paintBody(i) { // 정비소에서 고른 차체 색
    const next = bodyShape((PAINTS[i] || PAINTS[0]).color);
    bodyMesh.geometry.dispose(); bodyMesh.geometry = next.geometry; next.material.dispose();
  }
  let W = 270, H = 480, cockpitK = 1;
  function resize(w, h) {
    W = w; H = h;
    overlayCamera.right = W; overlayCamera.bottom = H; overlayCamera.updateProjectionMatrix();
    cockpitK = H / 480 * (W > H ? 1.22 : 1); // 가로 화면에서는 운전석을 조금 키운다
    cockpit.position.set(W / 2, H, 0); cockpit.scale.set(cockpitK, cockpitK, 1);
    bars.scale.x = Math.min(1, W / cockpitK / 268); // 좁은 화면에서도 거울이 보이게
    flash.position.set(W / 2, H / 2, 0); flash.scale.set(W / 2, H / 2, 1);
    makeHud(W);
    layoutMenu();
    camera.aspect = W / H;
  }

  // ---------- 상태 ----------
  const state = { bike: newBike(), pot: 0, banked: 0, combo: 0, comboT: 0, near: 0, crashes: 0, pops: [], shake: 0, t: 0, zoneI: 0, flash: 0, rpm: 0 };
  const pop = (msg, col) => { state.pops.push({ msg, col, t: 1.5 }); if (state.pops.length > 2) state.pops.shift(); };
  const won = n => Math.round(n).toLocaleString('en-US') + '원';

  function traffic(dt) {
    const b = state.bike;
    for (const c of cars) {
      c.v = Math.min(c.cruise || c.v, c.v + 4 * dt);
      for (const x of city.active.values()) { // 빨간불·노란불에는 정지선 앞에 선다
        const gap = x.s - STOP_BACK - (c.s + c.len / 2);
        if (gap < -0.3 || gap > 45) continue;
        const color = signalAt(x.s, state.t).color;
        if (color === 'red' || (color === 'yellow' && gap > 9)) c.v = Math.min(c.v, Math.sqrt(12 * Math.max(0, gap - 0.4)));
      }
      const behind = b.s - c.s; // 뒤에서 오는 차는 바이크를 들이받지 않고 따라 선다
      if (behind > 0 && behind < c.len / 2 + 14 && Math.abs(c.d - b.d) < c.w / 2 + 0.6) {
        c.v = Math.min(c.v, Math.max(0, b.v - 0.5));
        c.s = Math.min(c.s, b.s - c.len / 2 - 1.6);
      }
      c.s += c.v * dt;
      // 바이크가 이미 움직인 뒤이므로, '지나쳤는지'는 직전 프레임의 거리와 비교한다
      const rel = c.s - b.s, before = c.rel === undefined ? rel : c.rel;
      c.rel = rel;
      const gap = Math.abs(c.d - b.d) - (c.w / 2 + BIKE_HALF);
      if (b.inv <= 0 && Math.abs(rel - 0.4) < c.len / 2 + 0.7 && gap < 0) {
        state.crashes++; state.flash = 0.55; state.shake = 1; state.combo = 0;
        pop(state.pot ? '충돌! 위험수당 ' + won(state.pot) + ' 날림' : '충돌!', [255, 100, 90]);
        if (delivery.mode === 'drive') { delivery.crashes++; delivery.food = Math.max(0, delivery.food - 16 * delivery.job.fragile * boxGuard()); }
        state.pot = 0; b.v = 7; b.gear = 0; b.inv = 2.2; b.psi = 0; c.s = b.s + c.len / 2 + 9; emit('crash');
      } else if (before > 0 && rel <= 0 && gap >= 0 && gap < 1.0 && b.v - c.v > 4 && b.inv <= 0) {
        state.combo = state.comboT > 0 ? Math.min(5, state.combo + 1) : 1; state.comboT = 3.5; state.near++;
        const gain = state.combo * 200 + (gap < 0.4 ? 300 : 0);
        state.pot += gain; state.shake = Math.max(state.shake, 0.22);
        pop('스침 ' + Math.max(1, Math.round(gap * 100)) + 'cm  +' + gain, [255, 232, 90]);
        emit('near:' + (c.d > b.d ? 1 : -1));
      }
      if (rel < -22 || rel > 420) placeCar(c, b.s + 210 + rand() * 150);
    }
    // 같은 차선 앞차와 겹치지 않게
    const by = [[], [], [], []];
    for (const c of cars) by[c.lane].push(c);
    for (const row of by) {
      row.sort((p, q) => p.s - q.s);
      for (let i = row.length - 2; i >= 0; i--) {
        const back = row[i], front = row[i + 1], room = front.s - back.s - (front.len + back.len) / 2;
        if (room < 4) back.v = Math.min(back.v, front.v);
        if (room < 2) back.s = front.s - (front.len + back.len) / 2 - 2;
      }
    }
  }

  // ---------- 단속 카메라와 도착 지점 ----------
  function signTexture(draw) { const p = new Panel(THREE, font, 40, 40); draw(p); p.flush(); return p; }
  function signMesh(panel, w, h) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-w / 2, -h / 2, 0, w / 2, -h / 2, 0, w / 2, h / 2, 0, -w / 2, -h / 2, 0, w / 2, h / 2, 0, -w / 2, h / 2, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0], 2));
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: panel.tex, transparent: true, side: THREE.DoubleSide }));
    m.renderOrder = 4; return m;
  }
  let props = [];
  function clearProps() {
    for (const p of props) { scene.remove(p); if (p.userData.shared) continue; p.traverse(o => { if (o.isMesh) { o.geometry.dispose(); if (o.material.map) { o.material.map.dispose(); o.material.dispose(); } } }); }
    props = [];
  }
  function makeGantry(s, limit) {
    const g = new THREE.Group(), b = builder();
    for (const x of [-7.7, 7.7]) b.box(x, 0, 0, 0.3, 6, 0.3, [96, 102, 122]);
    b.box(0, 5.6, 0, 15.7, 0.35, 0.3, [96, 102, 122]);
    b.box(-4, 5.2, 0.1, 0.5, 0.4, 0.6, [40, 40, 52]); b.box(4, 5.2, 0.1, 0.5, 0.4, 0.6, [40, 40, 52]);
    g.add(new THREE.Mesh(b.geometry(), mat.glow));
    const sign = signMesh(signTexture(p => {
      for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) { const r = Math.hypot(x - 19.5, y - 19.5); if (r < 20) p.rect(x, y, 1, 1, r > 15 ? [216, 44, 44] : [250, 250, 246]); }
      p.text(String(limit), 20, 12, [16, 16, 20], 1, 1, false);
    }), 2.2, 2.2);
    sign.position.set(0, 4.6, 0.3); g.add(sign);
    g.position.set(centerX(s), 0, -s); g.rotation.y = -Math.atan(slope(s));
    scene.add(g); props.push(g);
  }
  function makeGoal(s) {
    const g = new THREE.Group(), b = builder();
    b.box(8.4, 0, 0, 0.34, 4.4, 0.34, [46, 210, 150]);
    for (let i = 0; i < 6; i++) b.box(5.6, 0.04, -i * 1.4 + 3.5, 3.0, 0.02, 0.6, [70, 230, 165]); // 정차 구역 표시
    g.add(new THREE.Mesh(b.geometry(), mat.glow));
    const sign = signMesh(signTexture(p => { p.rect(0, 6, 40, 28, [30, 150, 108]); p.text('도착', 20, 12, [255, 255, 255], 1, 1, false); }), 3.4, 3.4);
    sign.position.set(7.4, 4.4, 0.2); g.add(sign);
    g.position.set(centerX(s), 0, -s); g.rotation.y = -Math.atan(slope(s));
    scene.add(g); props.push(g);
  }

  // ---------- 배달 흐름 ----------
  function resetRide(s, v) {
    const b = state.bike;
    Object.assign(b, newBike(), { s, v, inv: 2 });
    state.pot = 0; state.combo = 0; state.comboT = 0; state.pops = []; state.shake = 0; state.flash = 0; state.near = 0; state.crashes = 0; state.banked = 0;
    state.zoneI = zoneAt(s).i;
    for (const n of chunks.keys()) { const c = chunks.get(n); scene.remove(c.group); for (const m of c.group.children) m.geometry.dispose(); chunks.delete(n); }
    resetTraffic(s); city.clear(); updateChunks(s); atmosphere(0, zoneAt(s).z, true);
  }
  const delivery = createDelivery(THREE, font, rand, emit, {
    begin(job, cams) {
      clearProps(); weather = job.weather; job.phase = 'road';
      resetRide(job.start, 0.1);
      job.end = job.start + job.dist; job.tip = 0;
      for (let i = 0; i < cams.length; i++) { // 카메라가 교차로와 겹치지 않게
        if (crossNear(job.start + cams[i], 45) !== null) cams[i] += 90;
        makeGantry(job.start + cams[i], job.limit);
      }
      makeGoal(job.end);
    },
    paint: i => paintBody(i),
    idle() {
      clearProps(); parked.length = 0; weather = null; city.clear();
      if (state.bike.s >= ALLEY - 1000) resetRide(420, 9);
      state.pops = []; state.flash = 0; state.shake = 0;
    },
    practice() { clearProps(); weather = null; resetRide(420, 6); },
  });

  // 골목으로 들어가기: 동 번호판, 주차된 차, 도착 표시
  const parked = [];
  function enterAlley(job) {
    clearProps(); job.phase = 'alley';
    const keep = { pot: state.pot, pops: state.pops };
    resetRide(ALLEY + 4, 5);
    state.bike.d = 0.8;
    Object.assign(state, keep);
    for (const c of cars) c.mesh.visible = false;
    for (let n = 101; n < 101 + BUILDINGS; n++) {
      const mine = n === job.building;
      const sign = signMesh(signTexture(p => { p.rect(0, 6, 40, 28, mine ? [30, 150, 108] : [48, 60, 96]); p.text(String(n), 20, 12, [255, 255, 255], 1, 1, false); }), 2.6, 2.6);
      sign.position.set(4.2, 3.9, -(ALLEY + dongAt(n)));
      scene.add(sign); props.push(sign);
    }
    const goal = builder();
    for (const x of [4.15, -4.15]) goal.box(x, 0, 0, 0.14, x > 0 ? 2.7 : 0.3, 0.14, [46, 220, 150]);
    for (let i = -1; i <= 1; i++) goal.box(2.2, 0.03, i * 2, 3.4, 0.02, 0.5, [70, 230, 165]);
    const g = new THREE.Mesh(goal.geometry(), mat.glow);
    g.position.set(0, 0, -(ALLEY + dongAt(job.building)));
    scene.add(g); props.push(g);
    parked.length = 0;
    for (const [into, sd, ci] of [[52, -1, 0], [68, 1, 4], [100, -1, 2], [114, 1, 1], [140, -1, 3], [150, 1, 5]]) {
      if (Math.abs(into - dongAt(job.building)) < 11) continue;
      const p = vehicleProto(ci % 2 ? 'suv' : 'car', ci), m = new THREE.Group();
      for (const [gm, mm] of [[p.solid, mat.solid], [p.glow, mat.glow]]) m.add(new THREE.Mesh(gm, mm));
      const d = sd * 2.9;
      m.position.set(d, 0, -(ALLEY + into));
      scene.add(m); props.push(m); m.userData.shared = true;
      parked.push({ s: ALLEY + into, d, w: p.w, len: p.len, hit: false });
    }
    emit('arrive');
    pop('아파트 단지! ' + job.building + '동 앞에 서요', [130, 240, 170]);
  }
  const boxGuard = () => perks(delivery.progress).damage;
  const fineFor = (amount, msg) => { delivery.fine += amount; delivery.violations++; pop(msg + ' -' + amount.toLocaleString('en-US'), [255, 100, 90]); state.flash = 0.35; emit('siren'); };
  function bump(damage, msg) {
    delivery.food = Math.max(0, delivery.food - damage * delivery.job.fragile * boxGuard());
    state.shake = Math.max(state.shake, 0.6); pop(msg, [255, 170, 90]); emit('spill');
  }
  function collide(msg) {
    state.crashes++; state.flash = 0.55; state.shake = 1; state.combo = 0; state.pot = 0;
    if (delivery.mode === 'drive') { delivery.crashes++; delivery.food = Math.max(0, delivery.food - 16 * delivery.job.fragile * boxGuard()); }
    pop(msg, [255, 100, 90]); emit('crash');
  }

  // 교차로: 신호 위반, 보행자, 가로지르는 차 (연습 주행에서도 적용)
  function cityRules(prevS) {
    const b = state.bike, riding = delivery.mode === 'drive';
    for (const c of city.active.values()) {
      const line = c.s - STOP_BACK;
      if (prevS < line && b.s >= line) {
        if (signalAt(c.s, state.t).color === 'red') { if (riding) fineFor(6000, '신호 위반'); else { pop('신호 위반!', [255, 100, 90]); emit('siren'); } }
      }
      for (const p of c.peds) if (p.on && !p.hit && b.v > 1.2 && Math.abs(b.s - (c.s + p.ds)) < 2.4 && Math.abs(b.d - p.x) < 1.2) {
        // 사람과 닿는 장면은 만들지 않는다: 닿기 직전에 급정거하고 벌점
        p.hit = true; b.v = 0; b.psi = 0; state.shake = 1;
        if (riding) fineFor(8000, '보행자! 급정거'); else { pop('보행자! 급정거', [255, 100, 90]); emit('siren'); }
      }
      for (const car of c.cars) if (car.on && !car.hit && b.inv <= 0 && Math.abs(b.s - (c.s + car.ds)) < 1.7 && Math.abs(b.d - car.x) < 2.5) {
        car.hit = true; b.v = 3; b.inv = 2; collide('교차로 충돌!');
      }
    }
  }

  function alleyRules(prevS) {
    const b = state.bike, j = delivery.job, goal = ALLEY + dongAt(j.building);
    for (const p of BUMPS) if (prevS < ALLEY + p && b.s >= ALLEY + p && b.v > 25 / 3.6) bump(7, '방지턱! 음식 흔들림');
    for (const c of parked) if (b.inv <= 0 && Math.abs(b.s - c.s) < c.len / 2 + 0.7 && Math.abs(b.d - c.d) < c.w / 2 + BIKE_HALF) {
      b.d = c.d - Math.sign(c.d) * (c.w / 2 + 0.8); b.v = 0; b.inv = 1.5; collide('주차된 차에 쿵!');
    }
    if (b.v < 0.8 && Math.abs(b.s - goal) < 6) delivery.arrive({ off: Math.abs(b.s - goal) });
    else if (b.s - goal > 14) { b.s = goal - 36; b.v = 3; delivery.time -= 2; pop('지나쳤어요! 다시', [255, 220, 110]); }
  }
  const menuGeo = new THREE.BufferGeometry();
  menuGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, MENU_W, 0, 0, MENU_W, MENU_H, 0, 0, 0, 0, MENU_W, MENU_H, 0, 0, MENU_H, 0], 3));
  menuGeo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2));
  const menuQ = new THREE.Mesh(menuGeo, textured(delivery.menu.tex)); menuQ.renderOrder = 41; overlay.add(menuQ);
  const shadeQ = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ color: 0x0a0a16, transparent: true, opacity: 0.55, depthTest: false, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  shadeQ.renderOrder = 40; overlay.add(shadeQ);
  let menuK = 1;
  function layoutMenu() {
    menuK = Math.min(W / MENU_W, H / MENU_H);
    menuQ.scale.set(menuK, menuK, 1); menuQ.position.set(Math.round((W - MENU_W * menuK) / 2), Math.round((H - MENU_H * menuK) / 2), 0);
    shadeQ.position.set(W / 2, H / 2, 0); shadeQ.scale.set(W / 2, H / 2, 1);
  }
  /** 화면 안 좌표(내부 해상도)를 눌렀을 때 */
  const tap = (x, y) => delivery.inMenu() && delivery.tap((x - menuQ.position.x) / menuK, (y - menuQ.position.y) / menuK);

  // 배달 중 규칙: 시간, 음식 상태, 단속, 도착
  function deliveryRules(dt, input) {
    const b = state.bike, j = delivery.job;
    delivery.time -= dt;
    const hard = Math.abs(b.steer) > 0.85 && b.v > 27, slam = input.brake && b.v > 30;
    let loss = (b.scrape ? 3 : 0) + (hard ? 1.5 : 0) + (slam ? 2 : 0);
    if (loss) {
      delivery.food = Math.max(0, delivery.food - loss * j.fragile * boxGuard() * dt);
      state.slosh = (state.slosh || 0) + dt; if (state.slosh > 0.7) { state.slosh = 0; emit('spill'); }
    }
    const gone = b.s - j.start;
    if (j.phase === 'road') for (const c of delivery.cams) if (gone >= c && !(j.passed || (j.passed = [])).includes(c)) {
      j.passed.push(c);
      if (b.v * 3.6 > j.limit + 3) { delivery.fine += 4000; pop('과속 단속 -4,000', [255, 100, 90]); state.flash = 0.3; emit('siren'); }
      else pop('단속 통과', [130, 240, 170]);
    }
    if (j.phase === 'road' && b.s >= j.end) { j.tip = state.pot; enterAlley(j); }
  }

  const cur = { top: [...ZONES[0].top], hor: [...ZONES[0].hor], fog: [...ZONES[0].fog], near: 40, far: 330, amb: [...ZONES[0].amb], rain: 0, snow: 0 };
  function withWeather(z) {
    if (!weather) return Object.assign({ snow: 0 }, z);
    const w = Object.assign({}, z, { rain: 0, snow: 0 }), toward = (c, t, k) => c.map((v, i) => v + (t[i] - v) * k);
    if (z.key === 'tunnel') return w; // 터널 안에는 비·눈이 오지 않는다
    if (weather === 'rain') Object.assign(w, { rain: 1, far: z.far * 0.85, amb: z.amb.map(v => v * 0.85), top: toward(z.top, [20, 26, 48], 0.4) });
    if (weather === 'snow') Object.assign(w, { snow: 1, far: Math.min(z.far, 210), top: toward(z.top, [120, 128, 156], 0.45), hor: toward(z.hor, [186, 190, 208], 0.45), fog: toward(z.fog, [170, 176, 196], 0.5), amb: toward(z.amb, [1, 1.02, 1.08], 0.4) });
    if (weather === 'fog') { const g = toward(z.fog, [164, 166, 178], 0.45); Object.assign(w, { near: 4, far: 115, fog: g, hor: g, top: toward(z.top, g, 0.65) }); }
    return w;
  }
  function atmosphere(dt, zone, instant) {
    const z = withWeather(zone);
    const k = instant ? 1 : 1 - Math.exp(-dt * 2.2);
    for (const key of ['top', 'hor', 'fog', 'amb']) for (let i = 0; i < 3; i++) cur[key][i] = mix(cur[key][i], z[key][i], k);
    for (const key of ['near', 'far', 'rain', 'snow']) cur[key] = mix(cur[key], z[key], k);
    scene.fog.color.setRGB(cur.fog[0] / 255, cur.fog[1] / 255, cur.fog[2] / 255);
    scene.fog.near = cur.near; scene.fog.far = cur.far;
    scene.background.setRGB(cur.hor[0] / 255, cur.hor[1] / 255, cur.hor[2] / 255);
    paintSky(cur.top, cur.hor);
    skyline.material.color.setRGB(cur.fog[0] / 255 * 0.7, cur.fog[1] / 255 * 0.72, cur.fog[2] / 255 * 0.82);
    mat.solid.color.setRGB(...cur.amb); mat.ground.color.setRGB(...cur.amb);
    for (const m of mirrorMats) m.color.setRGB(cur.hor[0] / 255 * 0.62, cur.hor[1] / 255 * 0.66, cur.hor[2] / 255 * 0.78);
    skyline.visible = z.key !== 'tunnel' && z.key !== 'alley' && weather !== 'fog';
    sun.visible = (z.key === 'city' || z.key === 'hills') && (!weather || weather === 'clear');
  }

  function placeCamera(dt) {
    const b = state.bike, kmh = b.v * 3.6, fast = clamp((kmh - 60) / 110, 0, 1);
    const sh = settings.shake ? (fast * fast * 0.022 + state.shake * 0.12 + b.scrape * 0.05) : 0;
    const jx = (Math.sin(state.t * 47) + Math.sin(state.t * 71)) * 0.5 * sh, jy = (Math.sin(state.t * 59) + Math.sin(state.t * 83)) * 0.5 * sh;
    const yaw = Math.atan(slope(b.s)) + b.psi;
    camera.position.set(centerX(b.s) + b.d + b.lean * 0.34 + jx, 1.5 - Math.abs(b.lean) * 0.16 - fast * 0.1 + jy, -b.s);
    camera.rotation.set(-0.015 + clamp(b.accel, -16, 8) * 0.0032, -yaw * 0.96, -b.lean * 0.56);
    // 속도가 오를수록 시야가 넓어진다
    const hfov = (66 + 24 * Math.pow(fast, 1.3)) * Math.PI / 180;
    const vfov = clamp(2 * Math.atan(Math.tan(hfov / 2) / camera.aspect) * 180 / Math.PI, 56 + 16 * fast, 82 + 14 * fast);
    camera.fov = vfov;
    camera.setViewOffset(W, H, 0, H * 0.085, W, H); // 지평선을 조금 위로
    camera.updateMatrixWorld();
    sky.position.set(camera.position.x, 0, camera.position.z);
    skyline.position.set(camera.position.x, 0, camera.position.z);
    sun.position.set(camera.position.x + 40, 34, camera.position.z - 390);
  }

  function effects(dt) {
    const b = state.bike;
    // 비: 빠를수록 더 눕고 길어진다
    rainMesh.visible = cur.rain > 0.05;
    if (rainMesh.visible) {
      const a = rainGeo.attributes.position.array;
      rainDrops.forEach((p, i) => {
        p[1] -= 15 * dt; p[2] += b.v * 0.45 * dt;
        if (p[1] < -5 || p[2] > -1) { p[1] = 6 + hash(i, (state.t * 9) | 0) * 4; p[2] = -3 - hash(i, (state.t * 7) | 0) * 24; }
        const l = 0.42, sl = b.v * 0.012, w = 0.011;
        setQuad(a, i, [p[0] - w, p[1], p[2]], [p[0] + w, p[1], p[2]], [p[0] + w, p[1] + l, p[2] - sl], [p[0] - w, p[1] + l, p[2] - sl]);
      });
      rainGeo.attributes.position.needsUpdate = true;
    }
    snowMesh.visible = cur.snow > 0.05;
    if (snowMesh.visible) {
      const a = snowGeo.attributes.position.array;
      flakes.forEach((p, i) => {
        p[1] -= 2.6 * dt; p[0] += Math.sin(state.t * 1.7 + i) * 0.5 * dt; p[2] += (b.v * 0.8 + 0.5) * dt;
        if (p[1] < -4 || p[2] > -1) { p[1] = 2 + hash(i, (state.t * 9) | 0) * 7; p[2] = -6 - hash(i, (state.t * 7) | 0) * 20; }
        const w = 0.028;
        setQuad(a, i, [p[0] - w, p[1] - w, p[2]], [p[0] + w, p[1] - w, p[2]], [p[0] + w, p[1] + w, p[2]], [p[0] - w, p[1] + w, p[2]]);
      });
      snowGeo.attributes.position.needsUpdate = true;
    }
    // 바람 줄기
    const power = clamp((b.v * 3.6 - 95) / 75, 0, 1);
    streakMat.opacity = power * 0.34;
    streakMesh.visible = power > 0.02;
    if (streakMesh.visible) {
      const a = streakGeo.attributes.position.array;
      streaks.forEach((p, i) => {
        p.z += b.v * 1.3 * dt;
        if (p.z > -2) p.z -= 30;
        const c = Math.cos(p.a), s = Math.sin(p.a), x = c * p.r, y = s * p.r * 0.8 + 0.3, w = 0.012, len = 1.5 + power * 2.5;
        setQuad(a, i, [x - s * w, y + c * w, p.z], [x + s * w, y - c * w, p.z], [x + s * w, y - c * w, p.z - len], [x - s * w, y + c * w, p.z - len]);
      });
      streakGeo.attributes.position.needsUpdate = true;
    }
    flash.material.opacity = state.flash; flash.visible = state.flash > 0.01;
  }

  function halos() {
    let n = 0;
    const put = (x, y, z, col, size) => {
      if (n >= HALOS) return;
      const dz = camera.position.z - z;
      if (dz < 1.5 || dz > cur.far) return;
      const k = clamp(1 - (dz - cur.near) / (cur.far - cur.near), 0, 1);
      hm.compose(hv.set(x, y, z), camera.quaternion, hs.set(size, size, size));
      halo.setMatrixAt(n, hm); halo.setColorAt(n, hc.setRGB(col[0] / 255 * 0.85 * k, col[1] / 255 * 0.85 * k, col[2] / 255 * 0.85 * k)); n++;
    };
    for (const c of cars) {
      if (!c.mesh.visible) continue;
      const x = c.mesh.position.x, z = c.mesh.position.z, cs = Math.cos(c.mesh.rotation.y), sn = Math.sin(c.mesh.rotation.y);
      for (const [lx, ly, lz, col, size] of c.proto.lights) put(x + lx * cs + lz * sn, ly, z - lx * sn + lz * cs, col, size);
    }
    for (const ch of chunks.values()) for (const [x, y, z, col, size] of ch.lamps) put(x, y, z, col, size);
    halo.count = n;
    halo.instanceMatrix.needsUpdate = true;
    if (halo.instanceColor) halo.instanceColor.needsUpdate = true;
  }

  function drawDash(z) {
    const b = state.bike, kmh = Math.round(b.v * 3.6);
    const job = delivery.mode === 'drive' ? delivery.job : null;
    dash.clear(); dash.rect(0, 0, 68, 46, [16, 18, 30]);
    if (job) { // 음식 상태 막대
      const f = delivery.food;
      dash.rect(3, 40, 62, 4, [60, 62, 80]); dash.rect(3, 40, 62 * f / 100, 4, f > 60 ? [80, 220, 130] : f > 30 ? [240, 190, 60] : [240, 80, 70]);
    }
    for (let i = 0; i < 16; i++) { const on = i < b.rpm * 15; dash.rect(2 + i * 4, 2, 3, 3 + (i > 11 ? 2 : 0), on ? (i > 12 ? [255, 70, 60] : [255, 184, 70]) : [52, 54, 72]); }
    dash.text(String(kmh), 48, 7, [255, 196, 96], 2, 2, false);
    dash.text(String(b.gear + 1), 59, 7, [120, 240, 180], 1, 1, false);
    dash.text('단', 59, 22, [140, 144, 168], 1, 1, false);
    dash.flush();
    order.clear();
    order.rect(0, 0, 76, 100, [12, 12, 18]); order.rect(3, 3, 70, 94, [236, 238, 232]); order.rect(3, 3, 70, 18, [236, 112, 44]);
    order.text(job ? '배달 중' : '연습 중', 38, 4, [255, 255, 255], 1, 1, false);
    if (job) {
      const alley = job.phase === 'alley';
      order.text(alley ? job.building + '동' : job.store, 38, 24, [24, 24, 30], 1, 1, false);
      order.text(Math.max(0, Math.round((alley ? ALLEY + dongAt(job.building) : job.end) - b.s)) + 'm', 38, 44, [214, 90, 24], 2, 1, false);
      order.rect(3, 80, 70, 17, [36, 36, 46]); order.text(won(job.fee), 38, 81, [255, 214, 70], 1, 1, false);
    } else {
      order.text('스침 ' + state.near, 38, 24, [24, 24, 30], 1, 1, false);
      order.text('충돌 ' + state.crashes, 38, 42, state.crashes ? [200, 50, 40] : [24, 24, 30], 1, 1, false);
      order.text(((b.s / 1000).toFixed(1)) + 'km', 38, 60, [214, 90, 24], 1, 1, false);
      order.rect(3, 80, 70, 17, [36, 36, 46]); order.text(won(state.banked), 38, 81, [255, 214, 70], 1, 1, false);
    }
    order.flush();
    nav.clear();
    nav.rect(0, 0, 76, 100, [12, 12, 18]); nav.rect(3, 3, 70, 94, [218, 226, 210]);
    for (let j = 21; j < 97; j += 19) nav.rect(3, 21 + ((j - 21 + state.bike.s * 0.9) % 76), 70, 2, [248, 248, 244]);
    nav.rect(15, 3, 3, 94, [248, 248, 244]); nav.rect(57, 3, 3, 94, [248, 248, 244]);
    if (z.z.key === 'alley' && delivery.job) { // 단지 안: 목표 동까지의 지도
      const left = clamp((ALLEY + dongAt(delivery.job.building) - state.bike.s) / 170, 0, 1), y = 72 - left * 46;
      nav.rect(36, 22, 4, 54, [240, 140, 40]); nav.rect(46, y - 7, 18, 14, [30, 150, 108]); nav.rect(40, y - 1, 6, 3, [30, 150, 108]);
    } else for (let y = 80; y > 20; y -= 2) { // 앞으로 올 길의 굽이
      const ahead = (80 - y) * 3.2, s = state.bike.s;
      const dx = centerX(s + ahead) - centerX(s) - slope(s) * ahead;
      nav.rect(35 + clamp(dx * 0.7, -28, 28), y - 1, 6, 3, [240, 140, 40]);
    }
    for (let i = 0; i < 8; i++) nav.rect(38 - i, 74 + i, i * 2 + 1, 1, [212, 40, 50]);
    nav.rect(3, 3, 70, 18, [34, 96, 196]);
    nav.text(z.z.name.slice(0, 4), 38, 4, [255, 255, 255], 1, 1, false);
    nav.flush();
  }
  function drawHud(z) {
    hud.clear();
    hud.rect(5, 6, 104, 38, [10, 10, 20], 150);
    const job = delivery.mode === 'drive' ? delivery.job : null;
    const sky_ = weather ? (weather === 'clear' ? '' : ' ' + WEATHER[weather].label) : z.z.rain ? ' 비' : '';
    hud.text(z.z.hour + sky_, 9, 7, [255, 255, 255]);
    if (job) {
      const t = delivery.time;
      hud.text((t < 0 ? '지각 ' : '남은 ') + Math.abs(Math.ceil(t)) + '초', 9, 25, t < 10 ? [255, 112, 96] : [190, 228, 255]);
    } else hud.text(z.z.name, 9, 25, [190, 228, 255]);
    hud.rect(W - 109, 6, 104, 38, [10, 10, 20], 150);
    const mult = state.comboT > 0 ? state.combo : 1;
    hud.text('위험수당 x' + mult, W - 9, 7, mult > 1 ? [255, 116, 196] : [206, 206, 218], 1, 2);
    hud.text(won(state.pot), W - 9, 25, [255, 228, 84], 1, 2);
    const done = !job ? z.into / z.z.len : job.phase === 'alley' ? clamp((state.bike.s - ALLEY) / dongAt(job.building), 0, 1) : clamp((state.bike.s - job.start) / job.dist, 0, 1);
    hud.rect(5, 48, W - 10, 3, [10, 10, 20], 150); hud.rect(5, 48, (W - 10) * done, 3, [70, 232, 164]);
    state.pops.forEach((p, i) => hud.text(p.msg, W / 2, 68 + i * 20, p.col, 1, 1));
    const b = state.bike, light = job && job.phase === 'alley' ? null : city.nextLine(b.s, state.t);
    const warn = light && light.dist < 85 && light.color !== 'green' ? light : null;
    if (warn) hud.text(warn.color === 'red' ? '빨간불! 멈춰요' : '노란불, 속도 줄여요', W / 2, 132, warn.color === 'red' ? [255, 110, 96] : [255, 214, 80], 1, 1);
    if (job && job.phase === 'alley') {
      const left = ALLEY + dongAt(job.building) - b.s;
      hud.text(left < 30 ? '지금 제동!' : job.building + '동 앞에 서요', W / 2, 108, left < 30 ? [255, 214, 80] : [130, 240, 170], left < 30 ? 2 : 1, 1);
    } else if (job) { // 처음 하는 사람을 위한 안내
      const gone = b.s - job.start, left = job.end - b.s;
      const cam = delivery.cams.find(c => c - gone > 0 && c - gone < 160);
      if (delivery.countdown > 0) hud.text(String(Math.ceil(delivery.countdown)), W / 2, 96, [255, 255, 255], 3, 1);
      else if (cam !== undefined) hud.text('단속 ' + job.limit + ' 이하로!', W / 2, 112, [255, 150, 120], 1, 1);
      else if (left < 180) hud.text('곧 아파트 단지', W / 2, 112, [130, 240, 170], 1, 1);
      else if (gone < 110) hud.text('차 옆을 스치면 수당', W / 2, 112, [255, 255, 255], 1, 1);
    } else if (z.into < 140 && state.t > 1) hud.text(z.z.name, W / 2, 112, [255, 255, 255], 2, 1);
    hud.flush();
  }

  function update(dt, input) {
    const b = state.bike, mode = delivery.mode;
    state.t += dt;
    const riding = mode === 'free' || mode === 'drive';
    const waiting = mode === 'drive' && delivery.countdown > 0;
    if (waiting) { delivery.countdown -= dt; b.v = 0.1; }
    else if (riding) {
      const alley = mode === 'drive' && delivery.job.phase === 'alley';
      const up = perks(delivery.progress, WEATHER[weather] ? WEATHER[weather].grip : 1);
      const bikeOpts = { handling: settings.handling, auto: settings.auto, grip: up.grip, accel: up.accel, brake: up.brake };
      const opts = alley ? Object.assign(bikeOpts, { cruise: 22 / 3.6, limit: 42 / 3.6, edge: ALLEY_EDGE })
        : mode === 'drive' ? Object.assign(bikeOpts, { cruise: CRUISE_KMH / 3.6 }) : bikeOpts;
      const prevS = b.s;
      for (const e of stepBike(b, dt, input, opts)) emit(e);
      if (alley) { deliveryRules(dt, input); if (delivery.mode === 'drive') alleyRules(prevS); }
      else {
        traffic(dt); cityRules(prevS);
        if (mode === 'drive') deliveryRules(dt, input);
      }
    } else { // 메뉴 뒤 배경: 천천히 흘러가는 길
      b.v = 9; b.s += b.v * dt; b.d += (1.75 - b.d) * Math.min(1, dt); b.lean *= 0.95; b.psi = 0; b.steer = 0; b.accel = 0; b.rpm = 0.3; b.scrape = 0;
      for (const c of cars) { c.s += c.v * dt; c.rel = undefined; if (c.s - b.s < -22 || c.s - b.s > 420) placeCar(c, b.s + 210 + rand() * 150); }
    }
    state.comboT -= dt;
    state.shake = Math.max(0, state.shake - dt * 2.4);
    state.flash = Math.max(0, state.flash - dt * 1.8);
    for (const p of state.pops) p.t -= dt;
    state.pops = state.pops.filter(p => p.t > 0);
    state.rpm = b.rpm;
    const z = zoneAt(b.s);
    if (z.i !== state.zoneI) {
      state.zoneI = z.i;
      if (mode === 'free' && state.pot > 0) { state.banked += state.pot; pop('구간 통과! ' + won(state.pot) + ' 확정', [120, 240, 170]); state.pot = 0; emit('bank'); }
      emit('zone');
    }
    updateChunks(b.s);
    const inAlley = b.s >= ALLEY - 1000;
    for (const c of cars) {
      c.mesh.position.set(centerX(c.s) + c.d, 0, -c.s);
      c.mesh.rotation.y = -Math.atan(slope(c.s));
      c.mesh.visible = !inAlley && c.s - b.s < 380;
    }
    city.update(inAlley ? -1000 : b.s, state.t);
    atmosphere(dt, z.z);
    placeCamera(dt);
    effects(dt);
    halos();
    // 핸들: 조향 입력만큼 비튼다
    bars.position.set(-b.steer * 5, -45 + Math.abs(b.steer) * 2, 0);
    bars.rotation.z = b.steer * 0.07;
    const bob = (Math.sin(state.t * (26 + b.rpm * 30)) * (0.5 + b.rpm * 0.6) + (b.scrape ? Math.sin(state.t * 90) * 3 : 0)) * (H / 480);
    cockpit.position.set(W / 2 - b.lean * 16 * (H / 480), H + bob + 4, 0);
    cockpit.rotation.z = b.lean * 0.07;
    const menuOn = delivery.inMenu();
    cockpit.visible = !menuOn; hudQ.visible = !menuOn;
    menuQ.visible = menuOn; shadeQ.visible = menuOn;
    if (menuOn) delivery.draw(); else { drawDash(z); drawHud(z); }
  }

  function jumpZone() {
    const b = state.bike, z = zoneAt(b.s);
    b.s += z.left - 30; b.inv = 2; b.psi = 0; b.d = 1.75;
    resetTraffic(b.s); updateChunks(b.s);
  }
  function place(s) { // 점검·미리보기용: 원하는 거리에서 시작
    const b = state.bike; b.s = s; state.zoneI = zoneAt(s).i; resetTraffic(s); updateChunks(s); atmosphere(0, zoneAt(s).z, true);
  }

  resize(270, 480);
  resetTraffic(0); updateChunks(0); atmosphere(0, ZONES[0], true);
  return { scene, camera, overlay, overlayCamera, resize, update, state, events, settings, jumpZone, place, resetTraffic, cars, zoneAt, delivery, tap, city };
}

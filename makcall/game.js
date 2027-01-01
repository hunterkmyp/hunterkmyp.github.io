// 막콜 본편: 도로, 구역, 차량, 운전석, 규칙. 그래픽 효과는 gfx.js가 맡는다.
import { Panel } from './panel.js';
import { createDelivery, won, CRUISE_KMH, MENU_W, MENU_H, WIDE_W, WIDE_H, WEATHER, BUILDINGS, KINDS } from './delivery.js';
import { LANES, ROAD_HALF, BIKE_HALF, ALLEY, ALLEY_EDGE, centerX, slope, curvature, newBike, stepBike } from './ride.js';
import { createCity, crossNear, signalAt, STOP_BACK } from './city.js';
import { PAINTS, BIKES } from './progress.js';
import { createGfx, lin, QUALITY, LAMPS } from './gfx.js';

export const ZONES = [
  { key: 'city',   name: '새빛대로',   hour: '18:12', len: 1100, top: [66, 72, 122],   hor: [250, 170, 112], fog: [196, 134, 118], near: 40, far: 330, amb: [1, 0.94, 0.9],    wet: 0.45, rain: 0, lamp: [255, 208, 140], bgm: 'dusk', sd: [0.5, 0.36, -0.8], sc: [255, 176, 104], si: 3.0, am: 0.85, ni: 0.25, ex: 0.86, cov: 0.5 },
  { key: 'tunnel', name: '긴고개터널', hour: '03:05', len: 900,  top: [24, 16, 14],    hor: [70, 46, 32],    fog: [78, 50, 34],    near: 25, far: 280, amb: [1, 0.92, 0.84],    wet: 0.35, rain: 0, lamp: [255, 176, 72],  bgm: 'night', sd: [0.2, 0.9, -0.3], sc: [255, 190, 120], si: 0, am: 0.22, ni: 0.9, ex: 0.95, cov: 0.6 },
  { key: 'river',  name: '강변길',     hour: '04:19', len: 1200, top: [12, 18, 46],    hor: [86, 104, 158],  fog: [52, 66, 112],   near: 20, far: 270, amb: [0.56, 0.62, 0.84], wet: 1.0,  rain: 1, lamp: [222, 234, 255], bgm: 'night', sd: [-0.32, 0.5, -0.8], sc: [150, 176, 240], si: 0.5, am: 0.62, ni: 1, ex: 1.05, cov: 0.44 },
  { key: 'hills',  name: '솔마루길',   hour: '05:54', len: 1200, top: [134, 144, 188], hor: [248, 212, 188], fog: [204, 186, 196], near: 30, far: 300, amb: [0.92, 0.9, 0.96],  wet: 0.6,  rain: 0, lamp: [255, 238, 210], bgm: 'dawn', sd: [-0.55, 0.34, -0.76], sc: [255, 206, 160], si: 2.7, am: 0.9, ni: 0.1, ex: 0.84, cov: 0.5 },
];
const LOOP = ZONES.reduce((a, z) => a + z.len, 0);
export const ALLEY_ZONE = { key: 'alley', name: '아파트', hour: '23:40', len: 1e9, top: [28, 34, 72], hor: [128, 104, 138], fog: [88, 76, 112], near: 26, far: 220, amb: [0.82, 0.82, 0.94], wet: 0.3, rain: 0, lamp: [255, 214, 160], bgm: 'dawn', sd: [-0.4, 0.6, -0.5], sc: [150, 172, 236], si: 0.55, am: 0.95, ni: 1, ex: 1.05, cov: 0.52 };
// 도착지와 지름길 골목의 분위기
export const PLACES = {
  apt: ALLEY_ZONE,
  house: Object.assign({}, ALLEY_ZONE, { kind: 'house', name: '달맞이길', hour: '22:50', top: [26, 30, 66], hor: [146, 104, 104], fog: [92, 70, 84], lamp: [255, 206, 140], am: 0.85 }),
  market: Object.assign({}, ALLEY_ZONE, { kind: 'market', name: '밤시장', hour: '21:30', top: [34, 26, 54], hor: [170, 104, 78], fog: [112, 72, 60], lamp: [255, 190, 110], am: 1.05, wet: 0.7, bgm: 'dusk' }),
  office: Object.assign({}, ALLEY_ZONE, { kind: 'office', name: '새별타워', hour: '00:20', top: [16, 26, 60], hor: [78, 106, 150], fog: [52, 72, 108], lamp: [214, 232, 255], am: 0.9, wet: 0.6, bgm: 'night' }),
};
let place_ = 'apt';
export const SHORT_LEN = 175; // 지름길 골목의 길이(m)
/** n동 입구의 위치(단지 시작부터 m) */
export const dongAt = n => 45 + (n - 101) * 30;
export const BUMPS = [30, 62, 94, 126, 158];
export function zoneAt(s) {
  if (s >= ALLEY - 1000) return { i: ZONES.length, z: PLACES[place_], into: s - ALLEY, left: 1e9 };
  let p = ((s % LOOP) + LOOP) % LOOP;
  for (let i = 0; i < ZONES.length; i++) { if (p < ZONES[i].len) return { i, z: ZONES[i], into: p, left: ZONES[i].len - p }; p -= ZONES[i].len; }
  return { i: 0, z: ZONES[0], into: 0, left: ZONES[0].len };
}

const CHUNK = 48, BEHIND = 1;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (b - a) * t;
const hash = (a, b) => { let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

export function createGame(THREE, font, saved, renderer) {
  THREE.ColorManagement.enabled = false; // 색은 직접 선형으로 바꾸고, 마지막 후처리에서 화면 색으로 되돌린다
  const fx = createGfx(THREE, renderer);
  const settings = Object.assign({ handling: 'normal', auto: true, shake: true, traffic: 1, quality: 'high', autoQ: true, blur: true, chunky: false }, saved || {});
  const events = [];
  const emit = e => events.push(e);
  let seed = 4021;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  // ---------- 도형 모으기 ----------
  function builder(raw) { // raw: 화면 위 그림(운전석)은 색을 바꾸지 않고 그대로
    const pos = [], col = [], ex = []; // ex: 길 위 자리(좌우 m, 진행 m). 아스팔트만 쓴다
    const tri = (a, b, c, ca, cb, cc) => {
      pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      for (const k of [ca, cb || ca, cc || ca]) { if (raw) col.push(k[0] / 255, k[1] / 255, k[2] / 255); else col.push(lin(k[0]), lin(k[1]), lin(k[2])); }
    };
    const quad = (p0, p1, p2, p3, c, c1) => { // c1이 있으면 p2,p3 쪽 색
      tri(p0, p1, p2, c, c, c1 || c); tri(p0, p2, p3, c, c1 || c, c1 || c);
    };
    const shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
    const box = (x, y, z, w, h, d, c) => { // x,z는 중심, y는 바닥
      const a = x - w / 2, b = x + w / 2, t = y + h, n = z + d / 2, f = z - d / 2;
      quad([a, y, n], [b, y, n], [b, t, n], [a, t, n], c); // 앞뒤·옆 밝기는 이제 진짜 빛이 정한다
      quad([b, y, f], [a, y, f], [a, t, f], [b, t, f], c);
      quad([a, y, f], [a, y, n], [a, t, n], [a, t, f], c);
      quad([b, y, n], [b, y, f], [b, t, f], [b, t, n], c);
      quad([a, t, n], [b, t, n], [b, t, f], [a, t, f], c);
    };
    // 위로 갈수록 좁아지는 상자: ix 좌우, inN 뒤쪽(+z), inF 앞쪽(-z)이 들어간 정도
    const taper = (x, y, z, w, h, d, ix, inN, inF, c, side) => {
      const a = x - w / 2, b = x + w / 2, t = y + h, n = z + d / 2, f = z - d / 2, a1 = a + ix, b1 = b - ix, n1 = n - inN, f1 = f + inF, k = side || c;
      quad([a, y, n], [b, y, n], [b1, t, n1], [a1, t, n1], k); quad([b, y, f], [a, y, f], [a1, t, f1], [b1, t, f1], k);
      quad([a, y, f], [a, y, n], [a1, t, n1], [a1, t, f1], k); quad([b, y, n], [b, y, f], [b1, t, f1], [b1, t, n1], k);
      quad([a1, t, n1], [b1, t, n1], [b1, t, f1], [a1, t, f1], c);
    };
    const wheel = (x, y, z, r, w, c = [16, 16, 20]) => { // 둥근 바퀴와 휠
      const p = (i, dx, q) => [x + dx, y + Math.sin(i / 14 * Math.PI * 2) * r * q, z + Math.cos(i / 14 * Math.PI * 2) * r * q];
      for (let i = 0; i < 14; i++) {
        quad(p(i, -w / 2, 1), p(i, w / 2, 1), p(i + 1, w / 2, 1), p(i + 1, -w / 2, 1), c);
        for (const sd of [-w / 2, w / 2]) { quad(p(i, sd, 1), p(i + 1, sd, 1), p(i + 1, sd, 0.62), p(i, sd, 0.62), c); tri(p(i, sd * 0.9, 0.62), p(i + 1, sd * 0.9, 0.62), [x + sd * 0.9, y, z], i % 2 ? [120, 124, 134] : [70, 72, 80]); }
      }
    };
    const geometry = () => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      if (ex.length) { const a = new THREE.Float32BufferAttribute(ex, 2); g.setAttribute('aR', a); g.setAttribute('uv', a); }
      g.computeVertexNormals(); g.computeBoundingSphere();
      return g;
    };
    return { tri, quad, box, taper, wheel, shade, geometry, ex, count: () => pos.length / 9 };
  }

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x000000, 30, 300);
  // 도로가 길어져도 떨림이 없게, 바이크 근처가 늘 0 근처가 되도록 세상 전체를 옮긴다(world)
  const world = new THREE.Group(); scene.add(world);
  let origin = 0;
  const camera = new THREE.PerspectiveCamera(75, 270 / 480, 0.3, 900);
  camera.rotation.order = 'YXZ';
  world.add(camera);
  const steady = new THREE.Object3D(); steady.rotation.order = 'YXZ'; world.add(steady); // 흔들림을 뺀 카메라 자리(속도 번짐용)

  const mat = fx.mats;
  // ---------- 빛 ----------
  const sun = new THREE.DirectionalLight(0xffffff, 1), hemi = new THREE.HemisphereLight(0xffffff, 0x404040, 1);
  sun.castShadow = true; sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.06; sun.shadow.radius = 2.5;
  Object.assign(sun.shadow.camera, { left: -52, right: 52, top: 52, bottom: -52, near: 1, far: 260 });
  scene.add(sun, sun.target, hemi);

  // ---------- 하늘과 먼 풍경 ----------
  const sky = fx.sky; scene.add(sky);
  const skyline = (() => {
    const b = builder();
    for (let i = 0; i < 90; i++) {
      const a = i / 90 * Math.PI * 2, r = 360 + hash(i, 3) * 60, w = 14 + hash(i, 2) * 16, h = 10 + hash(i, 5) ** 2 * 58;
      b.box(Math.sin(a) * r, -2, -Math.cos(a) * r, w, h, w, [255, 255, 255]);
    }
    const m = new THREE.Mesh(b.geometry(), fx.skylineM);
    m.renderOrder = -9; m.frustumCulled = false; scene.add(m); return m;
  })();
  scene.add(fx.lampBeams, fx.rain, fx.snow, fx.puffs, fx.trail);
  world.add(fx.headBeam);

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
  const halo = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: haloTex, fog: false, ...fx.ADD }), HALOS);
  halo.frustumCulled = false; halo.renderOrder = 5; scene.add(halo);
  const hm = new THREE.Matrix4(), hv = new THREE.Vector3(), hs = new THREE.Vector3(), hc = new THREE.Color();

  // ---------- 가게 간판 그림(이름은 모두 지어낸 것) ----------
  const SIGNS = [['든든국밥', 0], ['달빛치킨', 1], ['불꽃마라', 2], ['동네분식', 3], ['새벽죽집', 4], ['골목피자', 1], ['한밤족발', 2], ['눈꽃빙수', 5], ['바다초밥', 5], ['별빛약국', 0], ['구름빵집', 3], ['늘봄꽃집', 0], ['오늘커피', 4], ['한결문구', 5], ['달팽이세탁', 6], ['미소미용실', 1]];
  mat.sign.map = (() => {
    const C = [[[26, 110, 84], [255, 255, 255]], [[196, 44, 44], [255, 240, 200]], [[36, 30, 36], [255, 90, 70]], [[242, 186, 36], [60, 32, 20]], [[240, 236, 224], [70, 44, 30]], [[36, 84, 176], [255, 255, 255]], [[232, 236, 240], [30, 90, 170]]];
    const p = new Panel(THREE, font, 90, 24 * SIGNS.length);
    SIGNS.forEach(([name, c], i) => { p.rect(0, i * 24, 90, 24, C[c][0]); p.rect(0, i * 24 + 22, 90, 2, C[c][0].map(v => v * 0.6)); p.text(name, 45, i * 24 + 4, C[c][1], 1, 1, false); });
    for (let i = 0; i < p.data.length; i += 4) for (let k = 0; k < 3; k++) p.data[i + k] = lin(p.data[i + k]) * 255; // 선형 색으로
    p.flush(); return p.tex;
  })();

  // ---------- 도로 조각(chunk) ----------
  const chunks = new Map();
  let forkS = 0; // 지금 배달의 지름길 입구(없으면 0)
  let weather = null; // 배달 중 날씨(clear·rain·fog·snow). null이면 구역 기본값
  const city = createCity({ THREE, builder, scene: world, mat, hash });
  function buildChunk(n) {
    const s0 = n * CHUNK, x0 = centerX(s0), { z } = zoneAt(s0 + CHUNK / 2);
    const snowy = weather === 'snow' && z.key !== 'tunnel';
    const wet = weather === 'rain' && z.key !== 'tunnel' ? 1 : weather === 'clear' ? z.wet * 0.6 : z.wet;
    const snow = (c, k) => (snowy ? c.map(v => v + (228 - v) * k) : c);
    const nearCross = (s, half) => z.key === 'city' && crossNear(s, half) !== null;
    const B = { solid: builder(), road: builder(), mark: builder(), ground: builder(), walk: builder(), tile: builder(), glass: builder(), water: builder(), glow: builder(), lamp: builder(), shop: builder(), sign: builder(), ref: builder() }, lamps = [], plants = { leaf: [], needle: [], tuft: [] };
    const { solid, ground, walk, mark, tile, glass, water, glow, ref } = B;
    const P = (s, d, y) => [centerX(s) - x0 + d, y, -(s - s0)];
    const strip = (b, d0, d1, y0, y1, a, c, col, c1) => b.quad(P(a, d0, y0), P(a, d1, y1), P(c, d1, y1), P(c, d0, y0), col, c1);
    const lane_ = (d0, d1, y, a, c, col) => { strip(B.road, d0, d1, y, y, a, c, col); B.road.ex.push(d0, a - s0, d1, a - s0, d1, c - s0, d0, a - s0, d1, c - s0, d0, c - s0); };
    const STEP = 4;
    const tun = z.key === 'tunnel';
    const asphalt = snow(tun ? [72, 66, 66] : z.key === 'city' ? [80, 72, 78] : z.key === 'river' ? [58, 62, 78] : [98, 94, 108], 0.2);
    if (z.key === 'alley') return buildAlley(s0, B, lamps, plants, P, strip, lane_, snow, wet);
    for (let a = s0; a < s0 + CHUNK; a += STEP) {
      const c = a + STEP;
      for (let lane = 0; lane < 4; lane++) {
        const d0 = -ROAD_HALF + lane * 3.5;
        lane_(d0, d0 + 3.5, 0, a, c, asphalt);
      }
      lane_(-8.2, -ROAD_HALF, 0, a, c, solid.shade(asphalt, 0.85));
      lane_(ROAD_HALF, 8.2, 0, a, c, solid.shade(asphalt, 0.85));
    }
    const paint = (d, w, a, c, col) => strip(mark, d - w / 2, d + w / 2, 0.012, 0.012, a, c, col);
    const white = [226, 224, 218];
    const fork = s => forkS > 0 && Math.abs(s - forkS) < 9; // 지름길 입구: 오른쪽이 트여 있다
    for (let a = s0; a < s0 + CHUNK; a += STEP) {
      paint(-7.0, 0.16, a, a + STEP, white); if (!fork(a + 2)) paint(7.0, 0.16, a, a + STEP, white);
      if (!nearCross(a + 2, STOP_BACK)) { paint(-0.14, 0.12, a, a + STEP, [226, 172, 44]); paint(0.14, 0.12, a, a + STEP, [226, 172, 44]); } // 중앙선
      if (fork(a + 2)) lane_(8.2, 60, 0.005, a, a + STEP, asphalt);
    }
    if (forkS > 0) for (let k = 1; k < 7; k++) { // 바닥 화살표
      const a = forkS - 9 - k * 9; if (a < s0 || a >= s0 + CHUNK || nearCross(a, STOP_BACK)) continue;
      strip(mark, 5.15, 5.35, 0.013, 0.013, a, a + 2.4, [120, 230, 180]); mark.tri(P(a + 2.2, 5.0, 0.013), P(a + 3.2, 6.4, 0.013), P(a + 2.2, 5.9, 0.013), [120, 230, 180]);
    }
    for (let a = s0; a < s0 + CHUNK; a += 8) if (!nearCross(a + 2, STOP_BACK)) for (const d of [-3.5, 3.5]) paint(d, 0.16, a, a + 3.4, white);
    if (z.key === 'city') for (let k = Math.floor(s0 / 4); k * 4 < s0 + CHUNK; k++) { // 교차로: 가로 도로, 정지선, 횡단보도
      const a = k * 4, c = crossNear(a + 2, 6.5);
      if (c !== null) for (const sd of [-1, 1]) lane_(sd * 8.2, sd * 46, 0.0, a, a + 4, snow(solid.shade(asphalt, 0.94), 0.1));
    }
    if (z.key === 'city') for (let a = s0; a < s0 + CHUNK; a++) if (crossNear(a, 0.5) !== null) {
      const c = crossNear(a, 0.5);
      strip(mark, 0.4, 6.7, 0.014, 0.014, c - STOP_BACK - 0.35, c - STOP_BACK + 0.35, white); strip(mark, -6.7, -0.4, 0.014, 0.014, c + STOP_BACK - 0.35, c + STOP_BACK + 0.35, white); // 정지선
      for (const at of [c - 10.6, c + 7]) for (let d = -6.4; d < 6.5; d += 1.2) paint(d, 0.55, at, at + 3, white); // 횡단보도
    }

    // 지면 반사: 길 위에 길게 늘어난 빛
    const reflect = (s, d, col, len, w) => {
      if (wet <= 0 || snowy) return;
      const c = solid.shade(col, 0.5 * wet), o = [0, 0, 0];
      ref.quad(P(s - len, d - w, 0.035), P(s - len, d + w, 0.035), P(s, d + w * 0.5, 0.035), P(s, d - w * 0.5, 0.035), o, c);
      ref.quad(P(s, d - w * 0.5, 0.035), P(s, d + w * 0.5, 0.035), P(s + len * 0.5, d + w, 0.035), P(s + len * 0.5, d - w, 0.035), c, o);
    };
    const lampAt = (s, d, y, size) => { const p = P(s, d, y); lamps.push([p[0] + x0, p[1], p[2] - s0, z.lamp, size]); };

    if (tun) {
      for (let a = s0; a < s0 + CHUNK; a += STEP) {
        const c = a + STEP;
        for (const sd of [-1, 1]) {
          strip(solid, sd * 8.2, sd * 8.9, 0, 0.7, a, c, [150, 128, 108]);
          strip(tile, sd * 8.9, sd * 9.0, 0.7, 2.0, a, c, [196, 160, 118]);
          strip(tile, sd * 9.0, sd * 9.01, 2.0, 2.3, a, c, [60, 116, 150]);
          strip(tile, sd * 9.01, sd * 8.6, 2.3, 4.8, a, c, [204, 184, 156]);
          strip(solid, sd * 8.6, sd * 5.0, 4.8, 6.8, a, c, [128, 112, 98]);
        }
        strip(solid, -5, 5, 6.8, 6.8, a, c, (a / STEP) % 3 ? [98, 88, 80] : [118, 104, 92]);
      }
      for (let a = s0 + 6; a < s0 + CHUNK; a += 16) {
        for (const d of [-3.6, 3.6]) {
          strip(B.lamp, d - 0.14, d + 0.14, 6.6, 6.6, a, a + 2.4, [255, 204, 112]);
          lampAt(a + 1.2, d, 6.45, 1.9);
          reflect(a, d, [255, 170, 80], 7, 0.35);
        }
      }
    } else {
      const city = z.key === 'city', river = z.key === 'river', hills = z.key === 'hills';
      for (let a = s0; a < s0 + CHUNK; a += STEP) {
        const c = a + STEP;
        if (city) {
          for (const sd of [-1, 1]) strip(ground, sd * 12.8, sd * 110, -0.06, -0.06, a, c, [122, 112, 104]);
          if (!nearCross(a + 2, 6.5)) for (const sd of [-1, 1]) { strip(walk, sd * 8.35, sd * 12.8, 0.18, 0.18, a, c, [158, 148, 144]); strip(solid, sd * 8.2, sd * 8.35, 0.18, 0.18, a, c, [196, 190, 184]); strip(solid, sd * 8.2, sd * 8.2, 0, 0.18, a, c, [190, 184, 178]); }
        } else {
          for (const sd of [-1, 1]) {
            if (sd > 0 && fork(a + 2)) continue;
            strip(solid, sd * 8.3, sd * 8.3, 0.55, 0.95, a, c, river ? [150, 160, 190] : [172, 168, 178]);
            strip(solid, sd * 8.45, sd * 8.45, 0, 0.55, a, a + 0.3, [84, 86, 102]);
          }
          if (river) {
            strip(ground, -90, -8.2, -0.4, -0.1, a, c, [34, 44, 62]);
            strip(ground, 8.2, 14, -0.1, -0.8, a, c, [52, 58, 70]);
            strip(water, 14, 300, -0.8, -0.8, a, c, [22, 36, 58]);
          } else {
            for (const sd of [-1, 1]) {
              strip(ground, sd * 8.2, sd * 34, -0.05, -0.4, a, c, [92, 116, 72]); strip(ground, sd * 34, sd * 90, -0.4, 5 + hash(Math.floor(a / 16), sd) * 0.01, a, c, [84, 108, 70]);
              for (let g = 0; g < 5; g++) { const h = hash(a * 5 + g, sd * 3), d = sd * (9 + h * h * 16), q = P(a + hash(g, a) * STEP, d, 0); if (d < 0 || !fork(a)) plants.tuft.push([q[0], -0.1, q[2], 0.7 + h * 0.5, 0.35 + hash(g * 7, a) * 0.5, [120 + h * 50, 146, 70], h * 6]); }
            }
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
          solid.box(p[0], hgt, p[2], w + 0.3, 0.5, 14.7, solid.shade(col, 0.72)); // 옥상 난간
          if (hash(n + j, sd * 13) < 0.5) { solid.box(p[0] + sd, hgt + 0.5, p[2] + 2, 2.4, 1.6, 2.4, [128, 132, 140]); solid.box(p[0] - sd * 1.4, hgt + 0.5, p[2] - 3, 1.2, 1.1, 1.8, [150, 152, 156]); } // 물탱크·실외기
          const face = (s1, s2, y1, y2, c, b = glow) => b.quad(P(s1, inner - sd * 0.06, y1), P(s2, inner - sd * 0.06, y1), P(s2, inner - sd * 0.06, y2), P(s1, inner - sd * 0.06, y2), c);
          // 1층 가게와 간판
          for (let k = 0; k < 4; k++) {
            const a = s - 7 + k * 3.5, h = hash(n * 11 + j * 4 + k, sd);
            face(a + 0.25, a + 3.2, 0.3, 2.5, [255, 222 - h * 30, 160 - h * 40], B.shop); { const u = h * 97 | 0; const e = [[u, 0], [u + 1, 0], [u + 1, 1], [u, 1]]; for (const i of [0, 1, 2, 0, 2, 3]) B.shop.ex.push(...e[i]); }
            face(a + 1.6, a + 1.8, 0.3, 2.5, [80, 66, 62], solid); { const q = P(a + 1.72, inner - sd * 0.5, 0); solid.box(q[0], 2.58, q[2], 1.0, 0.1, 3.2, solid.shade(signs[(h * 5) | 0], 0.8)); } // 차양
            // 간판: 한글 가게 이름. 진행 방향에서 바로 읽히게 좌우를 맞춘다
            const si = (hash(n * 13 + k, j * 7 + sd) * SIGNS.length) | 0, v0 = si / SIGNS.length, v1 = (si + 1) / SIGNS.length;
            const e = sd > 0 ? [[0, v1], [1, v1], [1, v0], [0, v0]] : [[1, v1], [0, v1], [0, v0], [1, v0]];
            face(a + 0.15, a + 3.35, 2.72, 3.72, [255, 255, 255], B.sign); for (const i of [0, 1, 2, 0, 2, 3]) B.sign.ex.push(...(sd > 0 ? [1 - e[i][0], e[i][1]] : [1 - e[i][0], e[i][1]]));
            if (k === 0 && hash(n * 5, j + sd) < 0.7) { // 튀어나온 세로 간판
              const q = P(a, inner - sd * 0.55, 0), c1 = signs[(h * 5) | 0]; solid.box(q[0], 4.2, q[2], 1.0, 3.2, 0.22, [50, 52, 60]);
              for (const o of [0.13, -0.13]) glow.quad([q[0] - 0.42, 4.3, q[2] + o], [q[0] + 0.42, 4.3, q[2] + o], [q[0] + 0.42, 7.3, q[2] + o], [q[0] - 0.42, 7.3, q[2] + o], c1);
              for (let g = 0; g < 3; g++) for (const o of [0.15, -0.15]) glow.quad([q[0] - 0.24, 4.6 + g * 0.9, q[2] + o], [q[0] + 0.24, 4.6 + g * 0.9, q[2] + o], [q[0] + 0.24, 5.1 + g * 0.9, q[2] + o], [q[0] - 0.24, 5.1 + g * 0.9, q[2] + o], [250, 248, 240]);
            }
          }
          // 창문
          for (let y = 4.6; y + 1.6 < hgt; y += 2.9) for (let a = s - 6.6; a < s + 6; a += 2.4) {
            const lit = hash((a * 10) | 0, (y * 7 + sd) | 0) < 0.34;
            face(a, a + 1.5, y, y + 1.55, lit ? [255, 190 + hash(a | 0, y | 0) * 40, 134] : [58, 70, 92], lit ? glow : glass);
            face(a - 0.12, a + 1.62, y - 0.16, y, solid.shade(col, 0.8), solid); // 창틀 받침
          }
        }
        for (let a = s0 + 5; a < s0 + CHUNK; a += 12) if (!nearCross(a, 14)) for (const sd of [-1, 1]) { // 은행나무
          const p = P(a, sd * 9.2, 0), h = hash((a * 3) | 0, sd);
          solid.box(p[0], 0.2, p[2], 0.26, 2.4, 0.26, [96, 70, 56]);
          plants.leaf.push([p[0], 3.7 + h * 0.5, p[2], 3.1 + h * 0.5, 3.4 + h, [250 - h * 20, 184 - h * 34, 40], h * 6]); // 노란 은행잎
        }
      }
      if (hills) {
        for (const sd of [-1, 1]) for (let j = 0; j < 12; j++) {
          const h = hash(n * 17 + j, sd), s = s0 + j * 4 + h * 3, open = sd > 0 && fork(s), d = sd * (10.5 + hash(n + j * 7, sd * 3) * 20), p = P(s, d, 0);
          if (open) continue;
          const tall = 4 + h * 5;
          solid.box(p[0], -0.4, p[2], 0.2, tall * 0.4, 0.2, [84, 66, 54]);
          if (hash(j, n + sd) < 0.72) plants.needle.push([p[0], tall * 0.55, p[2], 2.6 + h * 1.8, tall, [74 + h * 26, 112 + h * 24, 78], h * 6]);
          else plants.leaf.push([p[0], tall * 0.6, p[2], 3.2 + h, 3.4 + h, [212, 120 + h * 50, 52], h * 6]); // 물든 활엽수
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
          solid.box(p[0], -0.8, p[2], 10, hgt, 10, [48, 58, 84]);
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
        B.lamp.box(head[0], 6.75, head[2], 0.6, 0.16, 0.36, z.lamp);
        lampAt(a, sd * 7.1, 6.75, city ? 1.6 : 2.4);
        reflect(a, sd * 5.8, z.lamp, city ? 8 : 12, 0.4);
      }
    }
    return finishChunk(s0, B, lamps, plants);
  }
  function finishChunk(s0, B, lamps, plants) {
    const group = new THREE.Group();
    group.position.set(centerX(s0), 0, -s0);
    const order = { road: 0, ground: 0, walk: 0, water: 0, solid: 1, tile: 1, glass: 1, mark: 2, glow: 2, lamp: 2, shop: 2, sign: 2, ref: 3 };
    for (const k in B) {
      if (!B[k].count()) continue;
      const mesh = new THREE.Mesh(B[k].geometry(), k === 'ref' ? mat.reflect : mat[k]);
      mesh.renderOrder = order[k]; mesh.castShadow = k === 'solid'; mesh.receiveShadow = true; group.add(mesh);
    }
    for (const k in plants) if (plants[k].length) group.add(fx.plantMesh(k, plants[k]));
    world.add(group);
    return { group, lamps };
  }
  // 아파트 단지 골목: 좁은 길, 주차장 선, 과속방지턱, 양옆 아파트
  function buildAlley(s0, B, lamps, plants, P, strip, lane_, snow, wet) {
    const { solid, ground, walk, mark, glass, glow, ref } = B;
    const kind = place_, lamp = PLACES[kind].lamp;
    for (let a = s0; a < s0 + CHUNK; a += 4) {
      lane_(-4, 4, 0, a, a + 4, [92, 90, 98]);
      for (const sd of [-1, 1]) {
        strip(solid, sd * 4, sd * 4.3, 0.16, 0.16, a, a + 4, [184, 180, 178]); strip(solid, sd * 4, sd * 4, 0, 0.16, a, a + 4, [170, 166, 166]);
        strip(walk, sd * 4.3, sd * 24, 0.14, 0.14, a, a + 4, [140, 136, 138]);
        if (kind === 'market') continue;
        if (kind === 'house') { strip(solid, sd * 5.4, sd * 5.4, 0.14, 1.5, a, a + 4, [150, 104, 84]); strip(solid, sd * 5.3, sd * 5.6, 1.5, 1.5, a, a + 4, [190, 180, 170]); continue; }
        for (let g = 0; g < 4; g++) { const h = hash(a + g * 9, sd), q = P(a + g, sd * (6.9 + h * 0.8), 0); plants.leaf.push([q[0], 0.62, q[2], 1.1 + h * 0.4, 0.95 + h * 0.4, [80 + h * 30, 122, 70], h * 6]); }
        strip(solid, sd * 6.6, sd * 6.6, 0.14, 0.42, a, a + 4, [150, 128, 112]); // 화단
      }
    }
    for (let a = s0; a < s0 + CHUNK; a += 6) strip(mark, -0.07, 0.07, 0.012, 0.012, a, a + 3, [214, 176, 70]);
    const first = s0 - ALLEY, last = first + CHUNK;
    for (const b of BUMPS) if (b >= first && b < last) for (let d = -4; d < 4; d += 1) strip(mark, d, d + 1, 0.09, 0.09, ALLEY + b - 0.45, ALLEY + b + 0.45, (d + 4) % 2 ? [236, 190, 40] : [44, 40, 46]);
    if (kind !== 'apt') sideBuildings(kind, first, last, B, P, lamps, plants, s0);
    else for (let m = -1; m < 10; m++) for (const sd of [-1, 1]) {
      const into = 45 + m * 30 + (sd < 0 ? 15 : 0);
      if (into < first || into >= last) continue;
      const s = ALLEY + into, p = P(s, sd * 14, 0), h = 30 + hash(m, sd) * 8, col = [[196, 186, 178], [176, 180, 194], [200, 180, 164]][(hash(m, sd * 3) * 3) | 0];
      solid.box(p[0], 0, p[2], 8, h, 23, col);
      const x = sd * 9.94;
      const face = (s1, s2, y1, y2, c, b) => b.quad(P(s1, x, y1), P(s2, x, y1), P(s2, x, y2), P(s1, x, y2), c);
      for (let y = 4; y + 2 < h; y += 3) for (let a = s - 10.6; a < s + 10; a += 3) {
        const lit = hash((a * 10) | 0, (y * 3 + sd) | 0) < 0.28;
        face(a, a + 1.9, y, y + 1.5, lit ? [255, 200 + hash(a | 0, y | 0) * 34, 140] : [58, 66, 88], lit ? glow : glass);
        if ((y | 0) % 2 === 0) face(a - 0.3, a + 2.2, y - 0.5, y - 0.1, solid.shade(col, 1.12), solid); // 발코니
      }
      face(s - 1.6, s + 1.6, 0.14, 3, [255, 224, 170], glow); // 1층 출입구
      face(s - 0.06, s + 0.06, 0.14, 3, [70, 60, 60], solid);
      face(s - 10.6, s + 10.6, 3.2, 3.6, solid.shade(col, 0.7), solid);
    }
    for (let a = Math.ceil(first / 22) * 22; a < last; a += 22) for (const sd of [-1, 1]) {
      const p = P(ALLEY + a, sd * 5.2, 0);
      solid.box(p[0], 0.14, p[2], 0.14, 3.6, 0.14, [66, 68, 84]);
      B.lamp.box(p[0], 3.7, p[2], 0.34, 0.24, 0.34, lamp);
      lamps.push([p[0], 3.8, p[2] - s0, lamp, 1.3]);
      if (wet > 0.5) ref.quad(P(ALLEY + a - 4, sd * 3, 0.035), P(ALLEY + a - 4, sd * 3.6, 0.035), P(ALLEY + a + 2, sd * 3.5, 0.035), P(ALLEY + a + 2, sd * 3.1, 0.035), [0, 0, 0], solid.shade(lamp, 0.3));
    }
    return finishChunk(s0, B, lamps, plants);
  }
  // 가게 앞면: 안쪽이 보이는 유리와 한글 간판. x는 벽 위치
  const PUT = [0, 1, 2, 0, 2, 3], WHITE = [255, 255, 255];
  function shopFront(B, P, x, sd, a, w, k, y = 0.14) {
    const u = (k * 97) | 0, si = (k * 7919 | 0) % SIGNS.length, v0 = si / SIGNS.length, v1 = (si + 1) / SIGNS.length, X = x - sd * 0.06;
    const quad = (b, y1, y2, c, uv) => { b.quad(P(a, X, y1), P(a + w, X, y1), P(a + w, X, y2), P(a, X, y2), c); for (const i of PUT) b.ex.push(...uv[i]); };
    quad(B.shop, y, y + 2.35, [255, 224, 164], [[u, 0], [u + 1, 0], [u + 1, 1], [u, 1]]);
    quad(B.sign, y + 2.5, y + 3.5, WHITE, sd > 0 ? [[1, v1], [0, v1], [0, v0], [1, v0]] : [[0, v1], [1, v1], [1, v0], [0, v0]]);
  }
  function sideBuildings(kind, first, last, B, P, lamps, plants, s0) {
    const { solid, glass, glow } = B, step = kind === 'market' ? 8 : kind === 'house' ? 13 : 30;
    for (let m = -6; m < 60; m++) for (const sd of [-1, 1]) {
      const into = m * step + (sd < 0 ? step / 2 : 0); if (into < first || into >= last) continue;
      const s = ALLEY + into, h1 = hash(m + 7, sd), h2 = hash(m * 3 + 1, sd * 5), inner = sd * (kind === 'market' ? 6.4 : kind === 'house' ? 7.4 : 12);
      const face = (s1, s2, y1, y2, c, b, off = 0.06) => b.quad(P(s1, inner - sd * off, y1), P(s2, inner - sd * off, y1), P(s2, inner - sd * off, y2), P(s1, inner - sd * off, y2), c);
      const wide = kind === 'office' ? 14 : 8, p = P(s, inner + sd * wide / 2, 0), len = step - (kind === 'office' ? 7 : kind === 'house' ? 1.6 : 0.2);
      const H = kind === 'market' ? 4.4 + h1 * 3.4 : kind === 'house' ? 6.6 + Math.floor(h1 * 2.4) * 2.8 : 34 + h1 * 26;
      const col = kind === 'market' ? [[150, 120, 100], [120, 112, 116], [168, 142, 110]][(h2 * 3) | 0] : kind === 'house' ? [[164, 92, 70], [186, 160, 132], [140, 84, 70], [196, 184, 170]][(h2 * 4) | 0] : [[70, 90, 116], [92, 100, 118], [60, 80, 96]][(h2 * 3) | 0];
      solid.box(p[0], 0, p[2], wide, H, len, col);
      if (kind === 'market') {
        for (let k = 0; k < 2; k++) shopFront(B, P, inner, sd, s - len / 2 + 0.15 + k * 3.9, 3.6, hash(m * 5 + k, sd * 3));
        const aw = [[206, 62, 56], [50, 130, 96], [226, 168, 50], [60, 96, 176]][(h1 * 4) | 0];
        for (let k = 0; k < 8; k++) B.solid.quad(P(s - len / 2 + k, inner, 2.62), P(s - len / 2 + k + 1, inner, 2.62), P(s - len / 2 + k + 1, inner - sd * 1.2, 2.2), P(s - len / 2 + k, inner - sd * 1.2, 2.2), k % 2 ? aw : [236, 232, 222]); // 줄무늬 차양
        for (let k = 0; k < 4; k++) { const q = P(s - 3 + k * 1.9, inner - sd * 0.8, 0), g = hash(m * 9 + k, sd), fr = [[220, 70, 50], [240, 170, 50], [110, 170, 70], [190, 90, 160]][(g * 4) | 0]; solid.box(q[0], 0.14, q[2], 0.9, 0.5, 1.3, [150, 112, 76]); for (let f = 0; f < 6; f++) solid.box(q[0] - 0.28 + (f % 3) * 0.28, 0.62, q[2] - 0.35 + (f >> 1) * 0.32, 0.22, 0.18, 0.22, fr); } // 과일 상자
        for (let y = 4.3; y + 1.2 < H; y += 2.6) for (let a = s - 3; a < s + 3; a += 2.4) face(a, a + 1.3, y, y + 1.1, hash(a * 9 | 0, y | 0) < 0.4 ? [255, 206, 140] : [58, 66, 88], hash(a * 9 | 0, y | 0) < 0.4 ? glow : glass);
      } else if (kind === 'house') {
        solid.box(p[0], H, p[2], wide + 0.4, 0.3, len + 0.4, solid.shade(col, 0.7)); if (h2 < 0.6) solid.box(p[0] + sd, H + 0.3, p[2] + 2, 1.8, 1.5, 1.8, [70, 120, 190]); // 파란 물탱크
        for (let y = 2.2; y + 1.4 < H; y += 2.8) for (let a = s - 4.6; a < s + 4; a += 3.1) { const lit = hash(a * 11 | 0, y * 3 | 0) < 0.36; face(a, a + 1.7, y, y + 1.3, lit ? [255, 206, 136] : [58, 66, 88], lit ? glow : glass); face(a - 0.15, a + 1.85, y - 0.18, y, [206, 200, 190], solid); }
        const q = P(s - 1, sd * 5.36, 0); solid.box(q[0], 0.14, q[2], 0.2, 1.9, 1.5, [70, 96, 88]); // 대문
        if (h1 > 0.4) plants.leaf.push([p[0] - sd * 4.9, 2.6, p[2] + 4, 2.6 + h1, 2.6 + h2, [150 + h2 * 80, 140, 60], h1 * 6]);
      } else {
        for (let y = 5; y + 2.6 < H; y += 3.4) { const row = hash(m * 7 + (y | 0), sd); for (let k = 0; k < 8; k++) { const a = s - len / 2 + 0.5 + k * (len - 1) / 8, lit = row > 0.45 && hash(k * 3 + m, y * 5 | 0) < 0.55; face(a, a + (len - 1) / 8 - 0.18, y, y + 2.7, lit ? [214, 232, 255] : [40, 58, 84], lit ? glow : glass); } }
        face(s - len / 2 + 0.5, s + len / 2 - 0.5, 0.2, 4, [46, 66, 92], glass); face(s - 2, s + 2, 0.2, 3.4, [255, 240, 214], glow, 0.1); face(s - len / 2, s + len / 2, 4.2, 4.5, [120, 210, 255], glow, 0.1); // 로비와 빛 띠
        solid.box(p[0], H, p[2], 5, 3, 7, [90, 96, 108]);
        for (const o of [-9, 9]) { const q = P(s + o, sd * 9, 0); solid.box(q[0], 0.14, q[2], 0.24, 2.4, 0.24, [84, 66, 54]); plants.leaf.push([q[0], 3.7, q[2], 3, 3.2, [90, 130, 70], h1 * 6]); }
      }
    }
    if (kind === 'market') for (let a = Math.ceil(first / 6) * 6; a < last; a += 6) { // 길을 가로지르는 전구 줄
      for (let k = 0; k <= 10; k++) { const d = -6.2 + k * 1.24, y = 4.6 - Math.sin(k / 10 * Math.PI) * 0.7, q = P(ALLEY + a, d, 0); B.lamp.box(q[0], y, q[2], 0.13, 0.16, 0.13, [255, 206, 130]); if (k < 10) { const y2 = 4.6 - Math.sin((k + 1) / 10 * Math.PI) * 0.7; solid.quad(P(ALLEY + a, d, y + 0.16), P(ALLEY + a, d + 1.24, y2 + 0.16), P(ALLEY + a, d + 1.24, y2 + 0.19), P(ALLEY + a, d, y + 0.19), [40, 36, 40]); } }
      if (a % 12 === 0) { const q = P(ALLEY + a, 0, 0); lamps.push([q[0], 4.2, q[2] - s0, [255, 200, 130], 0.9]); }
    }
  }
  function dropChunk(n) {
    const c = chunks.get(n); world.remove(c.group); chunks.delete(n);
    for (const m of c.group.children) if (m.isInstancedMesh) m.dispose(); else m.geometry.dispose(); // 나무 모양은 함께 쓰므로 남긴다
  }
  let built = 0;
  function updateChunks(s, all) {
    const AHEAD = QUALITY[settings.quality].ahead;
    if (Math.abs(s - origin) > 6000) origin = Math.floor(s / 1000) * 1000;
    world.position.z = origin; world.updateMatrixWorld(true);
    const cur = Math.floor(s / CHUNK);
    for (const n of [...chunks.keys()]) if (n < cur - BEHIND || n > cur + AHEAD) dropChunk(n);
    built = 0;
    for (let n = cur - BEHIND; n <= cur + AHEAD; n++) if (!chunks.has(n)) { chunks.set(n, buildChunk(n)); if (!all && ++built >= 1 && n > cur + 1) break; } // 한 번에 하나씩 만들어 끊김을 줄인다
  }

  // ---------- 차량 ----------
  const COLORS = [[232, 232, 238], [46, 50, 66], [154, 162, 178], [176, 42, 46], [54, 90, 154], [226, 144, 40]];
  const protos = new Map();
  function vehicleProto(type, ci) {
    const key = type + ci;
    if (protos.has(key)) return protos.get(key);
    const solid = builder(), glow = builder(), glass = builder(), ref = builder(), c = COLORS[ci];
    const spec = { car: [1.9, 4.5], suv: [2.0, 4.7], truck: [2.35, 6.6], bus: [2.55, 10], rider: [0.8, 1.9] }[type];
    const [w, len] = spec, rear = len / 2;
    const wheels = (zs, r) => { for (const z of zs) for (const x of [-w / 2 + 0.16, w / 2 - 0.16]) solid.wheel(x, r / 2, z, r / 2, 0.26); };
    if (type === 'rider') {
      solid.wheel(0, 0.31, 0.66, 0.31, 0.14); solid.wheel(0, 0.31, -0.68, 0.31, 0.12);
      solid.taper(0, 0.62, -0.62, 0.34, 0.62, 0.34, 0.06, 0, 0.16, [226, 96, 40]);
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
      glass.box(0, 1.75, rear + 0.01, w - 0.35, 0.95, 0.02, [44, 58, 86]); solid.box(0, 3.2, 0.6, w - 0.7, 0.22, 3.2, [206, 208, 212]);
      for (const x of [-w / 2 - 0.01, w / 2 + 0.01]) for (let z = -len / 2 + 1; z < len / 2 - 0.6; z += 1.5) glow.box(x, 1.75, z, 0.02, 0.85, 1.15, [232, 208, 150]);
      glow.box(0, 2.8, rear + 0.02, w - 1.0, 0.24, 0.02, [255, 184, 60]);
    } else if (type === 'truck') {
      wheels([-len / 2 + 1, len / 2 - 1.2], 0.8);
      solid.box(0, 0.75, 0.9, w, 2.1, len - 2.2, [208, 208, 204]);
      solid.taper(0, 0.6, -len / 2 + 0.95, w, 1.7, 1.9, 0.08, 0, 0.35, c);
      solid.box(0, 0.45, rear + 0.02, w, 0.22, 0.14, [66, 66, 74]);
      solid.box(0, 0.75, rear + 0.01, 0.06, 2.1, 0.02, [150, 150, 150]);
    } else {
      const tall = type === 'suv' ? 0.18 : 0;
      wheels([-len / 2 + 0.85, len / 2 - 0.9], 0.66);
      const cz = type === 'suv' ? 0.5 : 0.18, cl = type === 'suv' ? 3.0 : 2.5, cy = 0.94 + tall;
      solid.taper(0, 0.26, 0, w - 0.08, 0.36, len - 0.1, -0.04, -0.05, -0.05, c); // 아래 몸통은 위로 벌어지고
      solid.taper(0, 0.62, 0, w, 0.32 + tall, len, 0.1, 0.12, 0.3, c);            // 윗몸통은 안으로 모인다
      glass.taper(0, cy, cz, w - 0.24, 0.46, cl, 0.22, type === 'suv' ? 0.2 : 0.55, 0.75, [34, 44, 62]);
      solid.taper(0, cy + 0.46, cz + (type === 'suv' ? 0.27 : 0.1), w - 0.66, 0.07, cl - (type === 'suv' ? 0.9 : 1.24), 0.06, 0.08, 0.08, solid.shade(c, 0.95));
      for (const x of [-1, 1]) { solid.box(x * (w / 2 + 0.06), 0.98 + tall, -0.75, 0.18, 0.15, 0.12, c); for (const z of [-len / 2 + 0.85, len / 2 - 0.9]) solid.box(x * (w / 2 - 0.02), 0.28, z, 0.06, 0.44, 0.84, [18, 18, 22]); }
      glow.box(0, 0.6, rear + 0.01, 0.56, 0.17, 0.02, [236, 236, 222]);
      solid.box(0, 0.3, rear + 0.02, w - 0.2, 0.2, 0.08, [34, 34, 40]);
      for (const x of [-1, 1]) glow.box(x * (w / 2 - 0.3), 0.7, -len / 2 + 0.06, 0.36, 0.14, 0.04, [255, 240, 210]);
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
    const p = { solid: solid.geometry(), glow: glow.geometry(), glass: glass.count() ? glass.geometry() : null, ref: ref.geometry(), lights, w, len, tall: type === 'bus' ? 1.7 : type === 'truck' ? 1.5 : 0.9 };
    protos.set(key, p);
    return p;
  }
  const cars = [];
  function placeCar(c, s) {
    const t = rand();
    c.type = t < 0.42 ? 'car' : t < 0.66 ? 'suv' : t < 0.77 ? 'truck' : t < 0.87 ? 'bus' : 'rider';
    c.on = rand() < 0.42; c.lane = (c.on ? 0 : 2) + ((rand() * 2) | 0); c.d = LANES[c.lane]; c.s = s; c.rel = undefined; // on: 마주 오는 차(왼쪽 두 차로)
    c.v = c.type === 'rider' ? 13 + rand() * 7 : c.type === 'bus' || c.type === 'truck' ? 9 + rand() * 4 : 11 + rand() * 8;
    const p = vehicleProto(c.type, (rand() * COLORS.length) | 0);
    c.proto = p; c.w = p.w; c.len = p.len; c.cruise = c.v; if (c.on) c.v = -c.v;
    if (!c.mesh) {
      c.mesh = new THREE.Group();
      for (const [m, o] of [[mat.paint, 1], [mat.glow, 2], [mat.reflect, 3], [mat.glass, 1]]) { const mesh = new THREE.Mesh(p.solid, m); mesh.renderOrder = o; mesh.castShadow = o === 1; mesh.receiveShadow = o === 1; c.mesh.add(mesh); }
      world.add(c.mesh);
    }
    c.mesh.children[0].geometry = p.solid; c.mesh.children[1].geometry = p.glow; c.mesh.children[2].geometry = p.ref; c.mesh.children[2].visible = !c.on; c.mesh.children[3].visible = !!p.glass; if (p.glass) c.mesh.children[3].geometry = p.glass;
    c.mesh.userData.size = [p.w / 2 + 0.2, p.tall, p.len / 2 + 0.25]; c.tr = null; c.brk = 0;
  }
  function resetTraffic(s) {
    const n = [9, 16, 24][settings.traffic];
    while (cars.length > n) world.remove(cars.pop().mesh);
    while (cars.length < n) cars.push({});
    cars.forEach((c, i) => placeCar(c, s + 35 + (i + rand() * 0.7) * (300 / n)));
  }

  // ---------- 바람 줄기 ----------
  const streakGeo = new THREE.BufferGeometry();
  const STREAKS = 46;
  streakGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(STREAKS * 18), 3));
  const streakMat = new THREE.MeshBasicMaterial({ color: 0xffffff, opacity: 0, side: THREE.DoubleSide, fog: false, ...fx.ADD });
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
    const b = builder(true);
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
  const mirrorMats = [], cockpitMats = [];
  const bodyShape = ([r, g, b], bike = BIKES[0]) => {
    const st = bike.style, w = st === 'trike' ? 1.28 : st === 'tour' ? 1.16 : st === 'sport' ? 0.94 : 1, X = x => 135 + (x - 135) * w, top = st === 'sport' ? 424 : 430, dk = [r * 0.5, g * 0.48, b * 0.62], hi = [Math.min(255, r * 1.15 + 6), Math.min(255, g * 1.15 + 14), Math.min(255, b * 1.15 + 6)];
    const L = [
      [[[X(56), 480], [X(82), top], [X(188), top], [X(214), 480]], [r * 0.65, g * 0.6, b * 0.8]],
      [[[X(80), 480], [X(100), top + 6], [135, top + 2], [135, 480]], [r, g, b]],
      [[[135, 480], [135, top + 2], [X(170), top + 6], [X(190), 480]], hi],
      [[[127, 480], [131, top + 6], [139, top + 6], [143, 480]], bike.stripe],
    ];
    if (st === 'electric') L.push([[[X(62), 480], [X(86), 434], [X(89), 434], [X(67), 480]], bike.stripe], [[[X(203), 480], [X(181), 434], [X(184), 434], [X(208), 480]], bike.stripe], [[[92, 381], [178, 381], [178, 384], [92, 384]], bike.stripe]);
    if (st === 'trike') for (const m of [1, -1]) { const q = x => 135 + m * x; L.push([[[q(66), 480], [q(72), 444], [q(150), 450], [q(172), 480]], dk], [[[q(72), 444], [q(150), 450], [q(152), 455], [q(72), 450]], bike.stripe], [[[q(140), 458], [q(154), 460], [q(158), 472], [q(142), 470]], [255, 240, 200]]); }
    if (st === 'sport' || st === 'tour') { // 앞 덮개와 바람막이 테두리
      const o = st === 'tour' ? 12 : 0;
      L.push([[[70 - o, 424], [92, 372 - o], [178, 372 - o], [200 + o, 424], [180, 430], [90, 430]], dk], [[[92, 372 - o], [178, 372 - o], [175, 377 - o], [95, 377 - o]], hi], [[[84 - o, 404], [94, 380 - o], [97, 380 - o], [90 - o, 406]], bike.stripe], [[[186 + o, 404], [176, 380 - o], [173, 380 - o], [180 + o, 406]], bike.stripe]);
    }
    return shape(L);
  };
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
      const m = shape([[[[X(s, 101.5), 291.5], [X(s, 132.5), 296.5], [X(s, 131.5), 318.5], [X(s, 106), 316.5]], [255, 255, 255]]]);
      const mp = m.geometry.attributes.position, uv = []; m.geometry.computeBoundingBox(); const bb = m.geometry.boundingBox;
      for (let i = 0; i < mp.count; i++) uv.push((mp.getX(i) - bb.min.x) / (bb.max.x - bb.min.x), (mp.getY(i) - bb.min.y) / (bb.max.y - bb.min.y));
      m.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); m.material.dispose(); m.material = fx.mirrorM(s);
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
    for (const m of [bodyMesh, bars.children[0], cluster]) cockpitMats.push(m.material);
  }
  const dash = new Panel(THREE, font, 68, 46), order = new Panel(THREE, font, 76, 100), nav = new Panel(THREE, font, 76, 100);
  const dashQ = panelQuad(dash, 101, 386), orderQ = panelQuad(order, 24, 324), navQ = panelQuad(nav, 170, 324);
  cockpit.add(dashQ, orderQ, navQ);
  cockpit.children.forEach((m, i) => { if (!m.isGroup) m.renderOrder = i; });
  let hud = new Panel(THREE, font, 270, 140), hudQ = null, flash = null, fadeQ = null;
  function makeHud(W) {
    if (hudQ) { overlay.remove(hudQ); hudQ.geometry.dispose(); hud.tex.dispose(); }
    hud = new Panel(THREE, font, W, 200);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, W, 0, 0, W, 200, 0, 0, 0, 0, W, 200, 0, 0, 200, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2));
    hudQ = new THREE.Mesh(g, textured(hud.tex)); hudQ.renderOrder = 20; overlay.add(hudQ);
  }
  {
    const g = new THREE.PlaneGeometry(2, 2);
    flash = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xff3020, transparent: true, opacity: 0, depthTest: false, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    flash.renderOrder = 30; overlay.add(flash);
    fadeQ = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthTest: false, depthWrite: false, side: THREE.DoubleSide, fog: false })); fadeQ.renderOrder = -1; overlay.add(fadeQ);
  }

  function paintBody(i, bike) { // 고른 색과 오토바이 모양
    const next = bodyShape((PAINTS[i] || PAINTS[0]).color, bike);
    bodyMesh.geometry.dispose(); bodyMesh.geometry = next.geometry; next.material.dispose();
  }
  let W = 270, H = 480, cockpitK = 1;
  function resize(w, h, px = 1, css = 1) {
    W = w; H = h; perPx = px; perCss = css;
    overlayCamera.right = W; overlayCamera.bottom = H; overlayCamera.updateProjectionMatrix();
    cockpitK = H / 480 * (W > H ? 1.22 : 1); // 가로 화면에서는 운전석을 조금 키운다
    cockpit.position.set(W / 2, H, 0); cockpit.scale.set(cockpitK, cockpitK, 1);
    bars.scale.x = Math.min(1, W / cockpitK / 268); // 좁은 화면에서도 거울이 보이게
    flash.position.set(W / 2, H / 2, 0); flash.scale.set(W / 2, H / 2, 1); fadeQ.position.copy(flash.position); fadeQ.scale.copy(flash.scale);
    makeHud(W);
    layoutMenu();
    camera.aspect = W / H;
  }

  // ---------- 상태 ----------
  const state = { bike: newBike(), pot: 0, banked: 0, combo: 0, comboT: 0, near: 0, crashes: 0, pops: [], shake: 0, t: 0, zoneI: 0, flash: 0, rpm: 0 };
  const pop = (msg, col) => { state.pops.push({ msg, col, t: 1.5 }); if (state.pops.length > 2) state.pops.shift(); };
  const won = n => Math.round(n).toLocaleString('en-US') + '원';

  function crash(c, msg) {
    const b = state.bike;
    state.crashes++; state.flash = 0.55; state.shake = 1; state.combo = 0;
    pop(state.pot ? msg + ' 위험수당 ' + won(state.pot) + ' 날림' : msg, [255, 100, 90]);
    if (delivery.mode === 'drive') { delivery.crashes++; delivery.food = Math.max(0, delivery.food - 16 * delivery.job.fragile * boxGuard()); }
    state.pot = 0; b.v = 7; b.gear = 0; b.inv = 2.2; b.psi = 0; c.s = c.on ? b.s - 12 : b.s + c.len / 2 + 9; c.rel = undefined; emit('crash');
  }
  function brush(c, gap, times, word) { // 스침: 가까이 지나칠수록 위험수당
    const b = state.bike;
    state.combo = state.comboT > 0 ? Math.min(5, state.combo + 1) : 1; state.comboT = 3.5; state.near++;
    const gain = (state.combo * 200 + (gap < 0.4 ? 300 : 0)) * times;
    state.pot += gain; state.shake = Math.max(state.shake, 0.22);
    pop(word + ' ' + Math.max(1, Math.round(gap * 100)) + 'cm  +' + gain, [255, 232, 90]);
    emit('near:' + (c.d > b.d ? 1 : -1));
  }
  function oncoming(c, dt, b) {
    let v = Math.min(c.cruise, -c.v + 4 * dt);
    for (const x of city.active.values()) { // 마주 오는 차도 신호를 지킨다
      const gap = c.s - c.len / 2 - (x.s + STOP_BACK); if (gap < -0.3 || gap > 45) continue;
      const color = signalAt(x.s, state.t).color; if (color === 'red' || (color === 'yellow' && gap > 9)) v = Math.min(v, Math.sqrt(12 * Math.max(0, gap - 0.4)));
    }
    const ahead = c.s - b.s; // 앞을 막은 바이크를 보면 속도를 줄인다
    if (ahead > 0 && ahead < 34 && Math.abs(c.d - b.d) < c.w / 2 + 0.5) v = Math.min(v, Math.max(3, -c.v - 7 * dt));
    c.v = -v; c.s += c.v * dt;
    const rel = c.s - b.s, before = c.rel === undefined ? rel : c.rel, gap = Math.abs(c.d - b.d) - (c.w / 2 + BIKE_HALF); c.rel = rel;
    if (b.inv <= 0 && gap < 0 && rel < c.len / 2 + 1.1 && before > -c.len / 2 - 0.3) crash(c, '정면충돌!');
    else if (before > 0 && rel <= 0 && gap >= 0 && gap < 1.0 && b.inv <= 0 && b.v > 4) brush(c, gap, 2, '아슬아슬');
    if (rel < -46 || rel > 420) placeCar(c, b.s + 210 + rand() * 150);
  }
  /** 중앙선: 잠깐 앞지르기는 되지만 오래 넘어 달리면 과태료 */
  function centerLine(dt) {
    const b = state.bike;
    if (b.d < -0.5 && b.v > 3) { state.wrong = (state.wrong || 0) + dt; if (state.wrong > 5) { state.wrong = 0; if (delivery.mode === 'drive') fineFor(6000, '중앙선 침범'); else { pop('중앙선 침범!', [255, 100, 90]); emit('siren'); } } }
    else state.wrong = Math.max(0, (state.wrong || 0) - dt * 2);
  }
  function traffic(dt) {
    const b = state.bike;
    for (const c of cars) {
      if (c.on) { oncoming(c, dt, b); continue; }
      const v0 = c.v;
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
      c.brk += ((v0 - c.v > 0.02 || c.v < 0.5 ? 1 : 0) - c.brk) * Math.min(1, dt * 10);
      c.s += c.v * dt;
      // 바이크가 이미 움직인 뒤이므로, '지나쳤는지'는 직전 프레임의 거리와 비교한다
      const rel = c.s - b.s, before = c.rel === undefined ? rel : c.rel;
      c.rel = rel;
      const gap = Math.abs(c.d - b.d) - (c.w / 2 + BIKE_HALF);
      if (b.inv <= 0 && Math.abs(rel - 0.4) < c.len / 2 + 0.7 && gap < 0) {
        crash(c, '충돌!');
      } else if (before > 0 && rel <= 0 && gap >= 0 && gap < 1.0 && b.v - c.v > 4 && b.inv <= 0) {
        brush(c, gap, 1, '스침');
      }
      if (rel < -46 || rel > 420) placeCar(c, b.s + 210 + rand() * 150);
    }
    // 같은 차선 앞차와 겹치지 않게
    const by = [[], [], [], []];
    for (const c of cars) by[c.lane].push(c);
    for (const row of by.slice(0, 2)) { // 마주 오는 줄은 앞뒤가 반대
      row.sort((p, q) => q.s - p.s);
      for (let i = row.length - 2; i >= 0; i--) { const back = row[i], front = row[i + 1], room = back.s - front.s - (front.len + back.len) / 2; if (room < 4) back.v = Math.max(back.v, front.v); if (room < 2) back.s = front.s + (front.len + back.len) / 2 + 2; }
    }
    for (const row of by.slice(2)) {
      row.sort((p, q) => p.s - q.s);
      for (let i = row.length - 2; i >= 0; i--) {
        const back = row[i], front = row[i + 1], room = front.s - back.s - (front.len + back.len) / 2;
        if (room < 4) back.v = Math.min(back.v, front.v);
        if (room < 2) back.s = front.s - (front.len + back.len) / 2 - 2;
      }
    }
  }

  // ---------- 단속 카메라와 도착 지점 ----------
  function signTexture(draw, w = 40, h = 40) { const p = new Panel(THREE, font, w, h); draw(p); for (let i = 0; i < p.data.length; i += 4) for (let k = 0; k < 3; k++) p.data[i + k] = lin(p.data[i + k]) * 255; p.flush(); return p; }
  function signMesh(panel, w, h) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-w / 2, -h / 2, 0, w / 2, -h / 2, 0, w / 2, h / 2, 0, -w / 2, -h / 2, 0, w / 2, h / 2, 0, -w / 2, h / 2, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0], 2));
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: panel.tex, side: THREE.DoubleSide, ...fx.MIX, depthWrite: true }));
    m.renderOrder = 4; return m;
  }
  let props = [];
  function clearProps() {
    for (const p of props) { world.remove(p); if (p.userData.shared) continue; p.traverse(o => { if (o.isMesh) { o.geometry.dispose(); if (o.material.map) { o.material.map.dispose(); o.material.dispose(); } } }); }
    props = [];
  }
  function makeGantry(s, limit) {
    const g = new THREE.Group(), b = builder();
    for (const x of [-7.7, 7.7]) b.box(x, 0, 0, 0.3, 6, 0.3, [96, 102, 122]);
    b.box(0, 5.6, 0, 15.7, 0.35, 0.3, [96, 102, 122]);
    b.box(-4, 5.2, 0.1, 0.5, 0.4, 0.6, [40, 40, 52]); b.box(4, 5.2, 0.1, 0.5, 0.4, 0.6, [40, 40, 52]);
    { const m = new THREE.Mesh(b.geometry(), mat.solid); m.castShadow = true; g.add(m); }
    const sign = signMesh(signTexture(p => {
      for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) { const r = Math.hypot(x - 19.5, y - 19.5); if (r < 20) p.rect(x, y, 1, 1, r > 15 ? [216, 44, 44] : [250, 250, 246]); }
      p.text(String(limit), 20, 12, [16, 16, 20], 1, 1, false);
    }), 2.2, 2.2);
    sign.position.set(0, 4.6, 0.3); g.add(sign);
    g.position.set(centerX(s), 0, -s); g.rotation.y = -Math.atan(slope(s));
    world.add(g); props.push(g);
  }
  function makeGoal(s) {
    const g = new THREE.Group(), b = builder();
    b.box(8.4, 0, 0, 0.34, 4.4, 0.34, [46, 210, 150]);
    for (let i = 0; i < 6; i++) b.box(5.6, 0.04, -i * 1.4 + 3.5, 3.0, 0.02, 0.6, [70, 230, 165]); // 정차 구역 표시
    g.add(new THREE.Mesh(b.geometry(), mat.glow));
    const sign = signMesh(signTexture(p => { p.rect(0, 6, 40, 28, [30, 150, 108]); p.text('도착', 20, 12, [255, 255, 255], 1, 1, false); }), 3.4, 3.4);
    sign.position.set(7.4, 4.4, 0.2); g.add(sign);
    g.position.set(centerX(s), 0, -s); g.rotation.y = -Math.atan(slope(s));
    world.add(g); props.push(g);
  }

  function makeFork(s) { // 지름길 표지판
    const g = new THREE.Group(), b = builder(); b.box(9.4, 0, 0, 0.2, 4.6, 0.2, [96, 102, 122]);
    { const m = new THREE.Mesh(b.geometry(), mat.solid); m.castShadow = true; g.add(m); }
    const sign = signMesh(signTexture(p => { p.rect(0, 0, 64, 40, [84, 52, 128]); p.rect(2, 2, 60, 36, [120, 78, 176]); p.text('지름길', 32, 3, [255, 255, 255], 1, 1, false); p.text('→', 32, 20, [160, 255, 200], 1, 1, false); }, 64, 40), 3.6, 2.25);
    sign.position.set(9.4, 4.2, 0.15); g.add(sign);
    g.position.set(centerX(s), 0, -s); g.rotation.y = -Math.atan(slope(s)); world.add(g); props.push(g);
  }

  // ---------- 배달 흐름 ----------
  function resetRide(s, v) {
    const b = state.bike;
    Object.assign(b, newBike(), { s, v, inv: 2 });
    state.pot = 0; state.combo = 0; state.comboT = 0; state.pops = []; state.shake = 0; state.flash = 0; state.near = 0; state.crashes = 0; state.banked = 0;
    state.zoneI = zoneAt(s).i;
    for (const n of [...chunks.keys()]) dropChunk(n);
    origin = s; fx.clearPuffs();
    resetTraffic(s); city.clear(); updateChunks(s, true); atmosphere(0, zoneAt(s).z, true);
  }
  const delivery = createDelivery(THREE, font, rand, emit, {
    begin(job, cams) {
      clearProps(); parked.length = 0; weather = job.weather; job.phase = 'road'; forkS = job.fork || 0; job.passed = [];
      job.end = job.start + job.dist; job.tip = 0;
      resetRide(job.start, 0.1);
      for (let i = 0; i < cams.length; i++) if (crossNear(job.start + cams[i], 45) !== null) cams[i] += 90; // 카메라가 교차로와 겹치지 않게
      roadProps(job);
    },
    paint: (i, bike) => paintBody(i, bike),
    idle() {
      clearProps(); parked.length = 0; weather = null; forkS = 0; state.wrong = 0; city.clear();
      if (state.bike.s >= ALLEY - 1000) resetRide(420, 9);
      state.pops = []; state.flash = 0; state.shake = 0;
    },
    practice() { clearProps(); weather = null; forkS = 0; resetRide(420, 6); },
  });

  function roadProps(job) { // 아직 지나지 않은 단속 카메라, 지름길 표지, 도착 지점
    for (const c of delivery.cams) if (!job.passed.includes(c)) makeGantry(job.start + c, job.limit);
    if (forkS) makeFork(forkS - 12);
    makeGoal(job.end);
  }
  // 골목으로 들어가기: 번호판, 서 있는 차, 손수레, 도착 표시
  const parked = [];
  function addParked(into, sd, ci, d = sd * 2.9) {
    const p = vehicleProto(ci % 2 ? 'suv' : 'car', ci), m = new THREE.Group();
    for (const [gm, mm] of [[p.solid, mat.paint], [p.glow, mat.glow], [p.glass, mat.glass]]) if (gm) { const q = new THREE.Mesh(gm, mm); q.castShadow = true; m.add(q); }
    m.position.set(d, 0, -(ALLEY + into)); world.add(m); props.push(m); m.userData.shared = true;
    parked.push({ s: ALLEY + into, d, w: p.w, len: p.len, mesh: m, msg: '주차된 차에 쿵!' });
  }
  function addCart(into, sweep, phase) { // 길을 천천히 건너는 짐수레(저절로 움직이는 배달 로봇)
    const b = builder(), g = builder(); b.box(0, 0.3, 0, 1.0, 0.75, 1.1, [232, 236, 240]); b.box(0, 1.05, 0, 0.9, 0.12, 1.0, [60, 150, 210]); for (const x of [-0.42, 0.42]) for (const z of [-0.36, 0.36]) b.wheel(x, 0.18, z, 0.18, 0.14);
    g.box(0, 0.62, 0.56, 0.7, 0.2, 0.02, [120, 230, 255]); g.box(0.3, 1.17, 0, 0.06, 0.7, 0.06, [255, 120, 60]);
    const m = new THREE.Group(); { const q = new THREE.Mesh(b.geometry(), mat.paint); q.castShadow = true; m.add(q, new THREE.Mesh(g.geometry(), mat.glow)); }
    world.add(m); props.push(m); parked.push({ s: ALLEY + into, d: 0, w: 1.0, len: 1.1, mesh: m, sweep, phase, msg: '배달 로봇에 쿵!' });
  }
  function intoAlley(kind, v) { // 장면이 바뀌는 순간은 짧게 어두워진다
    const keep = {}; for (const k of ['pot', 'pops', 'near', 'crashes', 'combo', 'comboT']) keep[k] = state[k];
    clearProps(); parked.length = 0; place_ = kind; forkS = 0; state.wrong = 0;
    resetRide(ALLEY + 4, v); Object.assign(state, keep); state.bike.d = 0.8; state.fade = 1;
    for (const c of cars) c.mesh.visible = false;
  }
  function enterAlley(job) {
    job.phase = 'alley'; intoAlley(job.kind, 5);
    for (let n = 101; n < 101 + BUILDINGS; n++) {
      const mine = n === job.building, label = KINDS[job.kind].of(n);
      const sign = signMesh(signTexture(p => { p.rect(0, 6, 40, 28, mine ? [30, 150, 108] : [48, 60, 96]); p.text(label, 20, 12, [255, 255, 255], 1, 1, false); }), 2.6, 2.6);
      sign.position.set(4.2, 3.9, -(ALLEY + dongAt(n)));
      world.add(sign); props.push(sign);
    }
    const goal = builder();
    for (const x of [4.15, -4.15]) goal.box(x, 0, 0, 0.14, x > 0 ? 2.7 : 0.3, 0.14, [46, 220, 150]);
    for (let i = -1; i <= 1; i++) goal.box(2.2, 0.03, i * 2, 3.4, 0.02, 0.5, [70, 230, 165]);
    const g = new THREE.Mesh(goal.geometry(), mat.glow);
    g.position.set(0, 0, -(ALLEY + dongAt(job.building)));
    world.add(g); props.push(g);
    for (const [into, sd, ci] of [[52, -1, 0], [68, 1, 4], [100, -1, 2], [114, 1, 1], [140, -1, 3], [150, 1, 5]]) if (Math.abs(into - dongAt(job.building)) >= 11) addParked(into, sd, ci);
    if (job.kind !== 'apt' && job.building > 102) addCart(84, 2.4, 1);
    emit('arrive');
    pop(KINDS[job.kind].enter + ' ' + KINDS[job.kind].of(job.building) + ' 앞에 서요', [130, 240, 170]);
  }
  function enterShort(job) { // 지름길: 좁고 막힌 게 많지만 짧다
    job.phase = 'short'; job.back = forkS + job.skip; job.hits = state.crashes;
    intoAlley(job.kind === 'market' ? 'house' : 'market', Math.min(state.bike.v, 12));
    for (const [into, sd, ci] of [[34, 1, 1], [58, -1, 2], [80, 1, 0], [118, -1, 4], [142, 1, 3]]) addParked(into, sd, ci, sd * 2.7);
    addCart(48, 2.6, 0); addCart(99, 2.8, 2); addCart(130, 2.4, 4);
    pop('지름길! 다치지 말고 빠져나가요', [200, 170, 255]); emit('zone');
  }
  function leaveShort(job) {
    const keep = {}; for (const k of ['pot', 'pops', 'near', 'crashes', 'combo', 'comboT']) keep[k] = state[k];
    const v = Math.max(state.bike.v, 10);
    for (const c of delivery.cams) if (job.start + c < job.back && !job.passed.includes(c)) job.passed.push(c); // 건너뛴 단속 카메라
    clearProps(); parked.length = 0; job.phase = 'road'; resetRide(job.back, v); Object.assign(state, keep); state.bike.d = 5.25; state.fade = 1; roadProps(job);
    if (state.crashes === job.hits) { job.short = 1; pop('무사히 통과! 지름길 수당', [130, 240, 170]); emit('bank'); } else pop('큰길로 나왔어요', [206, 212, 236]);
  }
  const boxGuard = () => delivery.perks().damage;
  const fineFor = (amount, msg) => { delivery.fine += amount; delivery.violations++; pop(msg + ' -' + amount.toLocaleString('en-US'), [255, 100, 90]); state.flash = 0.35; emit('siren'); };
  function bump(damage, msg) {
    delivery.food = Math.max(0, delivery.food - damage * delivery.job.fragile * boxGuard());
    state.shake = Math.max(state.shake, 0.6); pop(msg, [255, 170, 90]); emit('spill');
  }
  function collide(msg) {
    state.crashes++; state.flash = 0.55; state.shake = 1; state.combo = 0;
    if (!(delivery.mode === 'drive' && delivery.job.phase === 'alley')) state.pot = 0; // 도착 골목에서는 위험수당이 이미 확정됐다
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
      b.d = clamp(c.d - (Math.sign(c.d) || 1) * (c.w / 2 + 0.8), -ALLEY_EDGE, ALLEY_EDGE); b.v = 0; b.inv = 1.5; collide(c.msg);
    }
    if (j.phase === 'short') { if (b.s >= ALLEY + SHORT_LEN) leaveShort(j); return; }
    if (b.v < 0.8 && Math.abs(b.s - goal) < 6) delivery.arrive({ off: Math.abs(b.s - goal) });
    else if (b.s - goal > 14) { b.s = goal - 36; b.d = clamp(b.d, -0.8, 0.8); b.v = 3; b.inv = Math.max(b.inv, 1.5); delivery.time -= 2; pop('지나쳤어요! 다시', [255, 220, 110]); }
  }
  const menuGeo = new THREE.BufferGeometry();
  menuGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0], 3));
  menuGeo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2));
  const menuMats = [textured(delivery.layout(true).tex), textured(delivery.layout(false).tex)], menuQ = new THREE.Mesh(menuGeo, menuMats[1]); menuQ.renderOrder = 41; overlay.add(menuQ);
  const shadeQ = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ color: 0x0a0a16, transparent: true, opacity: 0.55, depthTest: false, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  shadeQ.renderOrder = 40; overlay.add(shadeQ);
  let menuK = 1, perPx = 1, perCss = 1; // 글자판 한 칸이 차지하는 실제 점과 화면 크기(CSS px)
  function layoutMenu() {
    // 한 칸(세로)과 두 칸(가로) 가운데 글자가 더 크게 나오는 쪽. 큰 모니터에서는 너무 커지지 않게 막는다
    const fit = (w, h) => Math.min(W / w, H / h), wide = fit(WIDE_W, WIDE_H) > fit(MENU_W, MENU_H), p = delivery.layout(wide);
    const full = fit(p.w, p.h), cap = 2.4 / perCss; let k = Math.min(full, cap) * perPx; const whole = Math.floor(k + 0.001); if (whole >= 1 && whole / k > (cap < full ? 0.75 : 0.88)) k = whole; // 정수배면 획이 고르다
    menuK = k / perPx; menuQ.material = menuMats[wide ? 0 : 1];
    menuQ.scale.set(p.w * menuK, p.h * menuK, 1); menuQ.position.set(Math.round((W - p.w * menuK) / 2 * perPx) / perPx, Math.round((H - p.h * menuK) / 2 * perPx) / perPx, 0);
    shadeQ.position.set(W / 2, H / 2, 0); shadeQ.scale.set(W / 2, H / 2, 1);
  }
  /** 화면 안 좌표(내부 해상도)를 눌렀을 때 */
  const menuBox = () => ({ k: menuK, px: perPx, H, w: menuQ.scale.x / menuK, h: menuQ.scale.y / menuK }); // 시험용
  const hover = (x, y) => delivery.inMenu() && delivery.hover((x - menuQ.position.x) / menuK, (y - menuQ.position.y) / menuK);
  const tap = (x, y) => delivery.inMenu() && delivery.tap((x - menuQ.position.x) / menuK, (y - menuQ.position.y) / menuK);

  // 배달 중 규칙: 시간, 음식 상태, 단속, 도착
  function deliveryRules(dt, input) {
    const b = state.bike, j = delivery.job;
    delivery.time -= dt; delivery.ride += dt;
    const hard = Math.abs(b.steer) > 0.85 && b.v > 27, slam = input.brake && b.v > 30;
    let loss = (b.scrape ? 3 : 0) + (hard ? 1.5 : 0) + (slam ? 2 : 0);
    if (loss) {
      delivery.food = Math.max(0, delivery.food - loss * j.fragile * boxGuard() * dt);
      state.slosh = (state.slosh || 0) + dt; if (state.slosh > 0.7) { state.slosh = 0; emit('spill'); }
    }
    const gone = b.s - j.start;
    if (j.phase === 'road') for (const c of delivery.cams) if (gone >= c && !j.passed.includes(c)) {
      j.passed.push(c);
      if (b.v * 3.6 > j.limit + 3) fineFor(4000, '과속 단속');
      else pop('단속 통과', [130, 240, 170]);
    }
    if (j.phase === 'road' && forkS && b.s >= forkS) { if (b.d > 3.5) enterShort(j); else forkS = 0; return; }
    if (j.phase === 'road' && b.s >= j.end) { j.tip = state.pot; j.near = state.near; enterAlley(j); }
  }

  const cur = { top: [...ZONES[0].top], hor: [...ZONES[0].hor], fog: [...ZONES[0].fog], sd: [...ZONES[0].sd], sc: [...ZONES[0].sc], near: 40, far: 330, rain: 0, snow: 0, si: 0, am: 1, ni: 0, ex: 0.85, cov: 0.5, wet: 0, vol: 0 };
  function withWeather(z) {
    const w = Object.assign({ snow: 0, vol: 0.35 }, z), toward = (c, t, k) => c.map((v, i) => v + (t[i] - v) * k);
    if (z.key === 'tunnel') return Object.assign(w, { rain: 0, vol: 0.8 }); // 터널 안에는 비·눈이 오지 않는다
    if (weather) w.rain = 0;
    if (weather === 'clear') Object.assign(w, { wet: z.wet * 0.6, cov: Math.max(z.cov, 0.52) });
    if (weather === 'rain') Object.assign(w, { rain: 1, far: z.far * 0.85, top: toward(z.top, [20, 26, 48], 0.5), hor: toward(z.hor, z.ni > 0.5 ? [44, 52, 80] : [120, 122, 138], 0.55), fog: toward(z.fog, z.ni > 0.5 ? [40, 48, 74] : [116, 118, 134], 0.55) });
    if (weather === 'snow') Object.assign(w, { snow: 1, wet: 0.1, far: Math.min(z.far, 210), top: toward(z.top, [120, 128, 156], 0.45), hor: toward(z.hor, [186, 190, 208], 0.45), fog: toward(z.fog, [170, 176, 196], 0.5), si: z.si * 0.35, am: z.am * mix(1, 0.72, z.ni), cov: 0.36, vol: 1 });
    if (weather === 'fog') { const g = toward(z.fog, [164, 166, 178], 0.45); Object.assign(w, { near: 4, far: 115, fog: g, hor: g, top: toward(z.top, g, 0.65), si: z.si * 0.25, cov: 0.34, vol: 1.6 }); }
    if (w.rain) Object.assign(w, { wet: 1, si: z.si * 0.15, cov: 0.32, vol: 1.1 });
    return w;
  }
  const vec = (c, k = 1) => new THREE.Vector3(lin(c[0]) * k, lin(c[1]) * k, lin(c[2]) * k), put3 = (v, c, k = 1) => v.set(lin(c[0]) * k, lin(c[1]) * k, lin(c[2]) * k);
  const sunDir = new THREE.Vector3(), tint = new THREE.Color();
  let envKey = '';
  function atmosphere(dt, zone, instant) {
    const z = withWeather(zone);
    const k = instant ? 1 : 1 - Math.exp(-dt * 2.2);
    for (const key of ['top', 'hor', 'fog', 'sd', 'sc']) for (let i = 0; i < 3; i++) cur[key][i] = mix(cur[key][i], z[key][i], k);
    for (const key of ['near', 'far', 'rain', 'snow', 'si', 'am', 'ni', 'ex', 'cov', 'wet', 'vol']) cur[key] = mix(cur[key], z[key], k);
    const U = fx.U, tunnel = z.key === 'tunnel';
    scene.fog.color.setRGB(lin(cur.fog[0]), lin(cur.fog[1]), lin(cur.fog[2]));
    scene.fog.near = cur.near; scene.fog.far = cur.far;
    sunDir.set(...cur.sd).normalize();
    U.uNight.value = cur.ni; U.uWet.value = cur.wet; U.uSnow.value = cur.snow; U.uRain.value = cur.rain;
    const S = fx.skyU; put3(S.uTop.value, cur.top); put3(S.uHor.value, cur.hor); put3(S.uSun.value, cur.sc); S.uS.value.copy(sunDir); S.uCov.value = cur.cov; S.uStar.value = Math.max(0, cur.ni * 2 - 1) * clamp((cur.cov - 0.34) * 8, 0, 1);
    sun.color.setRGB(lin(cur.sc[0]), lin(cur.sc[1]), lin(cur.sc[2])); sun.intensity = cur.si;
    hemi.color.setRGB(lin(cur.hor[0]) * 0.5 + lin(cur.top[0]) * 0.5 + 0.05, lin(cur.hor[1]) * 0.5 + lin(cur.top[1]) * 0.5 + 0.05, lin(cur.hor[2]) * 0.5 + lin(cur.top[2]) * 0.5 + 0.06);
    hemi.groundColor.copy(hemi.color).multiplyScalar(0.38); hemi.intensity = cur.am * 2.1;
    const key = z.key + (z.kind || '') + (weather || '');
    if (key !== envKey) { envKey = key; scene.environment = fx.environment(key, { top: vec(z.top), hor: vec(z.hor), sun: vec(z.sc), dir: new THREE.Vector3(...z.sd).normalize(), night: z.ni, cov: z.cov }); }
    scene.environmentIntensity = cur.am * (tunnel ? 0.5 : 0.75);
    mat.glow.color.setScalar(mix(0.9, 1.4, cur.ni)); mat.sign.color.setScalar(mix(0.8, 1.5, cur.ni)); mat.shop.color.setScalar(mix(0.8, 1.5, cur.ni)); mat.lamp.color.setScalar(mix(2.2, 5, cur.ni)); mat.reflect.color.setScalar((fx.post.ao ? 0.5 : 1.1) * (1 - cur.snow));
    put3(fx.skylineM.uniforms.uCol.value, cur.fog, 0.55);
    put3(U.uLampC.value, z.lamp);
    fx.trail.material.uniforms.far.value = cur.far; put3(fx.trail.material.uniforms.uFog.value, cur.fog);
    Object.assign(fx.look, { exp: cur.ex, wet: cur.wet * (1 - cur.snow), bloom: mix(0.1, 0.17, cur.ni) }); fx.look.warm.set(1 + 0.03 * (1 - cur.ni), 1, 1 + 0.03 * cur.ni);
    // 운전석도 주변 빛을 받는다
    const lit = clamp(0.5 + 0.5 * (1 - cur.ni) + (tunnel ? 0.12 : 0), 0.5, 1); tint.setRGB(lit * mix(1, 0.92, cur.ni), lit * 0.98, lit * mix(0.96, 1.1, cur.ni));
    for (const m of cockpitMats) m.color.copy(tint);
    for (const m of mirrorMats) { m.uniforms.flat0.value.set(cur.hor[0] / 255 * 0.62, cur.hor[1] / 255 * 0.66, cur.hor[2] / 255 * 0.78); m.uniforms.exp0.value = cur.ex; }
    skyline.visible = !tunnel && z.key !== 'alley' && weather !== 'fog';
    sky.visible = !tunnel;
  }

  function placeCamera(dt) {
    const b = state.bike, kmh = b.v * 3.6, fast = clamp((kmh - 60) / 110, 0, 1);
    const still = !!settings.still, sh = settings.shake && !still ? (fast * fast * 0.022 + state.shake * 0.12 + b.scrape * 0.05) : 0;
    const jx = (Math.sin(state.t * 47) + Math.sin(state.t * 71)) * 0.5 * sh, jy = (Math.sin(state.t * 59) + Math.sin(state.t * 83)) * 0.5 * sh;
    const yaw = Math.atan(slope(b.s)) + b.psi;
    camera.position.set(centerX(b.s) + b.d + b.lean * 0.34 + jx, 1.5 - Math.abs(b.lean) * 0.16 - fast * 0.1 + jy, -b.s);
    camera.rotation.set(-0.015 + (still ? 0 : clamp(b.accel, -16, 8) * 0.0032), -yaw * 0.96, -b.lean * (still ? 0.2 : 0.56));
    // 속도가 오를수록 시야가 넓어진다
    const wide = still ? 0 : fast, hfov = (66 + 24 * Math.pow(wide, 1.3)) * Math.PI / 180;
    const vfov = clamp(2 * Math.atan(Math.tan(hfov / 2) / camera.aspect) * 180 / Math.PI, 56 + 16 * wide, 82 + 14 * wide);
    camera.fov = vfov;
    camera.setViewOffset(W, H, 0, H * 0.085, W, H); // 지평선을 조금 위로
    camera.updateMatrixWorld();
    steady.position.set(camera.position.x - jx, camera.position.y - jy, camera.position.z); steady.rotation.copy(camera.rotation); steady.updateMatrixWorld();
    const z0 = camera.position.z + origin, x0 = camera.position.x;
    sky.position.set(x0, 0, z0); skyline.position.set(x0, 0, z0);
    // 그림자는 바이크 앞쪽을 따라다닌다. 칸 단위로 옮겨 가장자리가 떨리지 않게 한다
    const cell = 104 / sun.shadow.mapSize.x * 8, cx = Math.round(x0 / cell) * cell, cz = Math.round((z0 - 38) / cell) * cell;
    sun.target.position.set(cx, 0, cz); sun.position.set(cx, 0, cz).addScaledVector(sunDir, 130); sun.target.updateMatrixWorld(); sun.updateMatrixWorld();
    // 전조등
    const dx = Math.sin(yaw), dz = -Math.cos(yaw), on = clamp(cur.ni + cur.vol * 0.35, 0, 1);
    fx.U.uHead.value.set(x0, 0.95, z0, on * 3.4 * (1 - 0.5 * cur.snow)); fx.U.uHeadD.value.set(dx, -0.075, dz).normalize();
    fx.headBeam.visible = on * cur.vol > 0.05; fx.headBeam.position.set(x0, 0.8, camera.position.z); fx.headBeam.rotation.set(0, Math.PI - yaw, 0); fx.headBeam.scale.set(2.6, 1.3, 20);
    fx.headBeam.material.uniforms.c.value.set(1, 0.93, 0.8).multiplyScalar(0.05 * on * cur.vol); fx.headBeam.material.uniforms.far.value = cur.far * 1.4;
  }

  // 앞차 바퀴에서 튀는 물보라·눈가루와 바퀴 자국, 내 바이크의 물보라
  const MIST = [0.3, 0.34, 0.42], DUST = [0.6, 0.66, 0.78], SMOKE = [0.3, 0.3, 0.32];
  function wheelFx(dt) {
    const b = state.bike, wet = cur.wet > 0.55 && cur.snow < 0.4, snowy = cur.snow > 0.4, rate = QUALITY[settings.quality].rain, bright = mix(1, 0.4, cur.ni), rnd = () => rand() - 0.5;
    const spray = (x, z, v, amount) => {
      if (rand() > v / 26 * rate * amount) return;
      const c = snowy ? DUST : MIST; fx.puff(x + rnd() * 0.3, 0.12, z, rnd() * 2.2, 0.9 + rand() * 1.4 + v * 0.03, -v * 0.55 + rnd() * 2, c.map(k => k * bright), snowy ? 0.34 : 0.2, 0.16 + rand() * 0.14, snowy ? 1.7 : 1.4, snowy ? 0.7 : 0.45, snowy ? 3 : 5);
    };
    if (wet || snowy) {
      for (const c of cars) {
        if (!c.mesh.visible || c.type === undefined) continue;
        const near = c.s - b.s; if (near < -4 || near > 90) { c.tr = null; continue; }
        const x = c.mesh.position.x, z = c.mesh.position.z + origin, half = c.type === 'rider' ? [0] : [-c.w / 2 + 0.25, c.w / 2 - 0.25];
        for (const h of half) spray(x + h, z + (c.on ? -1 : 1) * (c.len / 2 - 0.4), Math.abs(c.v), 1);
        if (c.on) continue;
        if (c.tr === null || c.tr === undefined) c.tr = c.s;
        const step = snowy ? 0.9 : 1.5; let n = 0;
        while (c.s - c.tr > step && n++ < 4) { c.tr += step; const s = c.tr - c.len / 2 + 0.6; for (const h of half) fx.track(centerX(s) + c.d + h, -s + origin, -Math.atan(slope(s)), step * 1.05, c.type === 'rider' ? 0.14 : 0.24); }
      }
      if (b.v > 5) spray(centerX(b.s + 1.6) + b.d + (rand() < 0.5 ? -0.45 : 0.45), -(b.s + 1.8) + origin, b.v, 0.7);
    }
    if (b.scrape && b.v > 3) fx.puff(centerX(b.s + 1.2) + b.d + Math.sign(b.d) * 0.5, 0.4, -(b.s + 1.4) + origin, rnd() * 2, 1.2, -b.v * 0.4, [2.4, 1.3, 0.4], 0.9, 0.05, 0.1, 0.3, 6); // 긁힐 때 불꽃
    if (state.flash > 0.5) fx.puff(centerX(b.s + 2.5) + b.d + rnd() * 1.4, 0.7, -(b.s + 3) + origin, rnd() * 2, 1.4, -2, SMOKE, 0.4, 0.4, 2.4, 0.8);
  }

  function effects(dt) {
    const b = state.bike;
    const q = QUALITY[settings.quality], p0 = camera.getWorldPosition(hv);
    fx.rain.userData.tick(p0, dt, cur.rain, q.rain); fx.snow.userData.tick(p0, dt, cur.snow, q.rain);
    wheelFx(dt); fx.movePuffs(dt);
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
    fadeQ.material.opacity = state.fade || 0; fadeQ.visible = state.fade > 0.01;
  }

  const lampM = new THREE.Matrix4(), lampQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)), lampList = [];
  function halos() {
    let n = 0;
    const camZ = camera.position.z + origin, soft = mix(0.35, 0.8, cur.ni) * (1 + cur.vol * 0.25);
    const put = (x, y, z, col, size) => {
      if (n >= HALOS) return;
      const dz = camZ - z;
      if (dz < 1.5 || dz > cur.far) return;
      const k = clamp(1 - (dz - cur.near) / (cur.far - cur.near), 0, 1) * soft;
      hm.compose(hv.set(x, y, z), camera.quaternion, hs.set(size, size, size));
      halo.setMatrixAt(n, hm); halo.setColorAt(n, hc.setRGB(lin(col[0]) * k, lin(col[1]) * k, lin(col[2]) * k)); n++;
    };
    for (const c of cars) {
      if (!c.mesh.visible) continue;
      const x = c.mesh.position.x, z = c.mesh.position.z + origin, cs = Math.cos(c.mesh.rotation.y), sn = Math.sin(c.mesh.rotation.y);
      if (c.on) { for (const lx of c.type === 'rider' ? [0] : [-c.w / 2 + 0.3, c.w / 2 - 0.3]) put(x + lx * cs, 0.78, z + c.len / 2 + 0.1, [255, 236, 200], 1.25); continue; } // 마주 오는 전조등
      for (const [lx, ly, lz, col, size] of c.proto.lights) put(x + lx * cs + lz * sn, ly, z - lx * sn + lz * cs, col, size * (1 + (c.brk || 0) * 0.9)); // 설 때 브레이크등이 커진다
    }
    lampList.length = 0;
    for (const ch of chunks.values()) for (const [x, y, z, col, size] of ch.lamps) { put(x, y, z + origin, col, size); lampList.push([x, y, z + origin]); }
    // 가까운 가로등은 길을 실제로 비추고, 안개·비·눈에는 빛줄기가 보인다
    lampList.sort((a, b) => Math.abs(a[2] - camZ + 16) - Math.abs(b[2] - camZ + 16));
    const power = zoneAt(state.bike.s).z.key === 'tunnel' ? 2.6 : mix(0.15, 2.6, cur.ni) * (1 - 0.6 * cur.snow); // 흰 눈은 빛을 많이 되비춰, 그대로 두면 길이 하얗게 날아간다
    for (let i = 0; i < LAMPS; i++) { const l = lampList[i], v = fx.U.uLamp.value[i]; if (l) v.set(l[0], l[1], l[2], power); else v.set(0, -99, 0, 0); }
    const beams = fx.lampBeams; let m = 0;
    if (cur.vol > 0.1 && cur.ni > 0.15) for (const [x, y, z] of lampList) { if (m >= fx.LAMP_BEAMS) break; lampM.compose(hv.set(x, y, z), lampQ, hs.set(y * 0.5, y * 0.5, y)); beams.setMatrixAt(m++, lampM); }
    beams.count = m; beams.visible = m > 0; beams.instanceMatrix.needsUpdate = true;
    beams.material.uniforms.c.value.copy(fx.U.uLampC.value).multiplyScalar(0.085 * cur.vol * cur.ni); beams.material.uniforms.far.value = cur.far;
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
      dash.rect(3, 39, 62, 3, [60, 62, 80]); dash.rect(3, 39, 62 * f / 100, 3, f > 60 ? [80, 220, 130] : f > 30 ? [240, 190, 60] : [240, 80, 70]);
      const t = delivery.temp(); dash.rect(3, 43, 62, 2, [60, 62, 80]); dash.rect(3, 43, 62 * t / 100, 2, t >= 60 ? [255, 120, 60] : t >= 35 ? [220, 170, 120] : [110, 150, 220]); // 아래 줄은 음식 온도
    }
    for (let i = 0; i < 16; i++) { const on = i < b.rpm * 15; dash.rect(2 + i * 4, 2, 3, 3 + (i > 11 ? 2 : 0), on ? (i > 12 ? [255, 70, 60] : [255, 184, 70]) : [52, 54, 72]); }
    dash.text(String(kmh), 48, 7, [255, 196, 96], 2, 2, false);
    dash.text(String(b.gear + 1), 59, 7, [120, 240, 180], 1, 1, false);
    dash.text('단', 59, 22, [140, 144, 168], 1, 1, false);
    dash.flush();
    order.clear();
    order.rect(0, 0, 76, 100, [12, 12, 18]); order.rect(3, 3, 70, 94, [236, 238, 232]); order.rect(3, 3, 70, 18, [236, 112, 44]);
    order.text(job ? (delivery.legs.length > 1 ? `배달 ${delivery.leg + 1}/2` : '배달 중') : '연습 중', 38, 4, [255, 255, 255], 1, 1, false);
    if (job) {
      const alley = job.phase === 'alley', short = job.phase === 'short';
      order.text(alley ? KINDS[job.kind].of(job.building) : short ? '지름길' : job.store, 38, 24, [24, 24, 30], 1, 1, false);
      order.text(Math.max(0, Math.round((alley ? ALLEY + dongAt(job.building) : short ? ALLEY + SHORT_LEN : job.end) - b.s)) + 'm', 38, 44, [214, 90, 24], 2, 1, false);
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
      const left = clamp((ALLEY + (delivery.job.phase === 'short' ? SHORT_LEN : dongAt(delivery.job.building)) - state.bike.s) / 170, 0, 1), y = 72 - left * 46;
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
    if (delivery.ch) hud.text('도전 ' + delivery.clock(delivery.ch.left), 9, 7, delivery.ch.left < 30 ? [255, 112, 96] : [255, 170, 200]); else hud.text(z.z.hour + sky_, 9, 7, [255, 255, 255]);
    if (job) {
      const t = delivery.time;
      hud.text((t < 0 ? '지각 ' : '남은 ') + Math.abs(Math.ceil(t)) + '초', 9, 25, t < 10 ? [255, 112, 96] : [190, 228, 255]);
    } else hud.text(z.z.name, 9, 25, [190, 228, 255]);
    const gap = delivery.pace(); // 도전: 역대 최고 기록의 같은 시각과 견준다
    if (gap !== null) { hud.rect(5, 54, 104, 20, [10, 10, 20], 150); hud.text('기록 ' + delivery.paceText(gap), 9, 56, gap < 0 ? [255, 130, 120] : [130, 240, 170]); }
    hud.rect(W - 109, 6, 104, 38, [10, 10, 20], 150);
    const mult = state.comboT > 0 ? state.combo : 1;
    hud.text('위험수당 x' + mult, W - 9, 7, mult > 1 ? [255, 116, 196] : [206, 206, 218], 1, 2);
    hud.text(won(state.pot), W - 9, 25, [255, 228, 84], 1, 2);
    const done = !job ? z.into / z.z.len : job.phase !== 'road' ? clamp((state.bike.s - ALLEY) / (job.phase === 'short' ? SHORT_LEN : dongAt(job.building)), 0, 1) : clamp((state.bike.s - job.start) / job.dist, 0, 1);
    hud.rect(5, 48, W - 10, 3, [10, 10, 20], 150); hud.rect(5, 48, (W - 10) * done, 3, [70, 232, 164]);
    state.pops.forEach((p, i) => hud.text(p.msg, W / 2, 68 + i * 20, p.col, 1, 1));
    const b = state.bike, light = job && job.phase !== 'road' ? null : city.nextLine(b.s, state.t);
    const tip = job && delivery.guide(b, job.phase, job.phase === 'alley' ? ALLEY + dongAt(job.building) - b.s : 0, settings.touch);
    if (tip && !(delivery.countdown > 0)) { hud.rect(W / 2 - 108, 152, 216, 42, [20, 60, 50], 215); tip.forEach((t, i) => hud.text(t, W / 2, 155 + i * 19, i ? [214, 240, 226] : [255, 240, 150], 1, 1)); }
    const warn = light && light.dist < 85 && light.color !== 'green' ? light : null;
    if (warn) hud.text(warn.color === 'red' ? '빨간불! 멈춰요' : '노란불, 속도 줄여요', W / 2, 132, warn.color === 'red' ? [255, 110, 96] : [255, 214, 80], 1, 1);
    const over = state.wrong > 1.5 && !warn; // 가운데 안내는 급한 것 하나만
    if (over) hud.text(`중앙선을 넘었어요 ${Math.ceil(5 - state.wrong)}`, W / 2, 132, [255, 110, 96], 1, 1);
    const toFork = job && job.phase === 'road' && forkS ? forkS - b.s : -1;
    const forkTip = toFork > 0 && toFork < 130 && !warn && !over; if (forkTip) hud.text(b.d > 3.5 ? '지름길로 들어가요 →' : '오른쪽 끝 차로 = 지름길', W / 2, 132, [210, 180, 255], 1, 1);
    if (job && job.phase === 'short') hud.text('장애물 조심!', W / 2, 108, [210, 180, 255], 1, 1);
    else if (job && job.phase === 'alley') {
      const left = ALLEY + dongAt(job.building) - b.s;
      hud.text(left < 30 ? '지금 제동!' : KINDS[job.kind].of(job.building) + ' 앞에 서요', W / 2, 108, left < 30 ? [255, 214, 80] : [130, 240, 170], left < 30 ? 2 : 1, 1);
    } else if (job) { // 처음 하는 사람을 위한 안내
      const gone = b.s - job.start, left = job.end - b.s;
      const cam = delivery.cams.find(c => c - gone > 0 && c - gone < 160);
      if (delivery.countdown > 0) hud.text(String(Math.ceil(delivery.countdown)), W / 2, 96, [255, 255, 255], 3, 1);
      else if (cam !== undefined) hud.text('단속 ' + job.limit + ' 이하로!', W / 2, 112, [255, 150, 120], 1, 1);
      else if (left < 180) hud.text('곧 ' + KINDS[job.kind].name, W / 2, 112, [130, 240, 170], 1, 1);
      else if (gone < 110 && !tip) hud.text('차 옆을 스치면 수당', W / 2, 112, [255, 255, 255], 1, 1);
    } else if (z.into < 140 && state.t > 1 && !warn && !over) hud.text(z.z.name, W / 2, 112, [255, 255, 255], 2, 1);
    hud.flush();
  }

  function update(dt, input) {
    const b = state.bike;
    state.t += dt; fx.U.uT.value = state.t; delivery.tick(dt); const mode = delivery.mode;
    state.fade = Math.max(0, (state.fade || 0) - dt * 2.2);
    for (const c of parked) if (c.sweep) { c.d = Math.sin(state.t * 0.8 + c.phase) * c.sweep; c.mesh.position.set(c.d, 0, -c.s); c.mesh.rotation.y = Math.cos(state.t * 0.8 + c.phase) > 0 ? 1.57 : -1.57; }
    const riding = mode === 'free' || mode === 'drive';
    const waiting = mode === 'drive' && delivery.countdown > 0;
    if (waiting) { delivery.countdown -= dt; b.v = 0.1; }
    else if (riding) {
      const alley = mode === 'drive' && delivery.job.phase !== 'road', short = alley && delivery.job.phase === 'short';
      const up = delivery.perks(WEATHER[weather] ? WEATHER[weather].grip : 1);
      const bikeOpts = { handling: settings.handling, auto: settings.auto, grip: up.grip, accel: up.accel, brake: up.brake, top: up.top, turn: up.turn };
      const opts = alley ? Object.assign(bikeOpts, { cruise: (short ? 42 : 22) / 3.6, limit: (short ? 56 : 42) / 3.6, edge: ALLEY_EDGE })
        : mode === 'drive' ? Object.assign(bikeOpts, { cruise: CRUISE_KMH / 3.6 }) : bikeOpts;
      const prevS = b.s;
      for (const e of stepBike(b, dt, input, opts)) emit(e);
      if (alley) { deliveryRules(dt, input); if (delivery.mode === 'drive') alleyRules(prevS); }
      else {
        traffic(dt); cityRules(prevS); centerLine(dt);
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
      c.mesh.rotation.y = -Math.atan(slope(c.s)) + (c.on ? Math.PI : 0);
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

  const moving = [];
  /** 한 장 그리기: 3D 장면과 후처리, 그 위에 운전석과 계기 */
  function draw(dt) {
    const b = state.bike;
    moving.length = 0;
    for (const c of cars) if (c.mesh.visible && c.s - b.s > -3 && c.s - b.s < 80) moving.push(c.mesh);
    for (const c of city.active.values()) for (const car of c.cars) if (car.on && Math.abs(c.s - b.s) < 90) moving.unshift(car.g);
    moving.length = Math.min(moving.length, 6);
    fx.motion(steady.matrixWorld, moving, dt, b.v, settings.blur && !settings.still && !delivery.inMenu());
    fx.look.mirror = cockpit.visible;
    for (const m of mirrorMats) { m.uniforms.on.value = fx.post.mir ? 1 : 0; m.uniforms.a.value = fx.post.mir ? fx.post.mir.texture : null; }
    fx.render(scene, camera);
    renderer.clearDepth(); renderer.render(overlay, overlayCamera);
  }
  /** 화질과 그리는 크기. w,h는 실제 점 수 */
  function setQuality(w, h) {
    const q = QUALITY[settings.quality]; fx.size(w, h, q);
    if (sun.shadow.mapSize.x !== q.shadow) { sun.shadow.mapSize.set(q.shadow, q.shadow); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
  }

  function jumpZone() {
    const b = state.bike, z = zoneAt(b.s);
    b.s += z.left + 5; b.inv = 2; b.psi = 0; b.d = 1.75;
    resetTraffic(b.s); updateChunks(b.s, true);
  }
  function place(s) { // 점검·미리보기용: 원하는 거리에서 시작
    const b = state.bike; b.s = s; for (const n of [...chunks.keys()]) dropChunk(n); origin = s; fx.clearPuffs(); state.zoneI = zoneAt(s).i; resetTraffic(s); updateChunks(s, true); atmosphere(0, zoneAt(s).z, true);
  }

  resize(270, 480);
  resetTraffic(0); updateChunks(0, true); atmosphere(0, ZONES[0], true);
  return { scene, camera, overlay, draw, parked, setQuality, fx, cur, setWeather: w => { weather = w; }, resize, update, state, events, settings, jumpZone, place, resetTraffic, cars, zoneAt, delivery, tap, hover, menuBox, city };
}

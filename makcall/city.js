// 교차로, 신호등, 횡단보도 보행자, 가로지르는 차
import { centerX } from './ride.js';

export const LOOP = 4400;
export const CROSS_AT = [260, 620, 900]; // 새빛대로(대로 구역) 안의 교차로 위치(m)
export const CYCLE = 14, GREEN = 7, YELLOW = 2; // 초록 7초 → 노랑 2초 → 빨강 5초
export const STOP_BACK = 12; // 교차로 중심에서 정지선까지

/** s 근처(±half)에 있는 교차로 중심. 없으면 null */
export function crossNear(s, half) {
  const base = Math.floor(s / LOOP) * LOOP;
  for (const k of [-1, 0, 1]) for (const at of CROSS_AT) {
    const c = base + k * LOOP + at;
    if (c > 0 && Math.abs(s - c) <= half) return c;
  }
  return null;
}
export function crossingsBetween(a, b) {
  const out = [];
  for (let base = Math.floor(a / LOOP) * LOOP; base <= b; base += LOOP) for (const at of CROSS_AT) if (base + at > a && base + at < b) out.push(base + at);
  return out;
}
export function signalAt(cross, t) {
  const p = (((t + (cross * 0.0131 % 1) * CYCLE) % CYCLE) + CYCLE) % CYCLE;
  if (p < GREEN) return { color: 'green', left: GREEN - p, redFor: 0 };
  if (p < GREEN + YELLOW) return { color: 'yellow', left: GREEN + YELLOW - p, redFor: 0 };
  return { color: 'red', left: CYCLE - p, redFor: p - GREEN - YELLOW };
}

/** tools: { THREE, builder, scene, mat, hash } */
export function createCity({ THREE, builder, scene, mat, hash }) {
  const active = new Map();
  const LIT = { red: [255, 62, 52], yellow: [255, 196, 48], green: [60, 255, 150] };

  function person(variant, umbrella) {
    const coat = [[210, 80, 80], [70, 120, 200], [240, 190, 60], [90, 160, 110], [190, 190, 200], [120, 90, 160]][variant % 6];
    const g = new THREE.Group();
    const body = builder();
    body.box(0, 0.75, 0, 0.46, 0.68, 0.28, coat);
    body.box(0, 1.45, 0, 0.28, 0.3, 0.26, [232, 196, 168]);
    body.box(0, 1.68, 0, 0.32, 0.1, 0.3, [40, 32, 34]);
    if (umbrella) { body.box(0, 1.8, 0, 0.04, 0.34, 0.04, [60, 60, 70]); body.box(0, 2.12, 0, 1.1, 0.08, 1.1, coat); body.box(0, 2.2, 0, 0.6, 0.08, 0.6, coat); }
    { const m = new THREE.Mesh(body.geometry(), mat.solid); m.castShadow = true; g.add(m); }
    for (const x of [-0.12, 0.12]) {
      const leg = builder(); leg.box(0, -0.75, 0, 0.17, 0.75, 0.2, [46, 46, 62]);
      const m = new THREE.Mesh(leg.geometry(), mat.solid); m.position.set(x, 0.75, 0); g.add(m);
    }
    return g;
  }
  function walk(g, phase) { g.children[1].rotation.x = Math.sin(phase) * 0.6; g.children[2].rotation.x = -Math.sin(phase) * 0.6; }

  function wheelAt(b, x, z) { // 옆을 보는 둥근 바퀴
    const p = (i, w, r) => [x + Math.cos(i / 12 * Math.PI * 2) * r, 0.32 + Math.sin(i / 12 * Math.PI * 2) * r, z + w];
    for (let i = 0; i < 12; i++) { b.quad(p(i, -0.12, 0.32), p(i, 0.12, 0.32), p(i + 1, 0.12, 0.32), p(i + 1, -0.12, 0.32), [18, 18, 22]); for (const w of [-0.12, 0.12]) { b.tri(p(i, w, 0.32), p(i + 1, w, 0.32), [x, 0.32, z + w], [18, 18, 22]); b.tri(p(i, w * 1.05, 0.19), p(i + 1, w * 1.05, 0.19), [x, 0.32, z + w * 1.05], [130, 134, 144]); } }
  }
  function crossCar(i) {
    const b = builder(), glow = builder();
    const c = [[230, 230, 236], [60, 66, 90], [190, 50, 50], [240, 190, 50]][i % 4];
    b.box(0, 0.3, 0, 4.4, 0.62, 1.9, c); b.box(-0.2, 1.4, 0, 1.7, 0.08, 1.4, c);
    const glass = builder(), q = (x0, x1, t0, t1, z) => glass.quad([x0, 0.92, z * 0.85], [x1, 0.92, z * 0.85], [t1, 1.42, z * 0.7], [t0, 1.42, z * 0.7], [34, 44, 62]);
    q(-1.6, 1.3, -1.05, 0.65, 1); q(-1.6, 1.3, -1.05, 0.65, -1);
    for (const [x, t] of [[-1.6, -1.05], [1.3, 0.65]]) glass.quad([x, 0.92, -0.85], [x, 0.92, 0.85], [t, 1.42, 0.7], [t, 1.42, -0.7], [34, 44, 62]);
    for (const x of [-1.4, 1.4]) for (const z of [-0.9, 0.9]) wheelAt(b, x, z);
    glow.box(2.21, 0.7, 0, 0.04, 0.18, 1.3, [255, 240, 200]); glow.box(-2.21, 0.7, 0, 0.04, 0.18, 1.3, [255, 50, 40]);
    const g = new THREE.Group(), body = new THREE.Mesh(b.geometry(), mat.paint); body.castShadow = true;
    g.add(body, new THREE.Mesh(glow.geometry(), mat.glow), new THREE.Mesh(glass.geometry(), mat.glass)); g.userData.size = [2.45, 0.9, 1.2];
    return g;
  }

  function build(s) {
    const group = new THREE.Group();
    const x0 = centerX(s);
    group.position.set(x0, 0, -s);
    const poles = builder();
    const at = ds => centerX(s + ds) - x0;
    const zs = -STOP_BACK + 0.2; // 정지선 위치(교차로 중심 기준, 진행 방향이 +ds)
    for (const x of [-8.6, 8.6]) poles.box(x + at(zs), 0, -zs, 0.28, 6.6, 0.28, [70, 74, 92]);
    poles.box(at(zs), 6.3, -zs, 17.4, 0.22, 0.22, [70, 74, 92]);
    poles.box(at(zs) + 3.5, 5.3, -zs, 2.7, 0.95, 0.3, [24, 26, 34]);
    poles.box(at(zs) - 3.5, 5.3, -zs, 2.7, 0.95, 0.3, [24, 26, 34]);
    { const m = new THREE.Mesh(poles.geometry(), mat.solid); m.castShadow = true; group.add(m); }
    const lamps = {};
    for (const [name, dx] of [['red', -0.85], ['yellow', 0], ['green', 0.85]]) {
      const b = builder();
      for (const cx of [-3.5, 3.5]) b.box(at(zs) + cx + dx, 5.48, -zs + 0.18, 0.6, 0.6, 0.06, [255, 255, 255]);
      const m = new THREE.Mesh(b.geometry(), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false }));
      group.add(m); lamps[name] = m;
    }
    const peds = Array.from({ length: 4 }, (_, i) => {
      const g = person((s + i * 5) | 0, false);
      group.add(g);
      return { g, dir: i % 2 ? -1 : 1, delay: hash(s, i) * 0.9, ds: -9.6 + (i % 3) * 0.8, x: 0, on: false, hit: false };
    });
    const cars = Array.from({ length: 4 }, (_, i) => {
      const g = crossCar((s + i) | 0);
      group.add(g);
      return { g, dir: i % 2 ? -1 : 1, ds: i % 2 ? 2.8 : -2.8, delay: 0.5 + (i >> 1) * 1.6 + hash(s, i + 9) * 0.5, x: 99, on: false, hit: false };
    });
    scene.add(group);
    return { s, group, lamps, peds, cars, color: '' };
  }
  function dispose(c) {
    scene.remove(c.group);
    c.group.traverse(o => { if (o.isMesh) { o.geometry.dispose(); if (o.material.isMeshBasicMaterial && o.material !== mat.glow) o.material.dispose(); } });
  }
  function clear() { for (const c of active.values()) dispose(c); active.clear(); }

  /** 바이크 주변 교차로를 만들고 신호·사람·차를 움직인다 */
  function update(bikeS, t) {
    const want = crossingsBetween(Math.max(0, bikeS - 40), bikeS + 330);
    for (const [s, c] of active) if (!want.includes(s)) { dispose(c); active.delete(s); }
    for (const s of want) if (!active.has(s)) active.set(s, build(s));
    for (const c of active.values()) {
      const sig = signalAt(c.s, t);
      if (sig.color !== c.color) {
        c.color = sig.color;
        for (const k of ['red', 'yellow', 'green']) { const v = LIT[k], f = k === sig.color ? 4 : 0.05; c.lamps[k].material.color.setRGB((v[0] / 255) ** 2.2 * f, (v[1] / 255) ** 2.2 * f, (v[2] / 255) ** 2.2 * f); }
        if (sig.color === 'red') { for (const p of c.peds) p.hit = false; for (const car of c.cars) car.hit = false; }
      }
      const x0 = centerX(c.s);
      for (const p of c.peds) { // 빨간불 동안 뛰어서 건넌다
        const k = sig.color === 'red' ? (sig.redFor - p.delay) / 3.8 : -1;
        p.on = k >= 0 && k <= 1;
        const x = p.dir * (-9.4 + 18.8 * Math.max(0, Math.min(1, k)));
        p.x = x; // 도로 중심선 기준 좌우 위치
        p.g.position.set(centerX(c.s + p.ds) - x0 + (p.on ? x : -p.dir * 9.4), 0.02, -p.ds);
        p.g.rotation.y = p.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
        walk(p.g, p.on ? t * 13 + p.delay * 7 : 0);
      }
      for (const car of c.cars) {
        const k = sig.color === 'red' ? sig.redFor - car.delay : -1;
        car.on = k >= 0 && k < 3.2;
        car.x = car.dir * (-30 + 19 * Math.max(0, k));
        car.g.visible = car.on;
        car.g.position.set(centerX(c.s + car.ds) - x0 + car.x, 0, -car.ds);
        car.g.rotation.y = car.dir > 0 ? 0 : Math.PI;
      }
    }
  }
  /** 다음 정지선(바이크 앞): { cross, line, dist, color } */
  function nextLine(s, t) {
    let best = null;
    for (const c of active.values()) {
      const line = c.s - STOP_BACK, dist = line - s;
      if (dist > -0.5 && (!best || dist < best.dist)) best = { cross: c.s, line, dist, color: signalAt(c.s, t).color };
    }
    return best;
  }
  return { update, clear, nextLine, active };
}

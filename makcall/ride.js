// 막콜 주행 감각 모델: 화면과 분리된 순수 계산. 값을 바꿔 조작감을 조절한다.
export const G = 9.8;
export const LANES = [-5.25, -1.75, 1.75, 5.25];
export const ROAD_HALF = 7.0, EDGE = 7.45, BIKE_HALF = 0.36;

export const HANDLING = {
  soft:   { label: '부드럽게', lat: 6.5,  tau: 0.19, maxLean: 0.40 },
  normal: { label: '보통',     lat: 8.5,  tau: 0.13, maxLean: 0.50 },
  sharp:  { label: '민감',     lat: 10.5, tau: 0.08, maxLean: 0.58 },
};
// 기어별 최고속(km/h)과 가속도(m/s²)
export const GEARS = [[48, 9.0], [80, 7.6], [108, 6.2], [134, 5.0], [156, 4.0], [176, 3.2]];
export const CRUISE = 100 / 3.6;
export const ALLEY = 1e7, ALLEY_EDGE = 3.7; // 아파트 단지 골목이 시작하는 가상의 거리

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// 도로 중심선: 출발 직후는 직선, 이후 완만한 곡선(반지름 약 400m 이상)
export const centerX = s => s >= ALLEY - 1000 ? 0 : smooth(0, 500, s) * (30 * Math.sin(s / 160) + 6 * Math.sin(s / 71 + 2));
export const slope = s => (centerX(s + 1) - centerX(s - 1)) / 2;
export const curvature = s => (centerX(s + 4) - 2 * centerX(s) + centerX(s - 4)) / 16;

export function newBike() {
  return { s: 0, d: 1.75, v: 6, psi: 0, lean: 0, steer: 0, gear: 0, rpm: 0, shift: 0, accel: 0, inv: 1.5, scrape: 0 };
}

/** input: { steer:-1..1, gas, brake }  opts: { handling, auto } */
export function stepBike(b, dt, input, opts) {
  const base = HANDLING[opts.handling] || HANDLING.normal;
  const grip = opts.grip || 1; // 비·눈에서는 제동이 약해지고 조향 반응이 늦어진다
  const h = { lat: base.lat * (opts.turn || 1), tau: base.tau / (grip * grip), maxLean: base.maxLean };
  const edge = opts.edge || EDGE, limit = opts.limit || Infinity;
  const events = [];
  // 1) 속도와 기어
  const kmh = b.v * 3.6;
  let gear = b.gear;
  if (gear < GEARS.length - 1 && kmh > GEARS[gear][0] * 0.94) { gear++; b.shift = 0.13; events.push('shift'); }
  else if (gear > 0 && kmh < GEARS[gear - 1][0] * 0.78) gear--;
  b.gear = gear;
  b.shift = Math.max(0, b.shift - dt);
  const [vmax, acc] = GEARS[gear];
  const top = GEARS[GEARS.length - 1][0] / 3.6 * (opts.top || 1);
  let a;
  if (input.brake) a = -15 * grip * (opts.brake || 1);
  else if (input.gas) a = b.shift > 0 ? 0 : acc * (1 - Math.pow(clamp(b.v / top, 0, 1), 3)) * (kmh > vmax ? 0.2 : 1);
  else if (opts.auto) a = clamp(((opts.cruise || CRUISE) - b.v) * 0.8, -3.0, b.shift > 0 ? 0 : 5.5);
  else a = -1.6 - 0.0006 * b.v * b.v;
  if (a > 0) a *= opts.accel || 1; // 엔진 업그레이드
  const v0 = b.v;
  b.v = clamp(b.v + a * dt, 0, top);
  if (b.v > limit) b.v = Math.max(limit, b.v - 20 * dt);
  b.accel += ((b.v - v0) / Math.max(dt, 1e-4) - b.accel) * Math.min(1, dt * 8);
  const lo = gear ? GEARS[gear - 1][0] * 0.78 : 0;
  b.rpm = clamp(0.3 + 0.7 * (b.v * 3.6 - lo) / (vmax - lo), 0.2, 1.05);

  // 2) 조향: 손가락(키)을 따라 옆 속도가 붙고, 떼면 빠르게 직진으로 돌아온다. 몸은 그만큼 기운다
  b.steer += (clamp(input.steer || 0, -1, 1) - b.steer) * (1 - Math.exp(-dt * 16));
  const k = curvature(b.s);
  const speedK = clamp(b.v / (edge < 5 ? 7 : 16), edge < 5 ? 0.5 : 0.25, 1) * clamp(b.v / 3, 0, 1);
  const releasing = Math.abs(input.steer || 0) < Math.abs(b.steer) - 0.02;
  const want = Math.asin(clamp(b.steer * h.lat * speedK / Math.max(b.v, 6), -0.5, 0.5));
  b.psi += (want - b.psi) * (1 - Math.exp(-dt / (releasing ? h.tau * 0.45 : h.tau)));
  const leanWant = clamp(Math.atan(b.v * b.v * k / G) * 0.85 + b.steer * h.maxLean * speedK, -0.7, 0.7);
  b.lean += (leanWant - b.lean) * (1 - Math.exp(-dt / (h.tau * 1.15)));
  // 커브에서는 바깥으로 살짝 밀려서, 빠를수록 핸들로 버텨야 한다
  b.d += (b.v * Math.sin(b.psi) - b.v * b.v * k * 0.14) * dt;
  b.s += b.v * Math.cos(b.psi) * dt;

  // 3) 도로 끝: 긁히며 감속
  b.scrape = 0;
  if (Math.abs(b.d) > edge) {
    b.d = Math.sign(b.d) * edge;
    if (b.psi * b.d > 0) b.psi = 0;
    b.v = Math.max(Math.min(b.v, 8), b.v - 9 * dt);
    b.scrape = 1;
  }
  b.inv = Math.max(0, b.inv - dt);
  return events;
}

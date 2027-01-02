// 배달 한 바퀴: 콜 → 픽업 → (묶음이면 순서) → 주행 → 전달 → 대화 → 정산. 규칙과 메뉴 화면을 맡는다.
import { Panel } from './panel.js';
import { UPGRADES, PAINTS, PRICES, BIKES, HOMES, RANKS, CHALLENGES, CREW, CREW_MAX, crewPay, crewCost, MENUS, BRANCHES, TILL, shopSale, hire, growShop, emptyTill, sideIncome, loadProgress, priceOf, cut, buyUpgrade, pickPaint, pickBike, buyHome, nextAim, perks, repLevel, repBonus, addDelivery, endShift, rollDay, rollDaily, endDaily, rollWeek, streakNow, STREAK, paceAt, kstDay, track, checkBadges, BADGES } from './progress.js';
import { GUESTS, LINES } from './guests.js';

export const MENU_W = 222, MENU_H = 480, WIDE_W = 452, WIDE_H = 240; // 세로 화면용 한 칸, 가로 화면용 두 칸
// 가로 화면 배치표: 세로 화면에서 그린 위치를 [위, 아래, 옮길 x, 옮길 y]로 옮긴다. 표에 없는 높이는 그리지 않는다
const R = 228, rowStep = n => (n > 10 ? 16 : n > 8 ? 17 : n > 6 ? 19 : 22); // 정산 줄 간격
const WIDE = {
  title: [[0, 190, 0, -32], [190, 392, R, -170], [392, 480, 0, -236]],
  calls: [[0, 68, 0, -8], [68, 190, 0, -8], [190, 314, R, -192], [314, 440, R, -197], [440, 480, 0, -238]],
  order: [[0, 66, 115, -10], [66, 245, 0, -12], [245, 440, R, -188]],
  pickup: [[0, 110, 0, -10], [110, 300, 0, -60], [300, 480, R, -275]],
  door: [[0, 30, 115, -10], [30, 52, -36, 14], [52, 140, 115, -34], [400, 426, 263, -370], [426, 445, 263, -366]],
  talk: [[0, 250, 0, -26], [250, 480, R, -240]],
  result: () => { const y = 90 + WIDE.rows * rowStep(WIDE.rows); return [[0, 48, 0, -12], [48, 84, R, -46], [84, y - 4, 0, -46], [y - 4, 343, R, 42 - y], [343, 365, R, -211], [365, 392, R, -211], [392, 480, R, -206]]; },
  rows: 0, // 정산 줄 수
  daily: [[0, 146, 0, 0], [150, 440, 0, 0], [440, 480, 0, -240]],
  dayend: [[0, 245, 0, -20], [245, 340, R, -242], [340, 480, R, -244]],
  bikes: [[0, 200, 0, -6], [200, 412, R, -197], [412, 440, R, -200], [440, 480, 0, -238]],
  dream: [[0, 214, 0, -6], [214, 440, R, -208], [440, 480, 0, -236]],
  crew: [[0, 42, 0, -6], [42, 90, 0, -8], [90, 194, 0, -12], [194, 408, R, -186], [408, 440, 0, -230], [440, 480, 0, -237]],
  shop: [[0, 146, 0, -4], [146, 330, R, -142], [330, 404, 0, -190], [404, 440, R, -204], [440, 480, 0, -236]],
  ending: [[0, 300, 0, -95], [300, 480, R, -262]],
  note: [[36, 236, 0, -36], [236, 450, R, -224], [450, 480, 0, -240]],
  week: [[0, 42, 0, -8], [42, 66, 0, -10], [66, 250, 0, -12], [250, 404, R, -248], [404, 440, R, -246], [440, 480, R, -240]],
  guests: [[0, 239, 0, -8], [239, 326, R, -238], [326, 445, R, -239], [445, 480, R, -242]],
  garage: [[0, 201, 0, -8], [201, 334, R, -198], [334, 440, R, -200], [440, 480, 0, -238]],
  board: [[0, 212, 0, -10], [212, 400, R, -204], [400, 440, R, -198], [440, 480, 0, -238]],
  online: [[0, 192, 0, -10], [192, 440, R, -190], [440, 480, 0, -238]],
};
export const CRUISE_KMH = 90; // 배달 중 자동 가속 속도: 단속 제한보다 느려서 가속을 누를 때만 위험하다

// fragile 흔들림에 약한 정도, cool 1초에 식는(녹는) 정도
const STORES = [
  { store: '든든국밥', food: '국밥 2', base: 3200, fragile: 1.4, cool: 0.45 },
  { store: '달빛치킨', food: '치킨 1', base: 2900, fragile: 0.7, cool: 0.55 },
  { store: '불꽃마라', food: '마라탕', base: 3600, fragile: 1.6, cool: 0.4 },
  { store: '동네분식', food: '떡볶이', base: 2700, fragile: 1.0, cool: 0.5 },
  { store: '새벽죽집', food: '전복죽', base: 3400, fragile: 1.2, cool: 0.4 },
  { store: '골목피자', food: '피자 1', base: 3300, fragile: 0.8, cool: 0.65 },
  { store: '한밤족발', food: '족발 중', base: 3800, fragile: 0.7, cool: 0.3 },
  { store: '눈꽃빙수', food: '빙수 2', base: 3900, fragile: 1.7, cool: 0.8 },
  { store: '바다초밥', food: '초밥 2', base: 4200, fragile: 1.5, cool: 0.35 },
];
// start는 game.js의 구역 순서(대로 0~1100, 터널 ~2000, 강변길 ~3200, 솔마루 ~4400)에 맞춘 값. fork는 지름길 입구, skip은 건너뛰는 거리
export const ROUTES = [
  { name: '새빛대로', start: 420, dist: 650, sec: 84, limit: 90, fork: 620, skip: 310 },
  { name: '터널 지나 강변', start: 1650, dist: 1100, sec: 92, limit: 100 },
  { name: '솔마루길', start: 3250, dist: 900, sec: 86, limit: 100, fork: 3430, skip: 420 },
  { name: '대로에서 터널', start: 650, dist: 900, sec: 90, limit: 90 },
  { name: '강변길', start: 2060, dist: 1000, sec: 88, limit: 100 },
  { name: '고개 넘어 대로', start: 3650, dist: 1200, sec: 98, limit: 90, fork: 3830, skip: 430 },
  { name: '긴고개터널', start: 1080, dist: 860, sec: 84, limit: 90 },
  { name: '대로 끝까지', start: 60, dist: 960, sec: 94, limit: 90, fork: 260, skip: 420 },
];
// 가끔만 오는 특별 콜. pay 배달료 배수, ok 성공 조건(정산할 때 확인)
const SPECIALS = [
  { id: 'cake', store: '구름제과', food: '케이크', name: '웨딩 케이크', tip: '상태 60% 이상', fragile: 2.2, cool: 0.2, pay: 2.1, sec: 1.15, ok: d => d.food >= 60 },
  { id: 'snow', store: '든든국밥', food: '국밥 10', name: '폭설 속 단체', tip: '늦지 않기', fragile: 1.3, cool: 0.4, pay: 2.0, sec: 1.05, weather: 'snow', ok: d => d.time >= 0 },
  { id: 'rush', store: '별빛약국', food: '약 봉투', name: '급한 심부름', tip: '15초 남기기', fragile: 0.4, cool: 0, pay: 2.2, sec: 0.85, ok: d => d.time >= 15 },
  { id: 'vip', store: '바다초밥', food: '특초밥', name: '까다로운 손님', tip: '충돌·위반 없이', fragile: 1.4, cool: 0.35, pay: 2.4, sec: 1.05, ok: d => !d.crashes && !d.violations },
];
export const WEATHER = {
  clear: { label: '맑음', bonus: 0, grip: 1 },
  rain: { label: '비', bonus: 800, grip: 0.8 },
  fog: { label: '안개', bonus: 500, grip: 1 },
  snow: { label: '눈', bonus: 1500, grip: 0.65 },
};
export const BUILDINGS = 5; // 도착지마다 번호가 붙은 곳의 수
export const KINDS = {
  apt: { name: '아파트', enter: '아파트 단지!', of: n => n + '동', color: [196, 186, 178] },
  house: { name: '주택가', enter: '달맞이 주택가!', of: n => (n - 100) + '번집', color: [178, 110, 84] },
  market: { name: '밤시장', enter: '밤시장 골목!', of: n => (n - 100) + '번점', color: [214, 150, 70] },
  office: { name: '새별타워', enter: '새별타워!', of: n => 'ABCDE'[n - 101] + '동', color: [86, 116, 160] },
};
const NAMES = {
  house: [['김하늘', '김하을', '강하늘', '김하는'], ['박서준', '박서진', '백서준', '박시준'], ['이도윤', '이도운', '이두윤', '이도연'], ['최유나', '최유라', '최우나', '채유나'], ['정민서', '정민석', '장민서', '정인서']],
  market: [['솔잎떡집', '솔잎찻집', '솔빛떡집', '솜잎떡집'], ['둥근만두', '둥근만물', '동근만두', '둥글만두'], ['은하전파', '은하정육', '은하전등', '온하전파'], ['참좋은김', '참좋은집', '참조은김', '찬좋은김']],
};

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const won = n => Math.round(n).toLocaleString('en-US') + '원';
const num = n => Math.round(n).toLocaleString('en-US'), clock = t => { t = Math.max(0, Math.ceil(t)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };

/** world: { begin(job, cams), idle(), practice(), paint(색, 오토바이) } — 3D 세계를 바꾸는 함수들 */
export function createDelivery(THREE, font, rand, emit, world) {
  const tall = new Panel(THREE, font, MENU_W, MENU_H), broad = new Panel(THREE, font, WIDE_W, WIDE_H);
  let hot = [], map = null, panel = tall;
  const at = y => map.find(r => y >= r[0] && y < r[1]); // 가로 배치에서 옮길 곳
  const menu = { // 화면 그리기 함수는 세로 기준 한 벌만 두고, 가로에서는 배치표로 옮겨 그린다
    width: (s, k) => panel.width(s, k), clear: () => panel.clear(), flush: () => panel.flush(),
    rect(x, y, w, h, c, a) {
      if (!map) return panel.rect(x, y, w, h, c, a);
      if (!x && !y && w === MENU_W && h === MENU_H) return panel.rect(0, 0, WIDE_W, WIDE_H, c, a);
      const r = at(y); if (r) panel.rect(x + r[2], y + r[3], w, h, c, a);
    },
    text(s, x, y, c, k, al, sh) { const r = map ? at(y) : [0, 0, 0, 0]; if (r) panel.text(s, x + r[2], y + r[3], c, k, al, sh); },
  };
  const spot = (x, y, w, h, fn) => { const r = map ? at(y) : [0, 0, 0, 0]; if (r) hot.push([x + r[2], y + r[3], w, h, fn]); };
  const free = fn => { const m = map; map = null; fn(); map = m; }; // 배치표를 거치지 않고 가로 화면 좌표로 그린다
  const d = {
    mode: 'title', wide: false, touch: false, dirty: true, focus: -1,
    legs: [], leg: 0, job: null, calls: [], made: 0, dry: 0, sp: null, tut: false, shift: { count: 0, total: 0 }, best: 0,
    food: 100, time: 0, ride: 0, fine: 0, crashes: 0, violations: 0, countdown: 0,
    pickup: null, door: null, result: null, cams: [], ch: null, last: null,
    progress: loadProgress(null), name: '라이더', ranking: null, unsent: [], keep: () => {}, since: 0, board: { tab: 'mine', rows: null, state: '', rank: 0, min: 5 }, note: '',
  };
  const P = () => d.progress;
  const look = () => world.paint(d.ch ? 0 : P().paint, BIKES[d.ch ? 0 : P().bike]);
  d.setProgress = raw => { d.progress = loadProgress(raw); d.best = d.progress.records[0]?.score || 0; d.dirty = true; d.shift = Object.assign({}, d.progress.shift); look(); };
  /** 지금 적용되는 효과. 오늘의 도전은 누구나 기본 오토바이 */
  d.perks = grip => perks(d.ch ? null : P(), grip);
  const stamp = () => { d.since = performance.now(); }; // 화면이 바뀌거나 무엇을 산 때. 바로 이어 눌린 것은 잘못 누른 것으로 본다
  const go = mode => { stamp(); d.mode = mode; d.note = ''; d.focus = -1; d.dirty = true; };

  // 오늘의 도전에서는 날짜로 정해진 순서대로 뽑아 모두 같은 콜을 받는다
  let dice = rand;
  const seeded = n => () => { n = (n + 0x6D2B79F5) | 0; let t = Math.imul(n ^ (n >>> 15), 1 | n); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const reseed = k => { dice = d.ch ? seeded(d.ch.day * 31 + d.ch.min * 7 + d.ch.calls * 1009 + k) : rand; };
  const pick = a => a[(dice() * a.length) | 0];

  function newCalls() {
    if (d.ch) d.ch.calls++; reseed(0);
    const order = STORES.map((_, i) => [dice(), i]).sort((a, b) => a[0] - b[0]).map(a => a[1]), first = d.ch ? (dice() * ROUTES.length) | 0 : d.made, pay = d.perks().pay;
    const one = (i, n, weather) => {
      const s = STORES[i], r = ROUTES[(first + n) % ROUTES.length], fee = Math.round((s.base + Math.round(r.dist / 100) * 300) * pay / 100) * 100;
      return Object.assign({}, s, r, { kind: pick(Object.keys(KINDS)), building: 102 + ((dice() * (BUILDINGS - 1)) | 0), weather, fee: fee + (d.ch ? 0 : repBonus(P(), s.store, fee)), rep: d.ch ? 0 : repLevel(P(), s.store) });
    };
    const bundleAt = (d.ch || P().rank >= 1) && dice() < 0.6 ? 2 : -1; // 묶음 배달은 '동네 라이더'부터
    d.calls = [0, 1, 2].map(n => {
      const p = dice(), weather = p < 0.45 ? 'clear' : p < 0.67 ? 'rain' : p < 0.83 ? 'fog' : 'snow', legs = [one(order[n], n, weather)];
      if (n === bundleAt) { const b = one(order[n], n + 1, weather), other = KINDS[legs[0].kind] === KINDS[b.kind]; if (other) b.kind = Object.keys(KINDS)[(Object.keys(KINDS).indexOf(b.kind) + 1) % 4]; legs.push(b); for (const l of legs) l.fee = Math.round(l.fee * 0.95 / 100) * 100; }
      return { legs, weather, fee: legs.reduce((a, l) => a + l.fee, 0), sec: Math.round(legs.reduce((a, l) => a + l.sec, 0) * (legs.length > 1 ? 0.9 : 1)), dist: legs.reduce((a, l) => a + l.dist, 0) };
    });
    if (!d.ch && P().rank >= 1 && (dice() < 0.2 || ++d.dry > 6)) { // 오래 안 나오면 꼭 한 번 나온다
      d.dry = 0; const x = pick(SPECIALS), c = d.calls[0], l = c.legs[0]; c.sp = x; c.weather = x.weather || c.weather;
      Object.assign(l, { store: x.store, food: x.food, fragile: x.fragile, cool: x.cool, weather: c.weather, rep: 0 }); l.fee = c.fee = Math.round(l.fee * x.pay / 100) * 100; c.sec = Math.round(c.sec * x.sec);
    }
    emit('call'); go('calls');
  }
  // 배우기: 정해진 길에서 안내를 보며 한 건을 배달한다
  function learn() {
    const r = ROUTES.find(x => x.name === '솔마루길'), l = Object.assign({}, STORES[1], r, { kind: 'house', building: 103, weather: 'clear', fee: 5000, rep: 0 });
    d.tut = true; d.calls = [{ legs: [l], weather: 'clear', fee: l.fee, sec: 240, dist: l.dist }]; emit('click'); reseed(0); accept(0);
  }
  function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = (dice() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; }
  const digits = () => String(1000 + ((dice() * 9000) | 0));
  function accept(i) {
    const c = d.calls[i]; if (!c) return;
    reseed(100 + i);
    d.sp = c.sp || null;
    d.legs = c.legs.map(l => Object.assign({ near: 0, tip: 0, short: 0 }, l)); d.leg = 0; d.job = d.legs[0];
    d.made++;
    const mine = digits();
    let twin = mine[0] + mine[2] + mine[1] + mine[3]; // 헷갈리는 번호
    if (twin === mine) twin = mine.slice(0, 3) + ((+mine[3] + 1) % 10);
    let other = digits(); while (other === mine || other === twin) other = digits();
    d.pickup = { mine, list: shuffle([mine, twin, other]), wrong: -1 };
    d.time = c.sec + d.perks().extra; d.ride = 0; d.food = 100; d.fine = 0; d.crashes = 0; d.violations = 0;
    emit('accept'); go('pickup');
  }
  function bag(i) {
    const p = d.pickup; if (!p || p.list[i] === undefined) return;
    if (p.list[i] !== p.mine) { p.wrong = i; d.time -= 5; d.dirty = true; emit('siren'); return; }
    emit('pickup'); if (d.legs.length > 1) go('order'); else begin(3);
  }
  function order(i) { if (i === 1) d.legs.reverse(); d.leg = 0; d.job = d.legs[0]; emit('accept'); begin(3); }
  function begin(count) {
    const j = d.job;
    d.cams = j.dist > 1000 ? [j.dist * 0.35, j.dist * 0.72] : [j.dist * 0.55];
    d.countdown = count; world.begin(j, d.cams); go('drive'); emit('countdown');
  }
  const tempOf = j => Math.round(clamp(100 - d.ride * j.cool * d.perks().cool, 0, 100));
  d.temp = () => (d.job ? tempOf(d.job) : 100);
  function arrive(info) { // 멈춤: 입구 가까이 서면 '깔끔한 정차'
    const j = d.job; reseed(300 + d.leg);
    j.clean = info.off < 2.5; j.temp = tempOf(j); j.left = d.time;
    let list;
    if (NAMES[j.kind]) list = pick(NAMES[j.kind]);
    else { const f = 2 + ((dice() * 18) | 0), u = 1 + ((dice() * 6) | 0); list = j.kind === 'office' ? [`${f}층 ${u}호`, `${f}층 ${(u % 6) + 1}호`, `${f + 1}층 ${u}호`, `${f > 9 ? f - 10 || 20 : f + 10}층 ${u}호`] : [`${f}0${u}`, `${f}0${(u % 6) + 1}`, `${f + 1}0${u}`, `${f}${u}0`]; }
    d.door = { mine: list[0], list: shuffle([...list]), wrong: [] };
    emit('arrive'); go('door');
  }
  function ring(i) {
    const p = d.door; if (!p || p.list[i] === undefined) return;
    if (p.list[i] !== p.mine) { if (!p.wrong.includes(i)) p.wrong.push(i); d.dirty = true; emit('siren'); return; }
    d.job.wrong = p.wrong.length; emit('pickup');
    if (d.ch) return next(); // 도전 중에는 대화를 건너뛴다
    talk(); go('talk');
  }
  function talk() { // 단골 이야기가 남아 있으면 가끔 그 손님이 나온다
    const j = d.job, g = GUESTS.filter(x => x.kind === j.kind && P().guests[x.id] < x.talk.length);
    if (g.length && dice() < 0.5) {
      const x = pick(g), ep = P().guests[x.id]++, last = ep >= 3 && ep % 2 === 1; // 4편과 6편에서 선물
      d.say = { name: x.name, coat: x.coat, line: x.talk[ep], ep: `이야기 ${ep + 1}/${x.talk.length}`, gift: last ? 5000 : 0 };
      if (last) { P().wallet += 5000; }
      emit('result'); return;
    }
    const key = d.time < 0 ? 'late' : d.food < 60 ? 'spill' : j.temp < 35 ? 'cold' : LINES[j.weather] && dice() < 0.6 ? j.weather : 'good';
    d.say = { name: KINDS[j.kind].name + ' 손님', coat: pick([[200, 90, 90], [90, 130, 200], [230, 180, 80], [110, 170, 120], [150, 120, 180]]), line: pick(LINES[key]), ep: '', gift: 0 };
  }
  function next() { // 묶음이면 다음 집으로, 아니면 정산
    if (d.leg < d.legs.length - 1) { d.leg++; d.job = d.legs[d.leg]; emit('accept'); begin(2); } else settle();
  }
  function settle() {
    const L = d.legs, late = d.time < 0, total = k => L.reduce((a, l) => a + (l[k] || 0), 0), hot_ = L.filter(l => l.temp >= 60).length, cold = L.some(l => l.temp < 35), clean = L.filter(l => l.clean).length;
    const rows = [], fee = total('fee'), w = WEATHER[L[0].weather];
    rows.push([late ? '배달료(지각)' : L.length > 1 ? '묶음 배달료' : '배달료', late ? Math.round(fee * 0.6) : fee]);
    if (total('tip')) rows.push(['위험수당', total('tip')]);
    if (!late && d.time >= 1) rows.push(['시간 보너스', Math.round(d.time) * 50]);
    if (hot_) rows.push(['갓 만든 그대로', 400 * hot_]);
    if (clean) rows.push(['깔끔한 정차', 500 * clean]);
    if (total('short')) rows.push(['지름길 수당', 600 * total('short')]);
    if (!d.crashes && !d.violations) rows.push(['무사고 보너스', 700 * L.length]);
    if (w.bonus) rows.push([w.label + ' 수당', w.bonus * L.length]);
    if (total('wrong')) rows.push(['문 착각', -500 * total('wrong')]);
    if (d.fine) rows.push(['과태료', -d.fine]);
    const spOk = !!d.sp && d.sp.ok(d); if (d.sp) rows.push(spOk ? ['특별 콜 성공', 3000] : ['특별 콜 실패', -Math.round(fee * 0.5)]);
    if (d.tut) rows.push(['첫걸음 축하금', P().tutored ? 0 : 5000]);
    const sum = Math.max(0, rows.reduce((a, r) => a + r[1], 0));
    const stars = clamp(5 - (d.food < 90) - (d.food < 60) - (d.food < 30) - late - (total('wrong') > 0) - cold, 1, 5);
    let record = false, loyal = 0, side = null;
    if (d.ch) { d.ch.total += sum; d.ch.count += L.length; d.ch.log.push([Math.round(d.ch.min * 60 - d.ch.left), d.ch.total]); P().wallet += sum; }
    else {
      d.shift.count += L.length; d.shift.total += sum; P().shift = Object.assign({}, d.shift); // 중간에 꺼도 근무가 이어진다
      record = d.shift.total > d.best; if (record) d.best = d.shift.total;
      loyal = addDelivery(P(), L[0].store, stars, sum) ? repLevel(P(), L[0].store) : 0; if (loyal && d.sp) loyal = 0;
      side = sideIncome(P(), L.length);
    }
    d.tut = false; P().tutored = true;
    const won_ = track(P(), { stars, near: total('near'), crashes: d.crashes, violations: d.violations, weather: L[0].weather, clean: clean > 0, tip: total('tip'), left: d.time, shiftCount: d.shift.count, sum, short: total('short'), bundle: L.length > 1, special: spOk }, Date.now());
    d.result = { won: won_, rows, sum, stars, late, food: Math.round(d.food), temp: Math.min(...L.map(l => l.temp)), record, loyal, side, store: L[0].store };
    emit('deliver'); emit('result'); world.idle(); go('result');
  }

  // ---------- 오늘의 도전 ----------
  function startDay(min) {
    d.ch = { min, day: kstDay(Date.now()), left: min * 60, total: 0, count: 0, calls: 0, sec: -1, log: [] }; const day = rollDaily(P(), Date.now()); d.tut = false;
    d.ch.first = !day.tried.includes(min); if (d.ch.first) day.tried.push(min); emit('result'); // 하루 첫 판만 온라인 순위에 올린다. 중간에 그만둬도 첫 판이다
    d.job = null; look(); emit('click'); newCalls();
  }
  d.tick = dt => { // 콜을 고르는 동안에도 시간이 간다. 출발 신호를 기다릴 때만 멈춘다
    const c = d.ch; if (!c || (d.mode === 'drive' && d.countdown > 0)) return;
    c.left -= dt; const s = Math.ceil(c.left); if (s !== c.sec) { c.sec = s; if (d.inMenu()) d.dirty = true; if (s === 10) emit('countdown'); }
    if (c.left <= 0) endDay(true);
  };
  function endDay(done) {
    const c = d.ch; if (!c) return;
    d.ch = null; dice = rand; const cutOff = d.mode === 'drive' || d.mode === 'door' || d.mode === 'pickup' || d.mode === 'order';
    d.job = null; world.idle(); look();
    if (!done) { d.last = null; emit('result'); return; }
    const best = c.count ? endDaily(P(), c.day, c.min, c.total, c.log) : { today: false, all: false };
    d.last = Object.assign({ cutOff }, c, best); emit('deliver'); emit('result'); go('dayend');
    if (c.first && c.total > 0) { d.unsent.push([c.total, c.count, c.day, c.min]); d.keep(d.unsent); send(); }
  }
  // 첫 판 기록 보내기. 인터넷이 끊겨 못 보낸 것은 두었다가 순위를 열 때 다시 보낸다
  // 보내기가 겹치지 않게 한 줄로 세우고, 서버가 받은 것만 지운다(그 전에 게임을 닫아도 남는다)
  let sending = Promise.resolve();
  const send = () => (sending = sending.then(flush).catch(() => {}));
  async function flush() {
    const now = Date.now(); d.unsent = d.unsent.filter(u => u[2] === kstDay(now) || u[2] === kstDay(now - 14 * 60000)); // 자정 뒤 15분까지는 서버가 어제 기록을 받는다
    if (!d.ranking) d.unsent = [];
    for (const u of d.unsent.slice()) try { await d.ranking.submit(d.name, ...u); d.unsent = d.unsent.filter(x => x !== u); } catch (e) { if (d.mode === 'dayend') { d.note = '전송 실패. [순위]를 눌러요'; d.dirty = true; } }
    d.keep(d.unsent);
  }
  d.send = send;
  /** 도전 중: 역대 최고 기록의 같은 시각과 견준 차이(원). 견줄 기록이 없으면 null */
  d.pace = () => { if (!d.ch) return null; const v = paceAt(P(), d.ch.min, d.ch.min * 60 - d.ch.left); return v === null ? null : d.ch.total - v; };
  const paceText = n => (n > 0 ? '+' : n < 0 ? '-' : '±') + num(Math.abs(n));
  d.paceText = paceText;
  function endOfShift() { // 근무 기록을 남긴다
    const { total, count } = d.shift;
    d.shift = { count: 0, total: 0 }; P().shift = { count: 0, total: 0 }; d.job = null;
    if (!count) return 0;
    const rank = endShift(P(), total, count, Date.now());
    d.best = P().records[0]?.score || 0;
    emit('result');
    return rank;
  }
  function quit() { // 퇴근: 근무한 게 있으면 기록 화면으로
    emit('click');
    if (d.ch) { endDay(false); return go('daily'); }
    world.idle();
    const rank = endOfShift();
    if (rank) { d.board = Object.assign(d.board, { tab: 'mine', rows: null, state: '', rank }); go('board'); } else go('title');
  }
  // 처음 화면으로 나가도 근무는 이어진다. 하던 배달만 취소된다
  function home() { emit('click'); d.tut = false; if (d.ch) endDay(false); d.job = null; world.idle(); go('title'); }
  function openBoard() { d.board = { tab: 'mine', rows: null, state: '', rank: 0, min: d.board.min }; emit('click'); go('board'); }
  function loadOnline(min) {
    d.board.tab = 'online'; d.board.min = min || d.board.min; d.board.rows = null; d.dirty = true; rollDaily(P(), Date.now());
    if (!d.ranking) { d.board.state = 'off'; return; }
    d.board.state = 'loading'; const m = d.board.min;
    send().then(() => d.ranking.top(kstDay(Date.now()), m, 6)).then(rows => { if (d.board.min !== m) return; d.board.rows = rows; d.board.state = 'ok'; d.dirty = true; }, () => { if (d.board.min !== m) return; d.board.state = 'fail'; d.dirty = true; });
  }
  const open = mode => () => { rollDay(P(), Date.now()); rollDaily(P(), Date.now()); emit('click'); go(mode); };
  const back = () => { emit('click'); go('title'); };
  function gain(msg) { stamp(); const w = checkBadges(P()); d.note = w.length ? w[0][0] + ' +' + num(w[0][1]) : msg; emit('bank'); emit('result'); d.dirty = true; }
  const poor = price => { d.note = `${num(price - P().wallet)}원 더 필요해요`; emit('click'); d.dirty = true; };
  function upgrade(key) {
    const price = priceOf(P(), key);
    if (buyUpgrade(P(), key)) gain('장착 완료!'); else if (price === null) { d.note = '이미 최고 단계'; d.dirty = true; } else poor(price);
  }
  function paint(i) {
    if (pickPaint(P(), i)) { look(); gain(PAINTS[i].name + ' 도색!'); } else poor(cut(P(), PAINTS[i].price));
  }
  function bike(i) {
    const r = pickBike(P(), i);
    if (r) { look(); gain(r === 'buy' ? BIKES[i].name + ' 구입!' : BIKES[i].name + ' 시동!'); } else poor(BIKES[i].price);
  }
  function house() {
    const h = HOMES[P().home + 1]; if (!h) return;
    if (buyHome(P())) { gain(h.name + ' 마련!'); emit('deliver'); if (P().home === HOMES.length - 1) go('ending'); } else poor(h.price);
  }
  function practice() { d.job = null; emit('click'); world.practice(); go('free'); }
  function start() { if (!P().tutored) return learn(); emit('click'); newCalls(); }
  function crew(i) {
    const lv = P().crew[i], c = crewCost(i, lv); if (i > 0 && !P().crew[i - 1]) { d.note = '앞의 후배를 먼저 들여요'; d.dirty = true; return; }
    if (hire(P(), i)) gain(lv ? CREW[i].name + ' 성장!' : CREW[i].name + ' 합류!'); else if (c !== null) poor(c);
  }
  function grow(what) {
    const c = what === 'menu' ? MENUS[P().shop.menu] && MENUS[P().shop.menu].price : BRANCHES[P().shop.branch];
    if (what === 'branch' && P().shop.menu < MENUS.length) { d.note = '메뉴를 모두 갖춘 뒤에 내요'; d.dirty = true; return; }
    if (growShop(P(), what)) gain(what === 'menu' ? '새 메뉴 출시!' : '분점을 냈어요!'); else if (c) poor(c);
  }
  function till() { const n = emptyTill(P()); if (n) gain('금고에서 ' + won(n)); else { d.note = '금고가 비어 있어요'; d.dirty = true; } }

  // ---------- 화면 ----------
  const OFF = [74, 80, 112], NAVY = [56, 62, 100], ORANGE = [236, 112, 44], GREEN = [34, 150, 110];
  function button(x, y, w, h, label, col, fn) {
    menu.rect(x, y + 3, w, h, [0, 0, 0], 120); menu.rect(x, y, w, h, col); menu.rect(x, y, w, 2, [255, 255, 255], 70);
    menu.text(label, x + w / 2, y + h / 2 - 8, [255, 255, 255], 1, 1);
    spot(x, y, w, h, fn);
  }
  const key = n => (d.touch ? '' : ` (${n})`);
  const T = (s, x, y, c, k, al, sh) => menu.text(s, x, y, c, k || 1, al || 0, sh);
  const dark = () => menu.rect(0, 0, MENU_W, MENU_H, [18, 20, 34], 244);
  const bar = (x, y, w, k, col) => { menu.rect(x, y, w, 5, [60, 66, 96]); menu.rect(x, y, w * clamp(k, 0, 1), 5, col || [236, 160, 60]); };
  function wrap(text, width) { // 띄어쓰기에서 줄을 바꾼다
    const out = []; let line = '';
    for (const w of text.split(' ')) { const t = line ? line + ' ' + w : w; if (menu.width(t) > width && line) { out.push(line); line = w; } else line = t; }
    return out.concat(line);
  }
  function aim(y) { // 다음 목표까지 얼마나 남았는지
    const a = nextAim(P()); if (!a) return T('모든 꿈을 이뤘어요', 111, y, [255, 228, 84], 1, 1);
    const left = a[1] - P().wallet; T(left > 0 ? `${a[0]}까지` : `${a[0]} 살 수 있어요!`, left > 0 ? 16 : 111, y, left > 0 ? [190, 196, 224] : [130, 240, 170], 1, left > 0 ? 0 : 1); if (left > 0) T(num(left), 206, y, [255, 228, 84], 1, 2);
    bar(16, y + 18, 190, P().wallet / a[1], left > 0 ? null : [80, 230, 150]);
  }
  const screens = {
    title() {
      const p = P(), r = RANKS[p.rank];
      menu.rect(0, 0, MENU_W, MENU_H, [8, 8, 20], 120);
      T('막콜', 111, 40, [255, 232, 90], 5, 1);
      T('LAST CALL', 111, 126, [255, 124, 192], 1, 1);
      const run = streakNow(p, Date.now()); T(run > 1 ? `${r.name} · 출근 ${run}일째` : r.name, 111, 148, [160, 232, 190], 1, 1);
      if (d.shift.count) T(`근무 중 ${d.shift.count}건 ${won(d.shift.total)}`, 111, 168, [222, 232, 255], 1, 1);
      button(31, 192, 160, 40, d.shift.count ? '이어서 근무' : '출근하기', ORANGE, start);
      button(31, 240, 160, 36, '오늘의 도전', [196, 48, 92], open('daily'));
      button(31, 284, 77, 30, '수첩', [34, 140, 104], open('note')); button(114, 284, 77, 30, '차고', [34, 120, 150], open('bikes'));
      button(31, 321, 77, 30, '내 꿈', [150, 110, 40], open('dream')); button(114, 321, 77, 30, '기록', [110, 70, 150], openBoard);
      button(31, 358, 77, 28, '연습', NAVY, practice); button(114, 358, 77, 28, '배우기', NAVY, learn);
      menu.rect(8, 396, 206, 74, [16, 18, 32], 200);
      T('지갑', 16, 402, [255, 255, 255]); T(won(p.wallet), 206, 402, [255, 228, 84], 1, 2); aim(424);
    },
    daily() {
      const g = P().daily;
      dark(); T('오늘의 도전', 111, 10, [255, 232, 90], 2, 1);
      ['정해진 시간 동안', '가장 많이 벌어 보세요.', '모두 같은 콜을 받고', '기본 오토바이로 달려요.', '순위에는 첫 판만 올라가요.'].forEach((t, i) => T(t, 111, 50 + i * 18, [206, 212, 236], 1, 1));
      CHALLENGES.forEach((m, i) => {
        const w = d.wide, y = w ? 2 + i * 79 : 150 + i * 94, [t1, t2] = w ? [38, 55] : [46, 64];
        const card = () => { const X = w ? 228 : 0, T = (s, x, y, c, k, al) => menu.text(s, x + X, y, c, k || 1, al || 0);
        menu.rect(8 + X, y, 206, w ? 76 : 86, [34, 38, 62]); button(16 + X, y + (w ? 5 : 8), 190, w ? 28 : 32, `${m}분 도전${g.tried.includes(m) ? '' : ' (첫 판)'}`, [196, 48, 92], () => startDay(m));
        T('오늘 최고', 16, y + t1, [176, 184, 220]); T(g.today[m] ? won(g.today[m]) : '-', 206, y + t1, [255, 228, 84], 1, 2);
        T('역대 최고', 16, y + t2, [176, 184, 220]); T(g.all[m] ? won(g.all[m]) : '-', 206, y + t2, [160, 232, 190], 1, 2); };
        if (w) free(card); else card();
      });
      button(56, 446, 110, 26, '돌아가기', NAVY, back);
    },
    dayend() {
      const c = d.last;
      dark(); T('도전 끝!', 111, 24, [255, 232, 90], 2, 1); T(`${c.min}분 동안 ${c.count}건`, 111, 72, [206, 212, 236], 1, 1);
      T(won(c.total), 111, 104, [255, 228, 84], 3, 1);
      if (c.all && c.count) T('역대 최고 기록!', 111, 172, [255, 124, 192], 1, 1); else if (c.today) T('오늘 최고 기록!', 111, 172, [255, 124, 192], 1, 1);
      if (c.cutOff) { T('끝나기 전에 못 마친 배달은', 111, 200, [150, 156, 190], 1, 1); T('기록에 들어가지 않아요', 111, 218, [150, 156, 190], 1, 1); }
      const g = P().daily; menu.rect(8, 250, 206, 60, [34, 38, 62]);
      T('오늘 최고', 16, 260, [176, 184, 220]); T(won(g.today[c.min]), 206, 260, [255, 228, 84], 1, 2); T('역대 최고', 16, 284, [176, 184, 220]); T(won(g.all[c.min]), 206, 284, [160, 232, 190], 1, 2);
      if (d.note) T(d.note, 111, 324, [255, 130, 120], 1, 1);
      button(31, 346, 160, 38, '다시 도전', [196, 48, 92], () => startDay(c.min));
      button(31, 394, 77, 32, '순위', [110, 70, 150], () => { emit('click'); go('board'); loadOnline(c.min); });
      button(114, 394, 77, 32, '공유', c.count ? [34, 120, 150] : OFF, () => { if (c.count) { d.note = '결과 그림을 만들어요'; emit('click'); emit('share'); } else d.note = '마친 배달이 없어요'; d.dirty = true; });
      button(31, 438, 160, 28, '처음으로', NAVY, back);
    },
    bikes() {
      const p = P();
      dark(); T('차고', 14, 8, [255, 232, 90], 2); T(won(p.wallet), 208, 16, [255, 228, 84], 1, 2);
      BIKES.forEach((b, i) => {
        const y = 42 + i * 53, own = p.bikes.includes(i), on = p.bike === i;
        menu.rect(8, y, 206, 49, on ? [40, 70, 66] : [34, 38, 62]); menu.rect(8, y, 4, 49, b.stripe);
        T(b.name, 18, y + 7, [255, 255, 255]); T(b.note, 18, y + 27, [176, 184, 220]);
        button(148, y + 6, 62, 20, on ? '타는 중' : own ? '타기' : b.price >= 10000 ? b.price / 10000 + '만' : num(b.price), on ? [60, 110, 96] : own ? [34, 120, 150] : p.wallet < b.price ? OFF : GREEN, () => bike(i));
      });
      T(d.note || '새 오토바이로 바꿔 보세요', 111, 418, d.note ? [130, 240, 170] : [150, 156, 190], 1, 1);
      button(10, 446, 98, 26, '돌아가기', NAVY, back); button(114, 446, 98, 26, '정비소', [34, 120, 150], open('garage'));
    },
    dream() {
      const p = P(), r = RANKS[p.rank], n = RANKS[p.rank + 1];
      dark(); T('내 꿈', 14, 8, [255, 232, 90], 2); T(won(p.wallet), 208, 16, [255, 228, 84], 1, 2);
      HOMES.forEach((h, i) => {
        const y = 42 + i * 58, have = p.home >= i, next_ = p.home + 1 === i;
        menu.rect(8, y, 206, 54, have ? [28, 66, 54] : [34, 38, 62]);
        T(have || next_ ? h.name : '???', 16, y + 8, have ? [130, 240, 170] : [255, 255, 255]); T(have || next_ ? h.note : '앞의 꿈을 먼저 이뤄요', 16, y + 30, [176, 184, 220]);
        if (next_) button(146, y + 5, 62, 22, h.price / 10000 + '만', p.wallet < h.price ? OFF : GREEN, house); else if (have) T(p.home === i ? '지금' : '지남', 206, y + 8, [160, 232, 190], 1, 2);
      });
      menu.rect(8, 338, 206, 70, [34, 38, 62]); T('등급', 16, 344, [176, 184, 220]); T(r.name, 206, 344, [255, 232, 90], 1, 2);
      if (n) { T(`${n.name}까지 ${num(n.need - p.stats.earned)}`, 16, 364, [206, 212, 236]); bar(16, 384, 190, (p.stats.earned - r.need) / (n.need - r.need)); } else T('가장 높은 등급이에요', 16, 364, [206, 212, 236]);
      T(`배달료 +${p.rank * 2}%`, 16, 390, [150, 156, 190]);
      T(d.note, 111, 418, [130, 240, 170], 1, 1);
      if (p.home < 3) button(56, 446, 110, 26, '돌아가기', NAVY, back);
      else { button(8, 446, 68, 26, '돌아가기', NAVY, back); button(80, 446, 62, 26, '후배', [34, 120, 150], open('crew')); button(146, 446, 68, 26, '내 가게', p.home >= 4 ? [150, 110, 40] : OFF, () => { if (p.home >= 4) open('shop')(); else { d.note = '내 가게를 먼저 열어요'; d.dirty = true; } }); }
    },
    crew() {
      const p = P(); dark(); T('후배', 14, 8, [255, 232, 90], 2); T(won(p.wallet), 208, 16, [255, 228, 84], 1, 2);
      T('배달 1건을 마칠 때마다', 111, 46, [176, 184, 220], 1, 1); T('후배도 돈을 벌어 와요', 111, 64, [176, 184, 220], 1, 1);
      CREW.forEach((c, i) => {
        const y = 92 + i * 104, lv = p.crew[i], cost = crewCost(i, lv);
        menu.rect(8, y, 206, 96, lv ? [28, 56, 62] : [34, 38, 62]); T(c.name, 16, y + 7, [255, 255, 255]); T(c.line, 16, y + 27, [176, 184, 220]);
        for (let k = 0; k < CREW_MAX; k++) menu.rect(16 + k * 12, y + 54, 9, 9, k < lv ? [80, 230, 150] : [74, 80, 112]);
        T(`건당 ${num(crewPay(i, Math.max(1, lv)))}`, 206, y + 50, [255, 228, 84], 1, 2);
        button(16, y + 68, 190, 22, cost === null ? '최고 단계' : `${lv ? '키우기' : '들이기'} ${num(cost)}`, cost === null || p.wallet < cost ? OFF : GREEN, () => crew(i));
      });
      T(d.note, 111, 412, [130, 240, 170], 1, 1); button(56, 446, 110, 26, '돌아가기', NAVY, open('dream'));
    },
    shop() {
      const p = P(), sale = shopSale(p); dark(); T('막콜상회', 14, 8, [255, 232, 90], 2); T(won(p.wallet), 208, 42, [255, 228, 84], 1, 2); T('지갑', 14, 42, [176, 184, 220]);
      menu.rect(8, 64, 206, 78, [60, 44, 34]); T('금고', 16, 70, [255, 236, 200]); T(won(p.shop.till), 206, 70, [255, 228, 84], 1, 2); bar(16, 90, 190, p.shop.till / (sale * TILL || 1)); T(`배달 1건마다 ${num(sale)}`, 16, 98, [214, 190, 160]); button(146, 112, 62, 24, '꺼내기', p.shop.till ? GREEN : OFF, till);
      MENUS.forEach((m, i) => {
        const y = 150 + i * 36, have = i < p.shop.menu, next_ = i === p.shop.menu;
        menu.rect(8, y, 206, 32, have ? [28, 66, 54] : [34, 38, 62]); T(have || next_ ? m.name : '???', 16, y + 8, have ? [130, 240, 170] : [255, 255, 255]);
        if (next_) button(146, y + 4, 62, 22, m.price / 10000 + '만', p.wallet < m.price ? OFF : GREEN, () => grow('menu')); else T(have ? '+' + num(m.sale) : '', 206, y + 8, [255, 228, 84], 1, 2);
      });
      const b = BRANCHES[p.shop.branch]; menu.rect(8, 334, 206, 66, [34, 38, 62]); T(`분점 ${p.shop.branch}곳`, 16, 341, [255, 255, 255]); T('분점마다 매출 한 배 추가', 111, 380, [176, 184, 220], 1, 1);
      if (b) button(146, 339, 62, 24, b / 10000 + '만', p.wallet < b || p.shop.menu < MENUS.length ? OFF : GREEN, () => grow('branch')); else T('모두 열었어요', 206, 341, [130, 240, 170], 1, 2);
      T(d.note, 111, 412, [130, 240, 170], 1, 1); button(56, 446, 110, 26, '돌아가기', NAVY, open('dream'));
    },
    ending() {
      menu.rect(0, 0, MENU_W, MENU_H, [30, 22, 34]);
      for (let i = 0; i < 40; i++) panel.rect((i * 71) % panel.w, (i * 37) % (d.wide ? 60 : 170), 1 + i % 2, 1 + i % 2, [255, 240, 200]);
      menu.rect(30, 190, 162, 90, [120, 74, 54]); menu.rect(22, 170, 178, 28, ORANGE); T('막콜상회', 111, 176, [255, 250, 230], 1, 1);
      menu.rect(42, 210, 60, 50, [255, 224, 150]); menu.rect(120, 208, 50, 72, [70, 44, 36]); menu.rect(124, 212, 42, 40, [255, 224, 150]); menu.rect(0, 280, 222, 4, [60, 54, 70]);
      ['낡은 스쿠터 한 대로 시작해', '드디어 내 가게를 열었어요.', '오늘 밤 마지막 콜은', '우리 가게에서 나갑니다.'].forEach((t, i) => T(t, 111, 304 + i * 22, [255, 240, 214], 1, 1));
      button(31, 410, 160, 36, '계속 달리기', ORANGE, back);
    },
    note() {
      const p = P(), goals = rollDay(p, Date.now()), row = (y, v, need, done) => { menu.rect(16, y, 190, 5, [60, 66, 96]); menu.rect(16, y, 190 * clamp(v / need, 0, 1), 5, done ? [80, 230, 150] : [236, 160, 60]); };
      menu.rect(0, 0, MENU_W, MENU_H, [18, 20, 34], 244);
      T('수첩', 111, 8, [255, 232, 90], 2, 1); T('오늘의 목표', 14, 40, [255, 255, 255]);
      goals.forEach((g, i) => {
        const y = 58 + i * 30, done = p.goals.done.includes(g.id);
        menu.rect(8, y, 206, 28, [34, 38, 62]); T(g.name, 14, y + 3, done ? [130, 240, 170] : [224, 228, 246]);
        T(done ? '완료' : '+' + g.reward / 1000 + '천', 208, y + 3, done ? [130, 240, 170] : [255, 228, 84], 1, 2); row(y + 21, p.goals.got[g.id], g.need, done);
      });
      T(`업적 ${p.badges.length}/${BADGES.length}`, 14, 150, [255, 255, 255]);
      BADGES.forEach((b, i) => {
        const y = 168 + i * 17.5, done = p.badges.includes(b.id), v = Math.min(b.need, b.v(p));
        menu.rect(8, y, 206, 16, done ? [28, 66, 54] : [34, 38, 62]); T(b.name, 14, y, done ? [130, 240, 170] : [206, 212, 236]);
        T(done ? '완료' : `${v}/${b.need}`, 208, y, done ? [130, 240, 170] : [255, 228, 84], 1, 2);
      });
      button(8, 452, 68, 24, '돌아가기', NAVY, back); button(80, 452, 62, 24, '이번 주', [34, 120, 150], open('week')); button(146, 452, 68, 24, '손님', [150, 110, 40], open('guests'));
    },
    week() {
      const p = P(), goals = rollWeek(p, Date.now()), run = streakNow(p, Date.now()), today = p.streak.count === run && run > 0 ? (run - 1) % 7 : -1;
      dark(); T('이번 주', 111, 10, [255, 232, 90], 2, 1); T('월요일마다 새로 시작해요', 111, 46, [176, 184, 220], 1, 1);
      goals.forEach((g, i) => {
        const y = 70 + i * 58, done = p.week.done.includes(g.id);
        menu.rect(8, y, 206, 52, done ? [28, 66, 54] : [34, 38, 62]); T(g.name, 16, y + 5, done ? [130, 240, 170] : [255, 255, 255]); T(done ? '완료' : '+' + num(g.reward), 206, y + 5, done ? [130, 240, 170] : [255, 228, 84], 1, 2);
        T(`${num(p.week.got[g.id])} / ${num(g.need)}`, 16, y + 24, [176, 184, 220]); bar(16, y + 43, 190, p.week.got[g.id] / g.need, done ? [80, 230, 150] : null);
      });
      T(run ? `연속 출근 ${run}일째` : '연속 출근', 111, 254, [255, 255, 255], 1, 1); T('그날 첫 배달 때 받아요', 111, 274, [176, 184, 220], 1, 1);
      STREAK.forEach((n, i) => {
        const x = i < 4 ? 8 + i * 52 : 8 + (i - 4) * 69.5, w = i < 4 ? 50 : 67, y = i < 4 ? 298 : 350, got = i <= today;
        menu.rect(x, y, w, 48, got ? [28, 66, 54] : i === 6 ? [90, 66, 24] : [34, 38, 62]); T(`${i + 1}일`, x + w / 2, y + 5, got ? [130, 240, 170] : [206, 212, 236], 1, 1); T(num(n), x + w / 2, y + 26, got ? [130, 240, 170] : [255, 228, 84], 1, 1);
      });
      T('7일을 채우면 1일부터 다시', 111, 408, [150, 156, 190], 1, 1); button(56, 446, 110, 26, '돌아가기', NAVY, open('note'));
    },
    guests() { // 만난 손님의 이야기를 다시 읽는다
      const p = P(), r = d.read || {};
      dark(); T('단골 손님', 111, 8, [255, 232, 90], 2, 1);
      GUESTS.forEach((g, i) => {
        const y = 44 + i * 28, n = p.guests[g.id], on = r.id === g.id;
        menu.rect(8, y, 206, 25, on ? [110, 80, 30] : n ? [40, 50, 76] : [30, 32, 50]); menu.rect(8, y, 4, 25, n ? g.coat : [60, 66, 96]);
        T(n ? g.name : '아직 못 만난 손님', 16, y + 4, n ? [255, 255, 255] : [120, 126, 160]); T(n ? `${n}/${g.talk.length}` : '', 210, y + 4, n >= g.talk.length ? [130, 240, 170] : [255, 228, 84], 1, 2);
        if (n) spot(8, y, 206, 25, () => { d.read = { id: g.id, ep: on ? (r.ep + 1) % n : 0 }; emit('click'); d.dirty = true; });
      });
      const g = GUESTS.find(x => x.id === r.id && p.guests[x.id]); menu.rect(8, 328, 206, 112, [30, 34, 56]);
      if (g) { wrap(g.talk[r.ep], 190).slice(0, 4).forEach((l, i) => T(l, 16, 334 + i * 21, [240, 242, 250])); T(p.guests[g.id] > 1 ? `이야기 ${r.ep + 1} · 누르면 다음` : `이야기 ${r.ep + 1}`, 206, 420, [160, 232, 190], 1, 2); }
      else { T('손님을 누르면', 111, 364, [176, 184, 220], 1, 1); T('들은 이야기를 다시 읽어요', 111, 384, [176, 184, 220], 1, 1); }
      button(56, 448, 110, 26, '돌아가기', NAVY, open('note'));
    },
    garage() {
      const p = P();
      menu.rect(0, 0, MENU_W, MENU_H, [18, 20, 34], 244);
      T('정비소', 111, 10, [255, 232, 90], 2, 1);
      T('지갑 ' + won(p.wallet), 111, 46, [255, 228, 84], 1, 1);
      UPGRADES.forEach((u, i) => {
        const y = 70 + i * 66, price = priceOf(p, u.key);
        menu.rect(8, y, 206, 60, [34, 38, 62]);
        T(u.name, 16, y + 8, [255, 255, 255]);
        T(u.note, 16, y + 32, [176, 184, 220]);
        for (let k = 0; k < PRICES.length; k++) menu.rect(88 + k * 10, y + 11, 7, 11, k < p.level[u.key] ? [80, 230, 150] : [74, 80, 112]);
        button(128, y + 15, 80, 28, price === null ? '최고' : price.toLocaleString('en-US'), price === null || p.wallet < price ? [74, 80, 112] : [34, 150, 110], () => upgrade(u.key));
      });
      T('차체 색', 111, 338, [255, 255, 255], 1, 1);
      PAINTS.forEach((c, i) => {
        const x = 10 + i * 52, own = p.owned.includes(i);
        menu.rect(x - 2, 358, 50, 34, p.paint === i ? [255, 232, 90] : [60, 66, 96]); menu.rect(x, 360, 46, 30, c.color);
        T(own ? c.name : (cut(p, c.price) / 1000) + '천', x + 23, 394, own ? [220, 224, 240] : [255, 228, 84], 1, 1);
        spot(x - 2, 356, 50, 56, () => paint(i));
      });
      if (d.note) T(d.note, 111, 420, [130, 240, 170], 1, 1);
      button(10, 446, 98, 26, '돌아가기', NAVY, back); button(114, 446, 98, 26, '차고', [34, 120, 150], open('bikes'));
    },
    board() {
      const b = d.board, g = P().daily;
      dark(); T('기록', 111, 10, [255, 232, 90], 2, 1);
      button(12, 52, 96, 28, '근무 기록', b.tab === 'mine' ? ORANGE : NAVY, () => { b.tab = 'mine'; d.dirty = true; });
      button(114, 52, 96, 28, '도전 순위', b.tab === 'online' ? ORANGE : NAVY, () => loadOnline());
      const row = (y, left, right, hi) => { menu.rect(10, y, 202, 26, hi ? [110, 80, 30] : [32, 36, 58]); T(left, 16, y + 5, hi ? [255, 232, 90] : [206, 212, 236]); T(right, 206, y + 5, [255, 255, 255], 1, 2); };
      if (b.tab === 'mine') {
        const list = P().records;
        if (!list.length) T('아직 근무 기록이 없어요', 111, 200, [176, 184, 220], 1, 1);
        list.forEach((r, i) => { const t = new Date(r.at); row(94 + i * 30, `${i + 1}. ${t.getMonth() + 1}/${t.getDate()} ${r.count}건`, won(r.score), i + 1 === b.rank); });
        if (b.rank) T(`이번 근무 ${b.rank}위!`, 111, 404, [255, 124, 192], 1, 1);
      } else {
        CHALLENGES.forEach((m, i) => button(12 + i * 68, 90, 62, 24, m + '분', b.min === m ? [196, 48, 92] : NAVY, () => loadOnline(m)));
        row(126, '내 오늘 최고', g.today[b.min] ? won(g.today[b.min]) : '-', true); row(156, '내 역대 최고', g.all[b.min] ? won(g.all[b.min]) : '-', true);
        T('오늘 온라인 순위', 111, 196, [255, 255, 255], 1, 1);
        if (b.state === 'off') { T('온라인 순위가 꺼져 있어요', 111, 240, [206, 212, 236], 1, 1); T('README의 설정을 하면', 111, 264, [150, 156, 190], 1, 1); T('켤 수 있어요', 111, 282, [150, 156, 190], 1, 1); }
        else if (b.state !== 'ok') T(b.state === 'loading' ? '불러오는 중' : '불러오지 못했어요', 111, 240, [206, 212, 236], 1, 1);
        else if (!b.rows.length) T('아직 순위가 없어요', 111, 240, [176, 184, 220], 1, 1);
        else b.rows.slice(0, 6).forEach((r, i) => row(220 + i * 30, `${i + 1}. ${r.name}`, won(r.score), false));
      }
      button(56, 446, 110, 26, '돌아가기', NAVY, back);
    },
    calls() {
      dark();
      T('새 콜 3건', 111, 12, [255, 255, 255], 2, 1);
      T(d.ch ? `도전 ${d.ch.count}건 ${won(d.ch.total)}` : `오늘 ${d.shift.count}건 ${won(d.shift.total)}`, 111, 48, [160, 232, 190], 1, 1);
      d.calls.forEach((c, i) => {
        const y = 70 + i * 124, a = c.legs[0], b = c.legs[1], w = WEATHER[c.weather];
        menu.rect(8, y, 206, 115, c.sp ? [255, 226, 130] : b ? [255, 240, 206] : [240, 238, 232]); menu.rect(8, y, 5, 115, c.sp ? [150, 90, 200] : b ? [196, 48, 92] : ORANGE);
        T(c.sp ? c.sp.name : a.store, 20, y + 6, c.sp ? [110, 40, 160] : [20, 20, 26], 1, 0, false);
        if (a.rep) T('★'.repeat(a.rep), 90, y + 6, [220, 140, 0], 1, 0, false);
        T(won(c.fee), 206, y + 6, [210, 86, 20], 1, 2, false);
        T(b ? `묶음 2곳 · ${(c.dist / 1000).toFixed(1)}km · ${c.sec}초` : `${a.food} · ${(c.dist / 1000).toFixed(1)}km · ${c.sec}초`, 20, y + 26, b ? [176, 30, 70] : [76, 76, 88], 1, 0, false);
        T(b ? KINDS[a.kind].name + ' + ' + KINDS[b.kind].name : KINDS[a.kind].name, 20, y + 45, [76, 76, 88], 1, 0, false);
        if (!b) T(w.label + (w.bonus ? ' +' + w.bonus : ''), 206, y + 45, w.bonus ? [34, 90, 190] : [120, 120, 130], 1, 2, false);
        if (c.sp) T('성공: ' + c.sp.tip, 20, y + 64, [150, 40, 90], 1, 0, false); else T(a.fragile > 1.3 ? '흔들림 주의' : a.cool > 0.6 ? (a.store === '눈꽃빙수' ? '빨리 녹아요' : '빨리 식어요') : '튼튼함', 20, y + 64, a.fragile > 1.3 || a.cool > 0.6 ? [196, 40, 40] : [34, 128, 88], 1, 0, false);
        if (b) T(w.label + (w.bonus ? ' +' + w.bonus * 2 : ''), 206, y + 64, w.bonus ? [34, 90, 190] : [120, 120, 130], 1, 2, false); else if (a.fork && !c.sp) T('지름길 있음', 206, y + 64, [120, 70, 160], 1, 2, false);
        button(20, y + 83, 182, 26, '콜 수락' + key(i + 1), GREEN, () => accept(i));
      });
      button(56, 446, 110, 24, d.ch ? '그만하기' : '퇴근하기', NAVY, quit);
    },
    order() {
      dark(); T('어디부터 갈까요?', 111, 16, [255, 232, 90], 1, 1); T('나중 집 음식은 더 식어요', 111, 40, [176, 184, 220], 1, 1);
      d.legs.forEach((l, i) => {
        const y = 74 + i * 176;
        menu.rect(8, y, 206, 164, [34, 38, 62]); menu.rect(8, y, 206, 44, KINDS[l.kind].color); T(`${KINDS[l.kind].name} ${KINDS[l.kind].of(l.building)}`, 111, y + 14, [255, 255, 255], 1, 1);
        T(`${l.name} ${(l.dist / 1000).toFixed(1)}km`, 16, y + 54, [222, 228, 246]); T(l.fork ? '지름길 있음' : '지름길 없음', 16, y + 74, l.fork ? [200, 160, 240] : [150, 156, 190]); T(`배달료 ${won(l.fee)}`, 16, y + 94, [255, 228, 84]);
        button(20, y + 122, 182, 32, '여기부터' + key(i + 1), GREEN, () => order(i));
      });
    },
    pickup() {
      const p = d.pickup, j = d.job;
      menu.rect(0, 0, MENU_W, MENU_H, [196, 180, 160]);
      const pw = panel.w, floor = d.wide ? 224 : 284; // 벽 타일과 계산대
      for (let x = 0; x < pw; x += 28) panel.rect(x, 0, 1, floor - 88, [164, 148, 132]);
      for (let y = 0; y < floor - 88; y += 28) panel.rect(0, y, pw, 1, [164, 148, 132]);
      panel.rect(0, floor, pw, 24, [214, 168, 112]); panel.rect(0, floor + 24, pw, 172, [118, 80, 56]);
      menu.rect(12, 18, 198, 54, [122, 52, 40]); T(j.store, 111, 29, [255, 236, 200], 2, 1);
      T(d.legs.length > 1 ? j.food + ' (두 집)' : j.food, 111, 88, [70, 44, 32], 1, 1, false);
      p.list.forEach((n, i) => {
        const x = 8 + i * 71, bad = p.wrong === i;
        const body = bad ? [226, 140, 130] : [236, 236, 232];
        menu.rect(x + 8, 198, 48, 8, body); menu.rect(x + 3, 206, 58, 14, body); menu.rect(x, 220, 64, 64, body);
        for (let k = 0; k < 14; k++) { menu.rect(x + 16 - k, 160 + k * 3, 10, 3, [214, 214, 210]); menu.rect(x + 38 + k, 160 + k * 3, 10, 3, [214, 214, 210]); }
        menu.rect(x + 10, 224, 44, 50, [255, 255, 255]);
        T(n, x + 32, 230, [16, 16, 20], 1, 1, false);
        for (let k = 0; k < 14; k++) menu.rect(x + 15 + k * 2.5, 250, (k * 7 + i * 3) % 3 ? 1 : 2, 16, [30, 30, 30]);
        spot(x, 156, 68, 130, () => bag(i));
      });
      menu.rect(38, 320, 146, 150, [14, 14, 18]); menu.rect(42, 324, 138, 142, [236, 238, 232]);
      menu.rect(42, 324, 138, 20, [34, 140, 100]); T('매장 픽업', 111, 326, [255, 255, 255], 1, 1, false);
      T('내 픽업 번호', 111, 350, [70, 70, 76], 1, 1, false);
      menu.rect(54, 370, 114, 44, [250, 204, 40]); T(p.mine, 111, 376, [16, 16, 20], 2, 1, false);
      T(p.wrong >= 0 ? '번호 다름! -5초' : '같은 봉투 고르기', 111, 422, p.wrong >= 0 ? [200, 30, 30] : [60, 60, 66], 1, 1, false);
      if (!d.touch) T('(키보드 1 2 3)', 111, 442, [120, 120, 126], 1, 1, false);
    },
    door() {
      const p = d.door, j = d.job, K = KINDS[j.kind], big = menu.width(p.mine) > 60 ? 1 : 2;
      menu.rect(0, 0, MENU_W, MENU_H, K.color.map(v => v * 0.34));
      panel.rect(0, d.wide ? 208 : 392, panel.w, 88, [92, 86, 84]);
      T(K.of(j.building) + ' 도착! 어느 문일까요?', 111, 14, [255, 255, 255], 1, 1);
      if (j.clean) T('깔끔한 정차 +500', 111, 34, [130, 240, 170], 1, 1);
      menu.rect(40, 58, 142, 72, [14, 14, 18]); menu.rect(44, 62, 134, 64, [236, 238, 232]);
      T('받는 곳', 111, 68, [70, 70, 76], 1, 1, false); T(p.mine + (j.kind === 'apt' ? '호' : ''), 111, big > 1 ? 90 : 98, [16, 16, 20], big, 1, false);
      p.list.forEach((n, i) => {
        const x = d.wide ? 29 + i * 102 : 16 + (i % 2) * 102, y = d.wide ? 108 : 146 + (i >> 1) * 124, bad = p.wrong.includes(i), draw = () => {
        menu.rect(x - 3, y - 3, 94, 120, [34, 34, 46]);
        const c = bad ? [148, 70, 70] : j.kind === 'office' ? [120, 146, 168] : j.kind === 'market' ? [168, 120, 60] : [146, 112, 86];
        menu.rect(x, y, 88, 117, c); if (j.kind === 'market') for (let k = 0; k < 6; k++) menu.rect(x + k * 15, y, 8, 8, [230, 230, 220]);
        if (j.kind === 'office') menu.rect(x + 43, y + 36, 2, 81, [60, 76, 92]); else { menu.rect(x + 8, y + 40, 72, 3, c.map(v => v * 0.75)); menu.rect(x + 8, y + 78, 72, 3, c.map(v => v * 0.75)); menu.rect(x + 70, y + 58, 8, 8, [236, 200, 90]); }
        menu.rect(x + 3, y + 11, 82, 22, [236, 230, 214]); T(n, x + 44, y + 14, [24, 20, 20], 1, 1, false);
        spot(x, y, 88, 117, () => ring(i)); }; if (d.wide) free(draw); else draw();
      });
      T(p.wrong.length ? '다른 집이에요! -500' : '맞는 문 고르기', 111, 410, p.wrong.length ? [255, 130, 120] : [255, 255, 255], 1, 1);
      if (!d.touch) T('(키보드 1 2 3 4)', 111, 432, [190, 190, 204], 1, 1);
    },
    talk() {
      const t = d.say, K = KINDS[d.job.kind], c = t.coat;
      menu.rect(0, 0, MENU_W, MENU_H, K.color.map(v => v * 0.4));
      menu.rect(48, 30, 126, 214, K.color.map(v => v * 0.7)); menu.rect(56, 38, 110, 206, [255, 226, 170]); // 열린 문과 불빛
      menu.rect(68, 176, 86, 68, c); menu.rect(60, 188, 12, 56, c.map(v => v * 0.85)); menu.rect(150, 188, 12, 56, c.map(v => v * 0.85));
      menu.rect(101, 162, 20, 18, [214, 176, 148]); menu.rect(84, 106, 54, 62, [236, 200, 172]); menu.rect(80, 96, 62, 22, [58, 44, 42]); menu.rect(80, 112, 7, 26, [58, 44, 42]); menu.rect(135, 112, 7, 26, [58, 44, 42]);
      menu.rect(96, 134, 6, 7, [40, 32, 34]); menu.rect(120, 134, 6, 7, [40, 32, 34]); menu.rect(104, 153, 14, 3, [186, 92, 84]);
      menu.rect(8, 256, 206, 146, [14, 16, 28]); menu.rect(10, 258, 202, 142, [30, 34, 56]);
      T(t.name, 18, 264, [255, 232, 90]); if (t.ep) T(t.ep, 18, 378, [160, 232, 190]);
      wrap(t.line, 186).slice(0, 4).forEach((l, i) => T(l, 18, 290 + i * 21, [240, 242, 250]));
      if (t.gift) T('+' + num(t.gift), 206, 378, [255, 228, 84], 1, 2);
      button(31, 416, 160, 40, d.leg < d.legs.length - 1 ? '다음 집으로' : '정산하기', ORANGE, next);
    },
    result() {
      const r = d.result;
      dark(); T('배달 완료', 111, 14, [255, 232, 90], 2, 1);
      T('★'.repeat(r.stars) + '☆'.repeat(5 - r.stars), 111, 50, [255, 196, 50], 2, 1);
      const step = rowStep(r.rows.length);
      r.rows.forEach((w, i) => {
        T(w[0], 16, 86 + i * step, [190, 196, 224]);
        T((w[1] < 0 ? '-' : i ? '+' : '') + won(Math.abs(w[1])), 206, 86 + i * step, w[1] < 0 ? [255, 130, 120] : [255, 255, 255], 1, 2);
      });
      const y = 90 + r.rows.length * step;
      menu.rect(16, y - 3, 190, 2, [90, 96, 130]);
      T('수입', 16, y + 6, [255, 255, 255]); T(won(r.sum), 206, y + 3, [255, 228, 84], 2, 2);
      T(`상태 ${r.food}%  온도 ${r.temp}%`, 16, y + 36, [150, 156, 190]);
      const msg = r.won.length ? [`${r.won[0][0]} +${num(r.won[0][1])}`, [130, 240, 170]] : r.loyal ? [`${r.store} 단골 ${r.loyal}단계!`, [255, 196, 50]] : r.record && d.shift.count > 1 ? ['최고 수입 갱신!', [255, 124, 192]] : null;
      const tight = r.won.length > 1 && y + 73 > 326; // 자리가 모자라면 한 줄로 줄인다
      if (tight) T(`목표·업적 ${r.won.length}개 달성`, 111, y + 56, msg[1], 1, 1); else if (msg) T(msg[0], 111, y + 56, msg[1], 1, 1); if (r.won.length > 1 && !tight) T(`그 밖에 ${r.won.length - 1}개 달성`, 111, y + 73, [130, 240, 170], 1, 1);
      if (d.ch) { const g = d.pace(); if (g !== null) T(`최고 기록보다 ${paceText(g)}`, 111, 346, g < 0 ? [255, 130, 120] : [130, 240, 170], 1, 1); T(`도전 ${d.ch.count}건 ${won(d.ch.total)}`, 111, 366, [255, 124, 192], 1, 1); } else { if (r.side && r.side.crew) T(`후배 +${num(r.side.crew)}${r.side.sale ? ` 가게 +${num(r.side.sale)}` : ''}`, 111, 344, [160, 232, 190], 1, 1); aim(364); }
      const two = d.wide; // 가로에서는 두 단추를 나란히
      button(two ? 8 : 31, 396, two ? 124 : 160, 38, '다음 콜 받기', ORANGE, newCalls);
      button(two ? 138 : 31, two ? 396 : 442, two ? 76 : 160, two ? 38 : 28, d.ch ? '그만하기' : '퇴근하기', NAVY, quit);
    },
  };

  d.inMenu = () => d.mode !== 'drive' && d.mode !== 'free';
  d.draw = () => {
    if (!d.dirty) return;
    d.dirty = false; hot = []; menu.clear();
    WIDE.rows = d.result ? d.result.rows.length : 0; const w = WIDE[d.mode === 'board' && d.board.tab === 'online' ? 'online' : d.mode];
    map = d.wide ? (typeof w === 'function' ? w() : w) || [] : null;
    if (screens[d.mode]) screens[d.mode]();
    map = null; // 아래는 어느 배치든 같은 자리
    if (d.ch) { menu.rect(0, 0, 44, 20, d.ch.left < 30 ? [200, 40, 50] : [196, 48, 92]); T(clock(d.ch.left), 22, 2, [255, 255, 255], 1, 1); }
    const h = hot[d.focus]; // 게임패드·방향키로 고른 단추
    if (h) { const [x, y, w, hh] = h, c = [255, 255, 255]; menu.rect(x - 2, y - 2, w + 4, 2, c); menu.rect(x - 2, y + hh, w + 4, 2, c); menu.rect(x - 2, y, 2, hh, c); menu.rect(x + w, y, 2, hh, c); }
    menu.flush();
  };
  d.clock = clock;
  /** 배우기 안내 글(두 줄까지). b: 바이크, road: 'road'|'short'|'alley' */
  d.guide = (b, road, left, touch) => {
    if (!d.tut) return null;
    if (road === 'short') return ['서 있는 차와 로봇을 피해요', '부딪히지 않으면 수당이 있어요'];
    if (road === 'alley') return left > 45 ? ['노란 방지턱은 천천히 넘어요', '주황 막대가 음식 온도예요'] : [touch ? '[제동]을 눌러 멈춰요' : '↓ 를 눌러 멈춰요', '초록 표시 앞이면 깔끔한 정차'];
    const s = b.s - d.job.start;
    if (s < 45) return ['자동으로 달려요', touch ? '화면을 누른 채 좌우로 끌어요' : '← → 로 옆으로 움직여요'];
    if (s < 105) return ['노란 선 왼쪽은 마주 오는 차로', '5초 넘게 달리면 과태료예요'];
    if (s < 180) return ['오른쪽 끝 차로로 가면 지름길', '그대로 가면 큰길이에요'];
    if (s < 420) return ['차 옆을 가깝게 스치면', '위험수당이 쌓여요'];
    if (s < 640) return ['단속 카메라 앞에서는', `시속 ${d.job.limit}km 아래로`];
    return ['곧 주택가예요', '속도를 줄일 준비를 해요'];
  };
  d.tap = (x, y) => {
    d.draw(); d.focus = -1;
    for (let i = hot.length - 1; i >= 0; i--) { const [hx, hy, w, h, fn] = hot[i]; if (x >= hx && x < hx + w && y >= hy && y < hy + h) { fn(); return true; } }
    let near = null, gap = 7; // 손가락이 살짝 빗나가면 가장 가까운 단추로 본다
    if (d.touch) for (const h of hot) { const g = Math.hypot(Math.max(h[0] - x, 0, x - h[0] - h[2]), Math.max(h[1] - y, 0, y - h[1] - h[3])); if (g < gap) { gap = g; near = h; } }
    if (near) { near[4](); return true; }
    return false;
  };
  /** 화면 모양이 바뀌면 배치를 바꾼다 */
  d.layout = wide => { d.wide = wide; panel = wide ? broad : tall; d.focus = -1; d.dirty = true; return panel; };
  /** 마우스가 올라간 단추를 밝힌다. 단추 위면 true */
  d.hover = (x, y) => {
    d.draw(); let n = -1;
    for (let i = hot.length - 1; i >= 0 && n < 0; i--) { const [hx, hy, w, h] = hot[i]; if (x >= hx && x < hx + w && y >= hy && y < hy + h) n = i; }
    if (n !== d.focus) { d.focus = n; d.dirty = true; } return n >= 0;
  };
  /** 방향키·게임패드로 단추 옮기기 */
  d.move = (dx, dy) => {
    d.draw(); if (!hot.length) return;
    if (d.focus < 0 || !hot[d.focus]) { d.focus = 0; d.dirty = true; return; }
    const c = h => [h[0] + h[2] / 2, h[1] + h[3] / 2], [x, y] = c(hot[d.focus]); let best = -1, score = 1e9;
    hot.forEach((h, i) => { const [a, b] = c(h), u = (a - x) * dx + (b - y) * dy, v = Math.abs((a - x) * dy) + Math.abs((b - y) * dx); if (i !== d.focus && u > 4 && u + v * 2 < score) { score = u + v * 2; best = i; } });
    if (best >= 0) { d.focus = best; d.dirty = true; }
  };
  d.box = () => hot[d.focus] && hot[d.focus].slice(0, 4); // 고른 단추의 자리(시험용)
  d.press = () => { d.draw(); const h = hot[d.focus]; if (h) { h[4](); return true; } return false; };
  d.back = () => { if (d.mode === 'week' || d.mode === 'guests') { open('note')(); return true; } if (['daily', 'dayend', 'note', 'crew', 'shop', 'bikes', 'garage', 'dream', 'board', 'ending'].includes(d.mode)) { back(); return true; } return false; };
  const MOVES = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
  d.key = code => {
    if (MOVES[code]) return d.move(...MOVES[code]);
    const n = /^(Digit|Numpad)[1-4]$/.test(code) ? +code.slice(-1) - 1 : -1;
    const enter = code === 'Enter' || code === 'NumpadEnter' || code === 'Space';
    if (enter && d.press()) return;
    if (d.mode === 'title' && enter) start();
    else if (d.mode === 'calls' && n >= 0) accept(n);
    else if (d.mode === 'pickup' && n >= 0) bag(n);
    else if (d.mode === 'order' && (n === 0 || n === 1)) order(n);
    else if (d.mode === 'door' && n >= 0) ring(n);
    else if (d.mode === 'talk' && enter) next();
    else if (d.mode === 'result' && enter) newCalls();
  };
  d.arrive = arrive; d.startDay = startDay;
  d.home = () => { if (d.mode !== 'title') home(); };
  return d;
}

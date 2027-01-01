import { GUESTS } from './guests.js';
// 저장되는 성장 기록: 지갑, 바이크 업그레이드, 단골, 근무 기록. 화면과 분리된 순수 계산.
export const PRICES = [8000, 18000, 32000];
export const UPGRADES = [
  { key: 'engine', name: '엔진', note: '가속 +12%' },
  { key: 'brake', name: '브레이크', note: '제동 +15%' },
  { key: 'tire', name: '타이어', note: '눈비에 강함' },
  { key: 'box', name: '배달통', note: '음식 보호' },
];
export const PAINTS = [
  { name: '빨강', color: [196, 46, 50], price: 0 },
  { name: '파랑', color: [44, 92, 190], price: 6000 },
  { name: '민트', color: [34, 160, 140], price: 6000 },
  { name: '노랑', color: [224, 164, 36], price: 12000 },
];
// 오토바이: accel 가속, brake 제동, top 최고속, turn 조향, grip 눈비, guard 음식 흔들림(작을수록 안전), pay 배달료
export const BIKES = [
  { name: '낡은 스쿠터', note: '정든 첫 바이크', price: 0, style: 'basic', stripe: [240, 238, 230] },
  { name: '시티 110', note: '가속·조향이 고름', price: 40000, accel: 1.1, turn: 1.06, top: 1.03, style: 'basic', stripe: [120, 200, 255] },
  { name: '번개 전기', note: '출발이 가장 빠름', price: 90000, accel: 1.34, brake: 1.08, top: 0.96, style: 'electric', stripe: [80, 255, 220] },
  { name: '든든 삼륜', note: '눈길·음식에 강함', price: 150000, turn: 0.9, grip: 0.6, guard: 0.55, accel: 1.05, pay: 1.04, style: 'trike', stripe: [255, 210, 80] },
  { name: '바람 300', note: '빠르고 잘 서요', price: 220000, accel: 1.24, brake: 1.2, top: 1.14, turn: 1.1, guard: 1.1, style: 'sport', stripe: [255, 255, 255] },
  { name: '대장 500', note: '배달료 +8%', price: 380000, accel: 1.18, brake: 1.15, top: 1.08, grip: 0.4, guard: 0.7, pay: 1.08, style: 'tour', stripe: [214, 190, 140] },
  { name: '막콜 스페셜', note: '배달료 +12%', price: 700000, accel: 1.34, brake: 1.28, top: 1.18, turn: 1.12, grip: 0.6, guard: 0.6, pay: 1.12, style: 'sport', stripe: [255, 206, 70] },
];
// 내 자리: 차례로 하나씩 마련한다. 끝까지 가면 내 가게를 연다
export const HOMES = [
  { name: '고시원 방', note: '여기서 시작했다', price: 0 },
  { name: '볕 드는 옥탑방', note: '제한 시간 +4초', price: 60000 },
  { name: '작은 차고', note: '정비·도색 20% 할인', price: 150000 },
  { name: '배달 사무소', note: '배달료 +5%', price: 350000 },
  { name: '내 가게 막콜상회', note: '배달료 +10%, 꿈을 이뤘다', price: 900000 },
];
// 라이더 등급: 지금까지 번 배달 수입으로 오른다
export const RANKS = [
  { name: '새내기', need: 0, reward: 0 }, { name: '동네 라이더', need: 40000, reward: 5000 }, { name: '숙련 라이더', need: 150000, reward: 12000 },
  { name: '베테랑', need: 400000, reward: 30000 }, { name: '에이스', need: 1000000, reward: 60000 }, { name: '막콜 전설', need: 2500000, reward: 150000 },
];
// 배달 사무소를 마련하면 후배를 들일 수 있다. 내가 배달 1건을 마칠 때마다 수입을 보탠다
export const CREW = [
  { name: '막내 지호', line: '아직 길을 자주 헤매요', price: 80000, base: 700 },
  { name: '골목대장 수아', line: '지름길을 다 알아요', price: 180000, base: 1200 },
  { name: '베테랑 만석', line: '비가 와도 늦지 않아요', price: 360000, base: 2000 },
];
export const CREW_MAX = 5;
export const crewPay = (i, lv) => (lv ? Math.round(CREW[i].base * (1 + 0.35 * (lv - 1)) / 10) * 10 : 0);
export const crewCost = (i, lv) => (lv === 0 ? CREW[i].price : lv < CREW_MAX ? Math.round(CREW[i].price * 0.4 * lv / 1000) * 1000 : null);
// 내 가게 막콜상회: 메뉴를 늘리고 분점을 낸다. 매출은 금고에 쌓이고 직접 꺼낸다
export const MENUS = [
  { name: '꼬마김밥', price: 0, sale: 800 }, { name: '달걀라면', price: 150000, sale: 1000 }, { name: '등심돈가스', price: 300000, sale: 1500 },
  { name: '철판볶음밥', price: 550000, sale: 2200 }, { name: '막콜정식', price: 900000, sale: 3200 },
];
export const BRANCHES = [2000000, 4000000, 8000000]; // 분점 1개마다 매출이 한 배씩 늘어난다
export const TILL = 20; // 금고는 배달 20건어치까지 쌓인다
export const shopSale = p => (p.home >= 4 ? MENUS.slice(0, p.shop.menu).reduce((a, m) => a + m.sale, 0) * (1 + p.shop.branch) : 0);
export function hire(p, i) { const c = CREW[i] && p.home >= 3 ? crewCost(i, p.crew[i]) : null; if (c === null || p.wallet < c || (i > 0 && !p.crew[i - 1])) return false; p.wallet -= c; p.crew[i]++; return true; }
export function growShop(p, what) {
  if (p.home < 4) return false;
  const c = what === 'menu' ? MENUS[p.shop.menu] && MENUS[p.shop.menu].price : BRANCHES[p.shop.branch]; if (!c || p.wallet < c || (what === 'branch' && p.shop.menu < MENUS.length)) return false;
  p.wallet -= c; p.shop[what]++; return true;
}
export function emptyTill(p) { const n = p.shop.till; p.wallet += n; p.shop.till = 0; return n; }
/** 배달 n건을 마쳤을 때 후배와 가게가 버는 돈 */
export function sideIncome(p, n) {
  const crew = CREW.reduce((a, _, i) => a + crewPay(i, p.crew[i]), 0) * n, sale = shopSale(p);
  p.wallet += crew; p.shop.till = Math.min(sale * TILL, p.shop.till + sale * n);
  return { crew, sale: sale * n };
}
export const CHALLENGES = [3, 5, 10]; // 오늘의 도전 시간(분)
export const REP_STEPS = [1, 3, 6]; // 별 4개 이상 배달 횟수 → 단골 1, 2, 3단계
export const KEEP_RECORDS = 10;

// 오늘의 목표: 날짜마다 3개가 정해진다. add는 배달 1건의 결과(ev)에서 더할 값을 돌려준다
export const GOALS = [
  { id: 'count', name: '배달 3건 완료', need: 3, reward: 3000, add: () => 1 },
  { id: 'star', name: '별 5개 2번', need: 2, reward: 3500, add: e => +(e.stars === 5) },
  { id: 'near', name: '차 옆 스치기 15번', need: 15, reward: 3000, add: e => e.near },
  { id: 'safe', name: '무사고 배달 2번', need: 2, reward: 3000, add: e => +(!e.crashes && !e.violations) },
  { id: 'bad', name: '궂은 날 배달 2번', need: 2, reward: 3500, add: e => +(e.weather !== 'clear') },
  { id: 'stop', name: '깔끔한 정차 2번', need: 2, reward: 2500, add: e => +e.clean },
  { id: 'tip', name: '위험수당 6,000원', need: 6000, reward: 4000, add: e => e.tip },
  { id: 'fast', name: '30초 남기고 도착 2번', need: 2, reward: 3000, add: e => +(e.left >= 30) },
];
// 이번 주 목표: 월요일마다 3개가 새로 정해진다
export const WEEKLY = [
  { id: 'count', name: '배달 15건', need: 15, reward: 15000, add: () => 1 },
  { id: 'star', name: '별 5개 8번', need: 8, reward: 18000, add: e => +(e.stars === 5) },
  { id: 'near', name: '스치기 80번', need: 80, reward: 15000, add: e => e.near },
  { id: 'safe', name: '무사고 배달 8번', need: 8, reward: 16000, add: e => +(!e.crashes && !e.violations) },
  { id: 'bad', name: '궂은 날 배달 6번', need: 6, reward: 16000, add: e => +(e.weather !== 'clear') },
  { id: 'short', name: '지름길 5번', need: 5, reward: 14000, add: e => e.short },
  { id: 'stop', name: '깔끔한 정차 8번', need: 8, reward: 14000, add: e => +e.clean },
];
export const STREAK = [1000, 1500, 2000, 2500, 3000, 4000, 8000]; // 연속 출근 보상: 7일마다 처음부터
// 업적: v는 쌓인 기록에서 현재 값을 꺼낸다
export const BADGES = [
  { id: 'first', name: '첫 배달', need: 1, reward: 1000, v: p => p.stats.count },
  { id: 'c30', name: '동네 라이더 30건', need: 30, reward: 10000, v: p => p.stats.count },
  { id: 'c100', name: '배달의 달인 100건', need: 100, reward: 30000, v: p => p.stats.count },
  { id: 's20', name: '별 5개 20번', need: 20, reward: 10000, v: p => p.stats.star5 },
  { id: 'n200', name: '스침 200번', need: 200, reward: 10000, v: p => p.stats.near },
  { id: 'safe20', name: '무사고 20번', need: 20, reward: 10000, v: p => p.stats.safe },
  { id: 'snow5', name: '눈길 배달 5번', need: 5, reward: 8000, v: p => p.stats.snow },
  { id: 'shift5', name: '한 근무 5건', need: 5, reward: 8000, v: p => p.stats.bestShift },
  { id: 'loyal', name: '단골 3단계 3곳', need: 3, reward: 12000, v: p => Object.keys(p.rep).filter(k => repLevel(p, k) >= 3).length },
  { id: 'short10', name: '지름길 10번', need: 10, reward: 6000, v: p => p.stats.short },
  { id: 'bundle5', name: '묶음 배달 5번', need: 5, reward: 8000, v: p => p.stats.bundle },
  { id: 'story', name: '손님 이야기 3명', need: 3, reward: 15000, v: p => Object.values(p.guests).filter(n => n >= 4).length },
  { id: 'sp5', name: '특별 콜 5번 성공', need: 5, reward: 15000, v: p => p.stats.special },
  { id: 'boss', name: '분점 1곳', need: 1, reward: 100000, v: p => p.shop.branch },
  { id: 'bikes', name: '오토바이 4대', need: 4, reward: 20000, v: p => p.bikes.length },
  { id: 'tune', name: '정비 모두 최고', need: 12, reward: 20000, v: p => UPGRADES.reduce((a, u) => a + p.level[u.key], 0) },
];
const STATS = ['special', 'earned', 'short', 'bundle', 'count', 'star5', 'near', 'safe', 'snow', 'bestShift'];
/** 날짜(기기 시간) → '20261231' 같은 열쇠 */
export const dayKey = now => { const t = new Date(now); return t.getFullYear() * 10000 + (t.getMonth() + 1) * 100 + t.getDate(); };
export function goalsOf(day, list = GOALS) {
  const left = list.map((_, i) => i), out = []; let h = day >>> 0;
  while (out.length < 3) { h = (Math.imul(h ^ (h >>> 15), 2246822519) + 3266489917) >>> 0; out.push(list[left.splice(h % left.length, 1)[0]]); }
  return out;
}

/** 그 주 월요일의 날짜 열쇠 */
export const weekKey = now => { const t = new Date(now); return dayKey(new Date(t.getFullYear(), t.getMonth(), t.getDate() - (t.getDay() + 6) % 7, 12).getTime()); };
const int = (v, max = 1e9) => Math.max(0, Math.min(max, Math.floor(Number(v) || 0)));

/** 저장된 값이 없거나 망가져도 안전한 기본값으로 */
export function loadProgress(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const level = {};
  for (const u of UPGRADES) level[u.key] = int(r.level && r.level[u.key], PRICES.length);
  const owned = Array.isArray(r.owned) ? [...new Set([0, ...r.owned.map(n => int(n, PAINTS.length - 1))])] : [0];
  const rep = {};
  if (r.rep && typeof r.rep === 'object') for (const [k, v] of Object.entries(r.rep).slice(0, 40)) if (/^[가-힣]{2,8}$/.test(k)) rep[k] = int(v, 999);
  const records = (Array.isArray(r.records) ? r.records : [])
    .filter(x => x && Number.isFinite(x.score)).map(x => ({ score: int(x.score), count: int(x.count, 999), at: int(x.at, 4e12) }))
    .sort((a, b) => b.score - a.score).slice(0, KEEP_RECORDS);
  const stats = {}; for (const k of STATS) stats[k] = int(r.stats && r.stats[k]);
  const g = r.goals && typeof r.goals === 'object' ? r.goals : {}, ids = GOALS.map(x => x.id);
  const goals = { day: int(g.day), got: Object.fromEntries(ids.map(id => [id, int(g.got && g.got[id])])), done: (Array.isArray(g.done) ? g.done : []).filter(id => ids.includes(id)) };
  const badges = (Array.isArray(r.badges) ? r.badges : []).filter((id, i, a) => BADGES.some(b => b.id === id) && a.indexOf(id) === i);
  const shift = { count: int(r.shift && r.shift.count, 999), total: int(r.shift && r.shift.total) };
  const bikes = [...new Set([0, ...(Array.isArray(r.bikes) ? r.bikes : []).map(n => int(n)).filter(n => n < BIKES.length)])];
  const guests = {}; for (const g of GUESTS) guests[g.id] = int(r.guests && r.guests[g.id], g.talk.length);
  const wk = r.week && typeof r.week === 'object' ? r.week : {}, wids = WEEKLY.map(x => x.id);
  const week = { key: int(wk.key), got: Object.fromEntries(wids.map(id => [id, int(wk.got && wk.got[id])])), done: wids.filter(id => Array.isArray(wk.done) && wk.done.includes(id)) };
  const streak = { day: int(r.streak && r.streak.day), count: int(r.streak && r.streak.count, 9999) };
  const best = o => Object.fromEntries(CHALLENGES.map(m => [m, int(o && o[m])])), day = r.daily && typeof r.daily === 'object' ? r.daily : {};
  const daily = { day: int(day.day), today: best(day.today), all: best(day.all), logs: Object.fromEntries(CHALLENGES.map(m => [m, (day.logs && Array.isArray(day.logs[m]) ? day.logs[m] : []).filter(Array.isArray).slice(0, 60).map(x => [int(x[0], 600), int(x[1])])])), tried: (Array.isArray(day.tried) ? day.tried : []).filter((m, i, a) => CHALLENGES.includes(m) && a.indexOf(m) === i) };
  const crew = CREW.map((_, i) => int(Array.isArray(r.crew) ? r.crew[i] : 0, CREW_MAX)), sh = r.shop && typeof r.shop === 'object' ? r.shop : {}, shop = { menu: Math.max(1, int(sh.menu, MENUS.length)), branch: int(sh.branch, BRANCHES.length), till: int(sh.till) };
  return { tutored: r.tutored === true || stats.count > 0, crew, shop, week, streak, bikes, bike: bikes.includes(r.bike) ? r.bike : 0, home: int(r.home, HOMES.length - 1), rank: int(r.rank, RANKS.length - 1), guests, daily, wallet: int(r.wallet), level, owned, paint: owned.includes(r.paint) ? r.paint : 0, rep, records, stats, goals, badges, shift };
}

/** 날이 바뀌면 오늘의 목표를 새로 시작 */
export function rollDay(p, now) {
  const day = dayKey(now);
  if (p.goals.day !== day) p.goals = { day, got: Object.fromEntries(GOALS.map(g => [g.id, 0])), done: [] };
  return goalsOf(day);
}
export function rollWeek(p, now) {
  const key = weekKey(now);
  if (p.week.key !== key) p.week = { key, got: Object.fromEntries(WEEKLY.map(g => [g.id, 0])), done: [] };
  return goalsOf(key, WEEKLY);
}
/** 지금 이어지고 있는 연속 출근 날수(어제나 오늘 배달했을 때만) */
export function streakNow(p, now) {
  const t = new Date(now), y = dayKey(new Date(t.getFullYear(), t.getMonth(), t.getDate() - 1, 12).getTime());
  return p.streak.day === dayKey(now) || p.streak.day === y ? p.streak.count : 0;
}
/** 배달 1건을 목표와 업적에 반영. 새로 이룬 것의 [이름, 상금] 목록을 돌려준다 */
export function track(p, ev, now) {
  const won = [], s = p.stats;
  s.count++; s.star5 += +(ev.stars === 5); s.near += ev.near; s.safe += +(!ev.crashes && !ev.violations); s.snow += +(ev.weather === 'snow'); s.earned += int(ev.sum); s.short += int(ev.short); s.bundle += +ev.bundle; s.special += +!!ev.special; s.bestShift = Math.max(s.bestShift, ev.shiftCount);
  for (const g of rollDay(p, now)) {
    p.goals.got[g.id] = Math.min(g.need, p.goals.got[g.id] + int(g.add(ev)));
    if (p.goals.got[g.id] >= g.need && !p.goals.done.includes(g.id)) { p.goals.done.push(g.id); p.wallet += g.reward; won.push([g.name, g.reward]); }
  }
  for (const g of rollWeek(p, now)) {
    p.week.got[g.id] = Math.min(g.need, p.week.got[g.id] + int(g.add(ev)));
    if (p.week.got[g.id] >= g.need && !p.week.done.includes(g.id)) { p.week.done.push(g.id); p.wallet += g.reward; won.push(['주간 ' + g.name, g.reward]); }
  }
  const today = dayKey(now);
  if (today > p.streak.day) { p.streak = { day: today, count: streakNow(p, now) + 1 }; const gift = STREAK[(p.streak.count - 1) % 7]; p.wallet += gift; won.push([`출근 ${p.streak.count}일째`, gift]); } // 그날 첫 배달을 마쳤을 때
  while (p.rank < RANKS.length - 1 && s.earned >= RANKS[p.rank + 1].need) { const k = RANKS[++p.rank]; p.wallet += k.reward; won.unshift(['등급 ' + k.name, k.reward]); }
  return won.concat(checkBadges(p));
}
export function checkBadges(p) {
  const won = [];
  for (const b of BADGES) if (!p.badges.includes(b.id) && b.v(p) >= b.need) { p.badges.push(b.id); p.wallet += b.reward; won.push([b.name, b.reward]); }
  return won;
}
export const cut = (p, price) => (p.home >= 2 ? Math.round(price * 0.8) : price); // 차고가 있으면 정비가 싸다
export const priceOf = (p, key) => (p.level[key] < PRICES.length ? cut(p, PRICES[p.level[key]]) : null);
/** 오토바이 사기 또는 타기: 'buy' | 'ride' | '' */
export function pickBike(p, i) {
  const b = BIKES[i]; if (!b) return '';
  if (p.bikes.includes(i)) { p.bike = i; return 'ride'; }
  if (p.wallet < b.price) return '';
  p.wallet -= b.price; p.bikes.push(i); p.bike = i; return 'buy';
}
export function buyHome(p) {
  const h = HOMES[p.home + 1]; if (!h || p.wallet < h.price) return false;
  p.wallet -= h.price; p.home++; return true;
}
/** 다음에 살 수 있는 가장 가까운 목표 */
export function nextAim(p) {
  const list = BIKES.filter((b, i) => !p.bikes.includes(i)).map(b => [b.name, b.price]);
  if (HOMES[p.home + 1]) list.push([HOMES[p.home + 1].name, HOMES[p.home + 1].price]);
  if (p.home >= 3) CREW.forEach((c, i) => { if (!p.crew[i] && (!i || p.crew[i - 1])) list.push([c.name + ' 영입', c.price]); });
  if (p.home >= 4) { if (MENUS[p.shop.menu]) list.push([MENUS[p.shop.menu].name, MENUS[p.shop.menu].price]); else if (BRANCHES[p.shop.branch]) list.push([`분점 ${p.shop.branch + 1}호`, BRANCHES[p.shop.branch]]); }
  return list.sort((a, b) => a[1] - b[1])[0] || null;
}
/** 도전 날짜는 누구나 같게 한국 시간으로 정한다 */
export const kstDay = now => { const t = new Date(now + 9 * 3600000); return t.getUTCFullYear() * 10000 + (t.getUTCMonth() + 1) * 100 + t.getUTCDate(); };
export function rollDaily(p, now) { const day = kstDay(now); if (p.daily.day !== day) p.daily = { day, today: Object.fromEntries(CHALLENGES.map(m => [m, 0])), all: p.daily.all, logs: p.daily.logs, tried: [] }; return p.daily; }
export function endDaily(p, day, min, total, log) { // 자정을 넘겨도 시작한 날의 기록으로 남는다
  const d = p.daily, out = { today: d.day === day && total > d.today[min], all: total > d.all[min] };
  if (out.today) d.today[min] = int(total); if (out.all) { d.all[min] = int(total); d.logs[min] = (log || []).slice(0, 60); }
  return out;
}
/** 역대 최고 도전이 같은 시각(초)에 벌어 둔 돈. 남은 기록이 없으면 null */
export function paceAt(p, min, sec) { const l = p.daily.logs[min]; if (!l || !l.length) return null; let v = 0; for (const [t, n] of l) if (t <= sec) v = n; return v; }
export function buyUpgrade(p, key) {
  const price = priceOf(p, key);
  if (price === null || p.wallet < price) return false;
  p.wallet -= price; p.level[key]++; return true;
}
export function pickPaint(p, i) {
  const paint = PAINTS[i]; if (!paint) return false;
  if (!p.owned.includes(i)) { if (p.wallet < cut(p, paint.price)) return false; p.wallet -= cut(p, paint.price); p.owned.push(i); }
  p.paint = i; return true;
}
/** 정비, 오토바이, 내 자리가 주는 효과. p가 null이면 모두 기본값(오늘의 도전) */
export function perks(p, weatherGrip = 1) {
  const l = p ? p.level : { engine: 0, brake: 0, tire: 0, box: 0 }, b = BIKES[p ? p.bike : 0], home = p ? p.home : 0;
  return {
    accel: (1 + 0.12 * l.engine) * (b.accel || 1),
    brake: (1 + 0.15 * l.brake) * (b.brake || 1),
    grip: 1 - (1 - weatherGrip) * (1 - 0.25 * l.tire) * (1 - (b.grip || 0)),
    damage: (1 - 0.18 * l.box) * (b.guard || 1),
    cool: 1 - 0.14 * l.box,
    top: b.top || 1, turn: b.turn || 1,
    pay: (b.pay || 1) * (home >= 4 ? 1.1 : home >= 3 ? 1.05 : 1) * (1 + 0.02 * (p ? p.rank : 0)),
    extra: home >= 1 ? 4 : 0,
  };
}
export const repLevel = (p, store) => REP_STEPS.filter(n => (p.rep[store] || 0) >= n).length;
export const repBonus = (p, store, fee) => Math.round(fee * 0.05 * repLevel(p, store) / 100) * 100;
/** 배달 1건 결과 반영. 단골 단계가 올랐으면 true */
export function addDelivery(p, store, stars, sum) {
  p.wallet += int(sum);
  if (stars < 4) return false;
  const before = repLevel(p, store);
  p.rep[store] = (p.rep[store] || 0) + 1;
  return repLevel(p, store) > before;
}
/** 근무(출근~퇴근) 기록. 순위(1부터) 또는 0 */
export function endShift(p, total, count, now) {
  if (!count) return 0;
  const rec = { score: int(total), count: int(count, 999), at: int(now, 4e12) };
  p.records.push(rec);
  p.records.sort((a, b) => b.score - a.score);
  p.records.length = Math.min(p.records.length, KEEP_RECORDS);
  return p.records.indexOf(rec) + 1;
}

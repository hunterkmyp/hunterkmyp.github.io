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
export const REP_STEPS = [1, 3, 6]; // 별 4개 이상 배달 횟수 → 단골 1, 2, 3단계
export const KEEP_RECORDS = 10;

const int = (v, max = 1e9) => Math.max(0, Math.min(max, Math.floor(Number(v) || 0)));

/** 저장된 값이 없거나 망가져도 안전한 기본값으로 */
export function loadProgress(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const level = {};
  for (const u of UPGRADES) level[u.key] = int(r.level && r.level[u.key], PRICES.length);
  const owned = Array.isArray(r.owned) ? [...new Set([0, ...r.owned.map(n => int(n, PAINTS.length - 1))])] : [0];
  const rep = {};
  if (r.rep && typeof r.rep === 'object') for (const [k, v] of Object.entries(r.rep)) rep[k] = int(v, 999);
  const records = (Array.isArray(r.records) ? r.records : [])
    .filter(x => x && Number.isFinite(x.score)).map(x => ({ score: int(x.score), count: int(x.count, 999), at: int(x.at, 4e12) }))
    .sort((a, b) => b.score - a.score).slice(0, KEEP_RECORDS);
  return { wallet: int(r.wallet), level, owned, paint: owned.includes(r.paint) ? r.paint : 0, rep, records };
}

export const priceOf = (p, key) => (p.level[key] < PRICES.length ? PRICES[p.level[key]] : null);
export function buyUpgrade(p, key) {
  const price = priceOf(p, key);
  if (price === null || p.wallet < price) return false;
  p.wallet -= price; p.level[key]++; return true;
}
export function pickPaint(p, i) {
  const paint = PAINTS[i]; if (!paint) return false;
  if (!p.owned.includes(i)) { if (p.wallet < paint.price) return false; p.wallet -= paint.price; p.owned.push(i); }
  p.paint = i; return true;
}
/** 업그레이드가 주행과 음식에 주는 효과 */
export function perks(p, weatherGrip = 1) {
  const l = p.level;
  return {
    accel: 1 + 0.12 * l.engine,
    brake: 1 + 0.15 * l.brake,
    grip: 1 - (1 - weatherGrip) * (1 - 0.25 * l.tire),
    damage: 1 - 0.18 * l.box,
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

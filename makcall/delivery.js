// 배달 한 바퀴: 콜 → 픽업 → 주행 → 전달 → 정산. 규칙과 메뉴 화면을 맡는다.
import { Panel } from './panel.js';
import { UPGRADES, PAINTS, PRICES, loadProgress, priceOf, buyUpgrade, pickPaint, repLevel, repBonus, addDelivery, endShift } from './progress.js';

export const MENU_W = 222, MENU_H = 480;
export const CRUISE_KMH = 90; // 배달 중 자동 가속 속도: 단속 제한보다 느려서 가속을 누를 때만 위험하다

const STORES = [
  { store: '든든국밥', food: '국밥 2', base: 3200, fragile: 1.4 },
  { store: '달빛치킨', food: '치킨 1', base: 2900, fragile: 0.7 },
  { store: '불꽃마라', food: '마라탕', base: 3600, fragile: 1.6 },
  { store: '동네분식', food: '떡볶이', base: 2700, fragile: 1.0 },
  { store: '새벽죽집', food: '전복죽', base: 3400, fragile: 1.2 },
];
// start는 game.js의 구역 순서(대로 0~1100, 터널 ~2000, 강변길 ~3200, 솔마루 ~4400)에 맞춘 값
export const ROUTES = [
  { name: '새빛대로', start: 420, dist: 650, sec: 84, limit: 90 },
  { name: '터널 지나 강변', start: 1650, dist: 1100, sec: 92, limit: 100 },
  { name: '솔마루길', start: 3250, dist: 900, sec: 86, limit: 100 },
  { name: '대로에서 터널', start: 650, dist: 900, sec: 90, limit: 90 },
];
export const WEATHER = {
  clear: { label: '맑음', bonus: 0, grip: 1 },
  rain: { label: '비', bonus: 800, grip: 0.8 },
  fog: { label: '안개', bonus: 500, grip: 1 },
  snow: { label: '눈', bonus: 1500, grip: 0.65 },
};
export const BUILDINGS = 5; // 아파트 단지의 동 수

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const won = n => Math.round(n).toLocaleString('en-US') + '원';

/** world: { begin(job), idle(), practice() } — 3D 세계를 바꾸는 함수들 */
export function createDelivery(THREE, font, rand, emit, world) {
  const menu = new Panel(THREE, font, MENU_W, MENU_H);
  let hot = [];
  const d = {
    mode: 'title', menu, dirty: true,
    job: null, calls: [], made: 0, shift: { count: 0, total: 0 }, best: 0,
    food: 100, time: 0, fine: 0, crashes: 0, countdown: 0, stopped: false,
    pickup: null, door: null, result: null, cams: [],
    progress: loadProgress(null), name: '라이더', ranking: null, board: { tab: 'mine', rows: null, state: '', rank: 0 }, note: '',
  };
  const P = () => d.progress;
  d.setProgress = raw => { d.progress = loadProgress(raw); d.best = d.progress.records[0]?.score || 0; d.dirty = true; world.paint(d.progress.paint); };
  const go = mode => { d.mode = mode; d.note = ''; d.dirty = true; };

  function newCalls() {
    const picks = [0, 1, 2, 3, 4].map(i => [rand(), i]).sort((a, b) => a[0] - b[0]).slice(0, 3).map(a => a[1]);
    d.calls = picks.map((i, n) => {
      const s = STORES[i], r = ROUTES[(d.made + n) % ROUTES.length];
      const p = rand(), weather = p < 0.45 ? 'clear' : p < 0.67 ? 'rain' : p < 0.83 ? 'fog' : 'snow';
      const fee = s.base + Math.round(r.dist / 100) * 300;
      return Object.assign({}, s, r, { weather, fee: fee + repBonus(P(), s.store, fee), rep: repLevel(P(), s.store) });
    });
    emit('call'); go('calls');
  }
  function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = (rand() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; }
  const digits = () => String(1000 + ((rand() * 9000) | 0));
  function accept(i) {
    const c = d.calls[i]; if (!c) return;
    d.job = Object.assign({}, c);
    d.made++;
    const mine = digits();
    let twin = mine[0] + mine[2] + mine[1] + mine[3]; // 헷갈리는 번호
    if (twin === mine) twin = mine.slice(0, 3) + ((+mine[3] + 1) % 10);
    let other = digits(); while (other === mine || other === twin) other = digits();
    d.pickup = { mine, list: shuffle([mine, twin, other]), wrong: -1 };
    d.job.building = 101 + 1 + ((rand() * (BUILDINGS - 1)) | 0); // 102~105동
    d.time = c.sec; d.food = 100; d.fine = 0; d.crashes = 0; d.violations = 0; d.stopped = false;
    emit('accept'); go('pickup');
  }
  function bag(i) {
    const p = d.pickup; if (!p || p.list[i] === undefined) return;
    if (p.list[i] !== p.mine) { p.wrong = i; d.time -= 5; d.dirty = true; emit('siren'); return; }
    emit('pickup'); begin();
  }
  function begin() {
    d.cams = d.job.dist > 1000 ? [d.job.dist * 0.35, d.job.dist * 0.72] : [d.job.dist * 0.55];
    d.countdown = 3; world.begin(d.job, d.cams); go('drive'); emit('countdown');
  }
  function arrive(info) { // 동 앞에 멈춤: 입구 가까이 서면 '깔끔한 정차'
    d.stopped = info.off < 2.5;
    const floor = 2 + ((rand() * 18) | 0), unit = 1 + ((rand() * 6) | 0);
    const mine = `${floor}0${unit}`;
    const near = [`${floor}0${(unit % 6) + 1}`, `${floor + 1}0${unit}`, `${floor}${unit}0`];
    d.door = { mine, list: shuffle([mine, ...near]), wrong: [] };
    emit('arrive'); go('door');
  }
  function ring(i) {
    const p = d.door; if (!p || p.list[i] === undefined) return;
    if (p.list[i] !== p.mine) { if (!p.wrong.includes(i)) p.wrong.push(i); d.dirty = true; emit('siren'); return; }
    settle();
  }
  function settle() {
    const j = d.job, late = d.time < 0;
    const rows = [];
    const fee = late ? Math.round(j.fee * 0.6) : j.fee;
    rows.push([late ? '배달료(지각)' : '배달료', fee]);
    if (j.tip > 0) rows.push(['위험수당', j.tip]);
    if (!late && d.time >= 1) rows.push(['시간 보너스', Math.round(d.time) * 50]);
    if (d.stopped) rows.push(['깔끔한 정차', 500]);
    if (d.crashes === 0 && d.violations === 0) rows.push(['무사고 보너스', 700]);
    const w = WEATHER[j.weather];
    if (w.bonus) rows.push([w.label + ' 수당', w.bonus]);
    if (d.door.wrong.length) rows.push(['호수 착각', -500 * d.door.wrong.length]);
    if (d.fine) rows.push(['과태료', -d.fine]);
    const sum = Math.max(0, rows.reduce((a, r) => a + r[1], 0));
    const stars = clamp(5 - (d.food < 90) - (d.food < 60) - (d.food < 30) - late - (d.door.wrong.length > 0), 1, 5);
    d.shift.count++; d.shift.total += sum;
    const record = d.shift.total > d.best; if (record) d.best = d.shift.total;
    const loyal = addDelivery(P(), j.store, stars, sum) ? repLevel(P(), j.store) : 0;
    d.result = { rows, sum, stars, late, food: Math.round(d.food), record, loyal, store: j.store };
    emit('deliver'); emit('result'); world.idle(); go('result');
  }
  function endOfShift() { // 근무 기록을 남기고, 온라인 순위가 켜져 있으면 한 번만 보낸다
    const { total, count } = d.shift;
    d.shift = { count: 0, total: 0 }; d.job = null;
    if (!count) return 0;
    const rank = endShift(P(), total, count, Date.now());
    d.best = P().records[0]?.score || 0;
    emit('result');
    if (d.ranking && total > 0) d.ranking.submit(d.name, total, count).then(() => { if (d.mode === 'board' && d.board.tab === 'online') loadOnline(); }, () => { d.note = '순위 전송 실패'; d.dirty = true; });
    return rank;
  }
  function quit() { // 퇴근: 근무한 게 있으면 기록 화면으로
    emit('click'); world.idle();
    const rank = endOfShift();
    if (rank) { d.board = { tab: 'mine', rows: null, state: '', rank }; go('board'); } else go('title');
  }
  function home() { emit('click'); endOfShift(); world.idle(); go('title'); }
  function openBoard() { d.board = { tab: 'mine', rows: null, state: '', rank: 0 }; emit('click'); go('board'); }
  function loadOnline() {
    d.board.tab = 'online'; d.dirty = true;
    if (!d.ranking) { d.board.state = 'off'; return; }
    d.board.state = 'loading';
    d.ranking.top(10).then(rows => { d.board.rows = rows; d.board.state = 'ok'; d.dirty = true; }, () => { d.board.state = 'fail'; d.dirty = true; });
  }
  function openGarage() { d.note = ''; emit('click'); go('garage'); }
  function upgrade(key) {
    if (buyUpgrade(P(), key)) { d.note = '장착 완료!'; emit('bank'); emit('result'); }
    else d.note = priceOf(P(), key) === null ? '이미 최고 단계' : '돈이 모자라요';
    d.dirty = true;
  }
  function paint(i) {
    if (pickPaint(P(), i)) { d.note = PAINTS[i].name + ' 도색!'; world.paint(i); emit('click'); emit('result'); }
    else d.note = '돈이 모자라요';
    d.dirty = true;
  }
  function practice() { d.job = null; emit('click'); world.practice(); go('free'); }
  function start() { emit('click'); newCalls(); }

  // ---------- 화면 ----------
  function button(x, y, w, h, label, col, fn) {
    menu.rect(x, y + 3, w, h, [0, 0, 0], 120); menu.rect(x, y, w, h, col); menu.rect(x, y, w, 2, [255, 255, 255], 70);
    menu.text(label, x + w / 2, y + h / 2 - 8, [255, 255, 255], 1, 1);
    hot.push([x, y, w, h, fn]);
  }
  const T = (s, x, y, c, k, al, sh) => menu.text(s, x, y, c, k || 1, al || 0, sh);
  const screens = {
    title() {
      menu.rect(0, 0, MENU_W, MENU_H, [8, 8, 20], 120);
      T('막콜', 111, 70, [255, 232, 90], 5, 1);
      T('LAST CALL', 111, 162, [255, 124, 192], 1, 1);
      T('새벽 배달 라이더', 111, 186, [222, 232, 255], 1, 1);
      button(31, 232, 160, 44, '출근하기', [236, 112, 44], start);
      button(31, 286, 160, 34, '정비소', [34, 120, 150], openGarage);
      button(31, 330, 160, 34, '기록과 순위', [110, 70, 150], openBoard);
      button(31, 374, 160, 34, '연습 주행', [56, 62, 100], practice);
      T('지갑 ' + won(P().wallet), 111, 424, [255, 228, 84], 1, 1);
      if (d.best) T('최고 근무 ' + won(d.best), 111, 444, [160, 232, 190], 1, 1);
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
        T(own ? c.name : (c.price / 1000) + '천', x + 23, 394, own ? [220, 224, 240] : [255, 228, 84], 1, 1);
        hot.push([x - 2, 356, 50, 56, () => paint(i)]);
      });
      if (d.note) T(d.note, 111, 420, [130, 240, 170], 1, 1);
      button(56, 446, 110, 26, '돌아가기', [56, 62, 100], () => { emit('click'); go('title'); });
    },
    board() {
      const b = d.board;
      menu.rect(0, 0, MENU_W, MENU_H, [18, 20, 34], 244);
      T('기록과 순위', 111, 10, [255, 232, 90], 2, 1);
      button(12, 52, 96, 28, '내 기록', b.tab === 'mine' ? [236, 112, 44] : [56, 62, 100], () => { b.tab = 'mine'; d.dirty = true; });
      button(114, 52, 96, 28, '온라인', b.tab === 'online' ? [236, 112, 44] : [56, 62, 100], loadOnline);
      const row = (i, left, right, hi) => {
        const y = 94 + i * 30;
        menu.rect(10, y, 202, 26, hi ? [110, 80, 30] : [32, 36, 58]);
        T(left, 16, y + 5, hi ? [255, 232, 90] : [206, 212, 236]); T(right, 206, y + 5, [255, 255, 255], 1, 2);
      };
      if (b.tab === 'mine') {
        const list = P().records;
        if (!list.length) T('아직 근무 기록이 없어요', 111, 200, [176, 184, 220], 1, 1);
        list.forEach((r, i) => { const t = new Date(r.at); row(i, `${i + 1}. ${t.getMonth() + 1}/${t.getDate()} ${r.count}건`, won(r.score), i + 1 === b.rank); });
        if (b.rank) T(`이번 근무 ${b.rank}위!`, 111, 404, [255, 124, 192], 1, 1);
      } else if (b.state === 'off') {
        T('온라인 순위가 꺼져 있어요', 111, 180, [206, 212, 236], 1, 1);
        T('README의 설정을 하면', 111, 204, [150, 156, 190], 1, 1);
        T('켤 수 있어요', 111, 222, [150, 156, 190], 1, 1);
      } else if (b.state !== 'ok') {
        T(b.state === 'loading' ? '불러오는 중' : '불러오지 못했어요', 111, 200, [206, 212, 236], 1, 1);
      } else {
        if (!b.rows.length) T('아직 순위가 없어요', 111, 200, [176, 184, 220], 1, 1);
        b.rows.slice(0, 10).forEach((r, i) => row(i, `${i + 1}. ${r.name}`, won(r.score), false));
      }
      if (d.note) T(d.note, 111, 424, [255, 130, 120], 1, 1);
      button(56, 446, 110, 26, '돌아가기', [56, 62, 100], () => { d.note = ''; emit('click'); go('title'); });
    },
    calls() {
      menu.rect(0, 0, MENU_W, MENU_H, [18, 20, 34], 240);
      T('새 콜 3건', 111, 12, [255, 255, 255], 2, 1);
      T(`오늘 ${d.shift.count}건 ${won(d.shift.total)}`, 111, 48, [160, 232, 190], 1, 1);
      d.calls.forEach((c, i) => {
        const y = 70 + i * 124;
        menu.rect(8, y, 206, 115, [240, 238, 232]); menu.rect(8, y, 5, 115, [236, 112, 44]);
        T(c.store, 20, y + 6, [20, 20, 26], 1, 0, false);
        if (c.rep) T('★'.repeat(c.rep), 90, y + 6, [220, 140, 0], 1, 0, false);
        T(won(c.fee), 206, y + 6, [210, 86, 20], 1, 2, false);
        T(`${c.food} · ${(c.dist / 1000).toFixed(1)}km · ${c.sec}초`, 20, y + 26, [76, 76, 88], 1, 0, false);
        T(c.name, 20, y + 45, [76, 76, 88], 1, 0, false);
        const w = WEATHER[c.weather];
        T(w.label + (w.bonus ? ' +' + w.bonus : ''), 206, y + 45, w.bonus ? [34, 90, 190] : [120, 120, 130], 1, 2, false);
        T(c.fragile > 1.3 ? '흔들림 주의' : c.fragile > 0.9 ? '보통' : '튼튼함', 20, y + 64, c.fragile > 1.3 ? [196, 40, 40] : [34, 128, 88], 1, 0, false);
        button(20, y + 83, 182, 26, `콜 수락 (${i + 1})`, [34, 150, 110], () => accept(i));
      });
      button(56, 446, 110, 24, '퇴근하기', [56, 62, 100], quit);
    },
    pickup() {
      const p = d.pickup, j = d.job;
      menu.rect(0, 0, MENU_W, MENU_H, [196, 180, 160]);
      for (let x = 0; x < MENU_W; x += 28) menu.rect(x, 0, 1, 196, [164, 148, 132]);
      for (let y = 0; y < 196; y += 28) menu.rect(0, y, MENU_W, 1, [164, 148, 132]);
      menu.rect(12, 18, 198, 54, [122, 52, 40]); T(j.store, 111, 29, [255, 236, 200], 2, 1);
      T(j.food, 111, 88, [70, 44, 32], 1, 1, false);
      menu.rect(0, 284, MENU_W, 24, [214, 168, 112]); menu.rect(0, 308, MENU_W, 172, [118, 80, 56]);
      p.list.forEach((n, i) => {
        const x = 8 + i * 71, bad = p.wrong === i;
        const body = bad ? [226, 140, 130] : [236, 236, 232];
        menu.rect(x + 8, 198, 48, 8, body); menu.rect(x + 3, 206, 58, 14, body); menu.rect(x, 220, 64, 64, body);
        for (let k = 0; k < 14; k++) { menu.rect(x + 16 - k, 160 + k * 3, 10, 3, [214, 214, 210]); menu.rect(x + 38 + k, 160 + k * 3, 10, 3, [214, 214, 210]); }
        menu.rect(x + 10, 224, 44, 50, [255, 255, 255]);
        T(n, x + 32, 230, [16, 16, 20], 1, 1, false);
        for (let k = 0; k < 14; k++) menu.rect(x + 15 + k * 2.5, 250, (k * 7 + i * 3) % 3 ? 1 : 2, 16, [30, 30, 30]);
        hot.push([x, 156, 68, 130, () => bag(i)]);
      });
      menu.rect(38, 320, 146, 150, [14, 14, 18]); menu.rect(42, 324, 138, 142, [236, 238, 232]);
      menu.rect(42, 324, 138, 20, [34, 140, 100]); T('매장 픽업', 111, 326, [255, 255, 255], 1, 1, false);
      T('내 픽업 번호', 111, 350, [70, 70, 76], 1, 1, false);
      menu.rect(54, 370, 114, 44, [250, 204, 40]); T(p.mine, 111, 376, [16, 16, 20], 2, 1, false);
      T(p.wrong >= 0 ? '번호 다름! -5초' : '같은 봉투를 터치', 111, 422, p.wrong >= 0 ? [200, 30, 30] : [60, 60, 66], 1, 1, false);
      T('(키보드 1 2 3)', 111, 442, [120, 120, 126], 1, 1, false);
    },
    door() {
      const p = d.door, building = d.job.building;
      menu.rect(0, 0, MENU_W, MENU_H, [52, 56, 72]);
      menu.rect(0, 392, MENU_W, 88, [92, 86, 84]);
      T(building + '동 도착! 호수는?', 111, 14, [255, 255, 255], 1, 1);
      if (d.stopped) T('깔끔한 정차 +500', 111, 34, [130, 240, 170], 1, 1);
      menu.rect(40, 58, 142, 72, [14, 14, 18]); menu.rect(44, 62, 134, 64, [236, 238, 232]);
      T(building + '동', 111, 68, [70, 70, 76], 1, 1, false); T(p.mine + '호', 111, 90, [16, 16, 20], 2, 1, false);
      p.list.forEach((n, i) => {
        const x = 16 + (i % 2) * 102, y = 146 + (i >> 1) * 124, bad = p.wrong.includes(i);
        menu.rect(x - 3, y - 3, 94, 120, [34, 34, 46]);
        menu.rect(x, y, 88, 117, bad ? [148, 70, 70] : [146, 112, 86]);
        menu.rect(x + 8, y + 40, 72, 3, [110, 82, 62]); menu.rect(x + 8, y + 78, 72, 3, [110, 82, 62]);
        menu.rect(x + 20, y + 10, 48, 22, [236, 230, 214]); T(n, x + 44, y + 13, [24, 20, 20], 1, 1, false);
        menu.rect(x + 70, y + 58, 8, 8, [236, 200, 90]);
        hot.push([x, y, 88, 117, () => ring(i)]);
      });
      T(p.wrong.length ? '다른 집이에요! -500' : '맞는 문을 터치', 111, 410, p.wrong.length ? [255, 130, 120] : [255, 255, 255], 1, 1);
      T('(키보드 1 2 3 4)', 111, 432, [190, 190, 204], 1, 1);
    },
    result() {
      const r = d.result;
      menu.rect(0, 0, MENU_W, MENU_H, [18, 20, 34], 240);
      T('배달 완료', 111, 18, [255, 232, 90], 2, 1);
      T('★'.repeat(r.stars) + '☆'.repeat(5 - r.stars), 111, 56, [255, 196, 50], 2, 1);
      const step = r.rows.length > 7 ? 19 : 22;
      r.rows.forEach((w, i) => {
        T(w[0], 16, 92 + i * step, [190, 196, 224]);
        T((w[1] < 0 ? '-' : i ? '+' : '') + won(Math.abs(w[1])), 206, 92 + i * step, w[1] < 0 ? [255, 130, 120] : [255, 255, 255], 1, 2);
      });
      const y = 100 + r.rows.length * step;
      menu.rect(16, y - 4, 190, 2, [90, 96, 130]);
      T('수입', 16, y + 8, [255, 255, 255]); T(won(r.sum), 206, y + 4, [255, 228, 84], 2, 2);
      T(`음식 상태 ${r.food}%`, 16, y + 40, [190, 196, 224]);
      T(`오늘 ${d.shift.count}건 ${won(d.shift.total)}`, 111, y + 66, [160, 232, 190], 1, 1);
      if (r.loyal) T(`${r.store} 단골 ${r.loyal}단계!`, 111, y + 86, [255, 196, 50], 1, 1);
      else if (r.record && d.shift.count > 1) T('최고 수입 갱신!', 111, y + 86, [255, 124, 192], 1, 1);
      button(31, 392, 160, 40, '다음 콜 받기', [236, 112, 44], newCalls);
      button(31, 442, 160, 28, '퇴근하기', [56, 62, 100], quit);
    },
  };

  d.inMenu = () => d.mode !== 'drive' && d.mode !== 'free';
  d.draw = () => {
    if (!d.dirty) return;
    d.dirty = false; hot = []; menu.clear();
    if (screens[d.mode]) screens[d.mode]();
    menu.flush();
  };
  d.tap = (x, y) => {
    d.draw();
    for (let i = hot.length - 1; i >= 0; i--) { const [hx, hy, w, h, fn] = hot[i]; if (x >= hx && x < hx + w && y >= hy && y < hy + h) { fn(); return true; } }
    return false;
  };
  d.key = code => {
    const n = /^(Digit|Numpad)[1-4]$/.test(code) ? +code.slice(-1) - 1 : -1;
    const enter = code === 'Enter' || code === 'NumpadEnter';
    if (d.mode === 'title' && enter) start();
    else if (d.mode === 'calls' && n >= 0) accept(n);
    else if (d.mode === 'pickup' && n >= 0) bag(n);
    else if (d.mode === 'door' && n >= 0) ring(n);
    else if (d.mode === 'result' && enter) newCalls();
  };
  d.arrive = arrive;
  d.home = () => { if (d.mode !== 'title') home(); };
  return d;
}

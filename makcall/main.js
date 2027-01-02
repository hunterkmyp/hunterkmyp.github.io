// 브라우저 진입점: 렌더러(renderer), 조작, 설정, 소리 연결
import * as THREE from './lib/three.module.min.js';
import { createGame } from './game.js';
import { createAudio } from './audio.js';
import { HANDLING } from './ride.js';
import { createRanking, cleanName, rude } from './ranking.js';
import { shareDay } from './share.js';
import { loadProgress } from './progress.js';
import { QUALITY, QUALITY_ORDER } from './gfx.js';

const $ = id => document.getElementById(id);
const KEY = 'makcall.drive.v1';
let saved = {};
try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { /* 저장소가 없어도 동작 */ }

// 저장값은 아는 항목만, 아는 값일 때만 받아들인다
const CHOICES = { handling: Object.keys(HANDLING), auto: [true, false], shake: [true, false], calm: ['auto', true, false], traffic: [0, 1, 2], quality: QUALITY_ORDER, autoQ: [true, false], blur: [true, false], chunky: [true, false], music: [true, false], sfx: [true, false], fps: [true, false] };
const touch = matchMedia('(pointer: coarse)').matches;
const less = matchMedia('(prefers-reduced-motion: reduce)'); // 기기의 '움직임 줄이기' 설정
let box = null; try { box = window.localStorage; } catch (e) { /* 저장소를 막은 브라우저 */ }
function clean(raw) {
  const r = raw && typeof raw === 'object' ? raw : {}, out = { handling: 'normal', auto: true, shake: true, calm: 'auto', traffic: 1, quality: touch ? 'low' : 'high', autoQ: true, blur: true, chunky: false, music: true, sfx: true, fps: false };
  for (const k in CHOICES) if (CHOICES[k].includes(r[k])) out[k] = r[k];
  out.name = cleanName(r.name); out.progress = loadProgress(r.progress);
  return out;
}

function fail(msg) { $('error').textContent = msg; $('error').hidden = false; $('start').disabled = true; }

async function boot() {
  let font;
  try { font = await (await fetch('font.json')).json(); } catch (e) { return fail('글꼴 파일을 읽지 못했어요. 실행.bat으로 열어 주세요.'); }
  const canvas = $('screen');
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); }
  catch (e) { return fail('이 브라우저에서 3D 그래픽(WebGL)을 켤 수 없어요.'); }
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.autoClear = false;

  const game = createGame(THREE, font, clean(saved), renderer);
  const S = game.settings; Object.defineProperty(S, 'touch', { value: touch }); game.delivery.touch = touch; Object.defineProperty(S, 'still', { get: () => (S.calm === 'auto' ? less.matches : S.calm) }); // 안내 글을 조작 방식에 맞춘다(저장하지 않음)
  const D = game.delivery;
  D.setProgress(S.progress);
  D.name = S.name;
  D.ranking = createRanking(window.MAKCALL_FIREBASE, (url, opt) => fetch(url, opt), box);
  // 못 보낸 도전 기록은 게임을 닫아도 남겨 두었다가 다음에 열 때 보낸다
  const LATER = 'makcall.unsent.v1';
  try { const a = JSON.parse(localStorage.getItem(LATER) || '[]'); if (Array.isArray(a)) D.unsent = a.filter(u => Array.isArray(u) && u.length === 4 && u.every(Number.isSafeInteger)).slice(-6); } catch (e) { /* 무시 */ }
  D.keep = list => { try { if (list.length) localStorage.setItem(LATER, JSON.stringify(list.slice(-6))); else localStorage.removeItem(LATER); } catch (e) { /* 저장이 막히면 이번에만 */ } };
  if (D.unsent.length) D.send();
  addEventListener('online', () => { if (D.unsent.length) D.send(); });
  const nameBox = $('name'); nameBox.value = D.name;
  nameBox.addEventListener('input', () => { D.name = cleanName(nameBox.value); S.name = D.name; $('name-note').hidden = !rude(nameBox.value); save(); });
  const audio = createAudio(S);
  let wrote = null; try { wrote = localStorage.getItem(KEY); } catch (e) { /* 무시 */ }
  const save = () => { const t = JSON.stringify(S); try { localStorage.setItem(KEY, t); wrote = t; $('nosave').hidden = true; } catch (e) { $('nosave').hidden = false; } };
  try { localStorage.setItem(KEY + '.try', '1'); localStorage.removeItem(KEY + '.try'); } catch (e) { $('nosave').hidden = false; } // 시크릿 창이나 저장 공간 부족
  // 다른 탭(또는 설치한 앱)에서 번 돈을 이 탭이 옛 기록으로 덮어쓰지 않게, 저장이 바뀌었으면 먼저 받아 온다
  const pull = () => { try { const t = localStorage.getItem(KEY); if (!t || t === wrote) return; const p = JSON.parse(t).progress; if (!p || !Number.isFinite(p.wallet)) return; wrote = t; D.setProgress(p); S.progress = D.progress; } catch (e) { /* 무시 */ } };
  addEventListener('storage', e => { if (e.key === KEY) pull(); }); addEventListener('focus', pull);
  for (const t of ['pointerup', 'keydown']) addEventListener(t, () => audio.touched(), true);

  let scale = 1; // 자동 화질이 더 낮출 때 쓰는 배율
  function fit() {
    const q = QUALITY[S.quality], dpr = Math.min(window.devicePixelRatio || 1, 2), css = getComputedStyle(document.documentElement), edge = k => parseFloat(css.getPropertyValue(k)) || 0;
    const top = edge('--t'), roomW = Math.max(200, innerWidth - edge('--l') - edge('--r')), roomH = Math.max(200, innerHeight - top - edge('--b')); // 노치와 둥근 모서리를 뺀 자리에만 그린다
    const aspect = Math.min(Math.max(roomW / roomH, 0.42), 2.4);
    const cssH = Math.min(roomH, roomW / aspect);
    const upright = aspect < 1, cap = q.height * (upright ? 1.4 : 1); // 세로 화면은 폭이 좁아 더 촘촘히 그려도 가볍다
    const H = Math.round(S.chunky ? 480 : Math.max(360, Math.min(cssH * dpr, cap) * scale)), W = Math.round(H * aspect);
    renderer.setPixelRatio(1); renderer.setSize(W, H, false);
    // 글자 한 칸의 화면 크기를 기기에 맞춘다(폰 가로 1.15, 세로 1.6, PC는 창 크기대로). 정수배가 되면 획이 고르다
    const want = upright ? Math.min(1.6, cssH * aspect / 230) : Math.min(1.8, Math.max(1.15, cssH / 480)), raw = want * H / cssH, whole = Math.max(1, Math.round(raw)), k = Math.abs(whole / raw - 1) < 0.25 ? whole : raw, vh = H / k;
    game.resize(Math.round(vh * aspect), Math.round(vh), k, cssH / vh);
    document.body.classList.toggle('upright', upright); document.body.style.setProperty('--hud', Math.ceil(54 * cssH / vh + (roomH - cssH) / 2 + top) + 'px'); // 위쪽 표시 칸 바로 아래
    game.setQuality(W, H);
    canvas.classList.toggle('chunky', S.chunky);
    canvas.style.width = Math.floor(cssH * aspect) + 'px'; canvas.style.height = Math.floor(cssH) + 'px';
    view = { w: Math.round(vh * aspect), h: Math.round(vh) };
    $('quality-note').textContent = `${q.label} · ${W}×${H}`;
  }
  let view = { w: 1, h: 1 };
  addEventListener('resize', fit); addEventListener('orientationchange', () => setTimeout(fit, 250));
  fit();
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); running = false; $('intro').hidden = false; $('sheet').hidden = true; fail('그래픽 장치가 멈췄어요. 새로 고침하면 이어서 할 수 있어요.'); });

  // ---------- 조작 ----------
  const keys = {}, hold = { gas: new Set(), brake: new Set() };
  let drag = null, touchSteer = 0, running = false;
  const release = () => { drag = null; touchSteer = 0; hold.gas.clear(); hold.brake.clear(); for (const k in keys) keys[k] = false; };
  addEventListener('keydown', e => {
    if (running && (e.code.startsWith('Arrow') || e.code === 'Space')) e.preventDefault(); // 설정 창에서는 글 입력과 스크롤을 막지 않는다
    if (e.code === 'Escape' && !$('sheet').hidden) return open_(false);
    if (e.target === nameBox) return;
    if (e.code === 'Enter' && !$('intro').hidden && e.target !== $('start')) return $('start').click(); // 준비 전이면 단추가 꺼져 있어 눌리지 않는다
    if (!running) return;
    if (D.inMenu()) { if (!e.repeat) { if ((e.code === 'Enter' || e.code === 'Space') && soon(e)) return; if (e.code !== 'Escape') D.key(e.code); else if (!D.back()) open_(true); handleEvents(); } return; }
    keys[e.code] = true;
    if (e.code === 'Space' && !e.repeat) audio.play('horn', 0.7);
    if (e.code === 'KeyM' && !e.repeat) { S.music = !S.music; audio.apply(); sync(); save(); }
    if (e.code === 'Escape') open_(true);
  });
  addEventListener('keyup', e => { keys[e.code] = false; });
  // 달리는 중에 다른 창이나 앱으로 가면 설정 창을 열어 멈춘다. 그대로 두면 혼자 달리다 사고가 난다
  const away = () => { release(); if (running && !D.inMenu()) open_(true); };
  addEventListener('blur', away);
  document.addEventListener('visibilitychange', () => { if (document.hidden) away(); else { release(); pull(); } audio.suspend(document.hidden); });
  // 빠르게 두 번 누르면 두 번째가 막 바뀐 화면의 단추를 누르거나 물건을 또 사게 되므로 0.3초 동안은 받지 않는다
  const soon = e => e.timeStamp - D.since < 300; // 처리된 때가 아니라 누른 때로 잰다(느린 기기 대비)
  // 화면 아무 곳이나 누르고 좌우로 끌면 조향(누른 위치가 가운데)
  canvas.addEventListener('pointerdown', e => {
    e.preventDefault();
    if (D.inMenu()) { // 메뉴 화면: 화면 좌표를 내부 해상도 좌표로 바꿔 전달
      if (!running || soon(e)) return;
      const r = canvas.getBoundingClientRect();
      game.tap((e.clientX - r.left) * view.w / r.width, (e.clientY - r.top) * view.h / r.height);
      handleEvents();
      return;
    }
    if (drag) return; drag = { id: e.pointerId, x: e.clientX }; canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse') { // 마우스가 단추 위에 있으면 손 모양과 테두리로 알려 준다
      const r = canvas.getBoundingClientRect(), on = running && game.hover((e.clientX - r.left) * view.w / r.width, (e.clientY - r.top) * view.h / r.height);
      canvas.style.cursor = on ? 'pointer' : '';
    }
    if (!drag || e.pointerId !== drag.id) return;
    const range = Math.min(90, innerWidth * 0.17);
    let dx = e.clientX - drag.x;
    if (Math.abs(dx) > range) { drag.x += dx - Math.sign(dx) * range; dx = Math.sign(dx) * range; } // 손가락을 따라 중심 이동
    touchSteer = dx / range;
  });
  for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, e => { if (drag && e.pointerId === drag.id) { drag = null; touchSteer = 0; } });
  for (const [id, name] of [['gas', 'gas'], ['brake', 'brake']]) {
    const el = $(id);
    el.addEventListener('pointerdown', e => { e.preventDefault(); hold[name].add(e.pointerId); el.setPointerCapture(e.pointerId); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, e => hold[name].delete(e.pointerId));
  }
  $('horn').addEventListener('pointerdown', e => { e.preventDefault(); audio.play('horn', 0.7); });
  addEventListener('contextmenu', e => { if (e.target !== nameBox) e.preventDefault(); });

  function gamepad() {
    try {
      for (const p of navigator.getGamepads ? navigator.getGamepads() : []) if (p) {
        const x = Math.abs(p.axes[0]) > 0.12 ? p.axes[0] : 0;
        return { steer: x, gas: p.buttons[7]?.value > 0.2 || p.buttons[0]?.pressed, brake: p.buttons[6]?.value > 0.2 || p.buttons[1]?.pressed };
      }
    } catch (e) { /* 막힌 환경에서는 건너뜀 */ }
    return { steer: 0 };
  }
  // 게임패드로 메뉴 고르기: 방향 단추·왼쪽 스틱으로 옮기고 A로 누르고 B로 돌아간다. START는 설정
  let was = {};
  function padMenu() {
    let p = null; try { for (const q of navigator.getGamepads ? navigator.getGamepads() : []) if (q) { p = q; break; } } catch (e) { return; }
    if (!p) return;
    const on = i => !!(p.buttons[i] && p.buttons[i].pressed), x = p.axes[0] || 0, y = p.axes[1] || 0, menu = running && D.inMenu();
    const now = { ArrowUp: on(12) || y < -0.6, ArrowDown: on(13) || y > 0.6, ArrowLeft: on(14) || x < -0.6, ArrowRight: on(15) || x > 0.6, a: on(0), b: on(1), start: on(9), horn: on(3) };
    const hit = k => now[k] && !was[k];
    if (hit('start')) { if (!$('intro').hidden) $('start').click(); else open_($('sheet').hidden); }
    else if (hit('a') && !$('intro').hidden) $('start').click();
    else if (hit('b') && !$('sheet').hidden) open_(false);
    else if (menu) { for (const k of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) if (hit(k)) D.key(k); if (hit('a') && performance.now() - D.since >= 300) D.key('Enter'); if (hit('b')) D.back(); handleEvents(); }
    else if (hit('horn')) audio.play('horn', 0.7);
    was = now;
  }
  function input() {
    const pad = gamepad();
    const kb = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0);
    return {
      steer: kb || pad.steer || touchSteer,
      gas: !!(keys.ArrowUp || keys.KeyW || hold.gas.size || pad.gas),
      brake: !!(keys.ArrowDown || keys.KeyS || hold.brake.size || pad.brake),
    };
  }

  // ---------- 설정 ----------
  function sync() {
    for (const el of document.querySelectorAll('[data-set]')) {
      const [k, v] = el.dataset.set.split(':');
      el.classList.toggle('on', String(S[k]) === v);
      el.setAttribute('aria-pressed', String(S[k]) === v);
    }
    $('fps').hidden = !S.fps;
    $('calm-note').textContent = S.calm === 'auto' ? `기기 설정을 따라 지금은 ${less.matches ? '켜짐' : '꺼짐'}` : '';
  }
  for (const el of document.querySelectorAll('[data-set]')) el.addEventListener('click', () => {
    const [k, v] = el.dataset.set.split(':');
    S[k] = v === 'true' ? true : v === 'false' ? false : isNaN(+v) ? v : +v;
    if (k === 'traffic') game.resetTraffic(game.state.bike.s);
    if (k === 'quality' || k === 'chunky') { scale = 1; slow = 0; fit(); }
    audio.apply(); audio.play('click', 0.5); sync(); save();
  });
  if (less.addEventListener) less.addEventListener('change', sync);
  function open_(on) { document.activeElement?.blur?.(); $('next').hidden = D.mode !== 'free'; $('home').hidden = D.mode === 'title'; $('sheet').hidden = !on; if (on) { sync(); $('sheet').firstElementChild.scrollTop = 0; } running = !on; release(); if (on) audio.play('click', 0.5); }
  $('gear').addEventListener('click', () => open_(true));
  $('resume').addEventListener('click', () => open_(false));
  $('next').addEventListener('click', () => { game.jumpZone(); open_(false); });
  $('home').addEventListener('click', () => { D.home(); open_(false); });
  sync();

  // ---------- 저장 백업 ----------
  const say = t => { $('backup-note').textContent = t; };
  $('export').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify({ game: 'makcall', version: 1, name: D.name, progress: D.progress }, null, 1)], { type: 'application/json' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = '막콜-저장-' + new Date().toLocaleDateString('sv-SE') + '.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); say('파일로 내보냈어요.');
  });
  $('import').addEventListener('click', () => { if (D.mode !== 'title') return say('처음 화면에서 불러올 수 있어요.'); $('file').value = ''; $('file').click(); });
  let undo = null; // 처음 불러오기 직전의 내 저장
  $('undo').addEventListener('click', () => {
    if (!undo) return; if (D.mode !== 'title') return say('처음 화면에서 되돌릴 수 있어요.');
    const u = JSON.parse(undo); undo = null; $('undo').hidden = true;
    S.name = D.name = u.name; nameBox.value = u.name; D.setProgress(u.progress); S.progress = D.progress; save(); say(`되돌렸어요. 지갑 ${D.progress.wallet.toLocaleString('en-US')}원`);
  });
  $('file').addEventListener('change', async () => {
    const f = $('file').files[0]; if (!f) return;
    if (f.size > 200000) return say('막콜 저장 파일이 아니에요.');
    try {
      const j = JSON.parse(await f.text()); if (!j || j.game !== 'makcall' || !j.progress || !Number.isFinite(j.progress.wallet) || !j.progress.stats || typeof j.progress.stats !== 'object') throw 0;
      undo = undo || JSON.stringify({ name: S.name, progress: D.progress }); $('undo').hidden = false; try { localStorage.setItem(KEY + '.before', undo); } catch (e) { /* 무시 */ }
      S.name = D.name = cleanName(j.name); nameBox.value = D.name; D.setProgress(j.progress); S.progress = D.progress; save(); say(`불러왔어요. 지갑 ${D.progress.wallet.toLocaleString('en-US')}원, 배달 ${D.progress.stats.count}건`);
    } catch (e) { say('막콜 저장 파일이 아니거나 망가졌어요. 지금 저장은 그대로예요.'); }
  });
  const fullscreen = on => { try { const el = document.documentElement; const p = on ? el.requestFullscreen && el.requestFullscreen({ navigationUI: 'hide' }) : document.exitFullscreen && document.exitFullscreen(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* 지원하지 않는 기기 */ } };
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  // 아이폰 브라우저는 웹 게임의 전체 화면을 지원하지 않아, 홈 화면에 추가하는 방법을 알려 준다
  $('ios').hidden = !(/iPhone|iPod/.test(navigator.userAgent) && !navigator.standalone);
  $('full').hidden = !document.documentElement.requestFullscreen;
  $('full').addEventListener('click', () => fullscreen(!document.fullscreenElement));

  $('start').addEventListener('click', () => { audio.start(); if (touch && !apple) fullscreen(true); /* 아이패드는 전체 화면 요청이 소리를 끊을 수 있어 설정 단추로만 */ $('intro').hidden = true; running = true; last = performance.now(); });
  // 구역마다 쓰는 그래픽 준비를 시작 전에 끝내, 달리다가 처음 들어갈 때 멈칫하지 않게 한다
  for (const [at, w] of [[1500, null], [2500, 'rain'], [3700, 'snow'], [20, null]]) { game.setWeather(w); game.place(at); game.update(0, { steer: 0 }); game.draw(0.016); await new Promise(r => setTimeout(r, 0)); }
  $('start').disabled = false;
  $('start').textContent = '시동 걸기';

  // 달리는 동안 휴대폰 화면이 저절로 꺼지지 않게 한다. 처음 화면과 설정에서는 놓아준다
  let lock = null, asking = false;
  async function awake() {
    const want = running && !document.hidden && D.mode !== 'title';
    if (!want) { if (lock) { lock.release().catch(() => {}); lock = null; } return; }
    if (lock || asking || !navigator.wakeLock) return;
    asking = true; try { const l = lock = await navigator.wakeLock.request('screen'); l.addEventListener('release', () => { if (lock === l) lock = null; }); } catch (e) { asking = 'no'; setTimeout(() => { asking = false; }, 15000); return; } // 절전 모드에서는 거절된다
    asking = false;
  }

  // 게임에서 생긴 일: 소리, 진동, 저장. 메뉴를 누른 직후에도 바로 처리해 저장을 놓치지 않는다
  function handleEvents() {
    const SFX = { bank: 'bank', call: 'call', accept: 'accept', pickup: 'pickup', arrive: 'pickup', deliver: 'deliver', siren: 'siren', countdown: 'count', spill: 'spill', click: 'click' };
    for (const e of game.events) {
      if (e.startsWith('near:')) { audio.play('near', 0.9, +e.slice(5) * 0.7); audio.play('combo', 0.4); }
      else if (e === 'crash') { audio.play('crash', 0.9); if (navigator.vibrate) try { navigator.vibrate(120); } catch (err) { /* 무시 */ } }
      else if (e === 'result') { S.progress = D.progress; save(); }
      else if (e === 'share') shareDay(D.last, D.name).then(t => { if (t && D.mode === 'dayend') { D.note = t; D.dirty = true; } });
      else if (SFX[e]) audio.play(SFX[e], 0.7);
    }
    game.events.length = 0;
  }
  let last = performance.now(), acc = 0, frames = 0, slow = 0, settle = last + 6000;
  function loop(now) {
    const real = Math.min(2, Math.max(0, (now - last) / 1000)), dt = Math.min(0.05, real); last = now;
    padMenu();
    if (running) {
      const i = input();
      game.update(dt, i);
      handleEvents();
      audio.frame(game.state.bike, game.zoneAt(game.state.bike.s).z, i.brake, !D.inMenu(), game.cur.rain);
      if (D.inMenu() && (drag || hold.gas.size || hold.brake.size)) release();
    } else { audio.hush(); if (!$('intro').hidden) game.update(dt, { steer: 0 }); }
    $('pad').hidden = !(running && !D.inMenu()); $('gear').hidden = D.inMenu() && D.mode !== 'title'; document.body.classList.toggle('home', D.mode === 'title'); // 다른 메뉴에서는 단추를 가리지 않게 숨긴다
    game.draw(dt);
    acc += real; frames++;
    if (acc > 0.5) {
      awake(); audio.wake();
      const fps = frames / acc; if (S.fps) $('fps').textContent = `${Math.round(fps)} FPS · ${QUALITY[S.quality].label} ${canvas.width}×${canvas.height}`;
      // 창이 뒤에 있을 때 느린 것은 세지 않는다. 3초 넘게 초당 40장이 안 되면 화질을 한 단계씩 낮춘다
      slow = S.autoQ && running && !document.hidden && document.hasFocus() && now > settle ? (fps < 40 ? slow + acc : Math.max(0, slow - acc)) : 0;
      if (slow > 3) { slow = 0; settle = now + 3000; const i = QUALITY_ORDER.indexOf(S.quality); if (i > 0) S.quality = QUALITY_ORDER[i - 1]; else scale = Math.max(0.55, scale - 0.15); fit(); sync(); save(); }
      acc = 0; frames = 0;
    }
    requestAnimationFrame(loop);
  }
  if (new URLSearchParams(location.search).has('test') && /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) window.__mk = { game, D, S, THREE, fit, renderer, setRunning: v => { running = v; } }; // 자동 시험용(내 PC에서만)
  window.claude?.hot?.snapshot?.(() => ({ shift: D.shift }));
  const resume = data => { if (data && data.shift) D.shift = data.shift; requestAnimationFrame(loop); };
  if (window.claude?.hot?.ready) window.claude.hot.ready(resume); else resume(window.claude?.hot?.data);
}
boot();

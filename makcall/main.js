// 브라우저 진입점: 렌더러(renderer), 조작, 설정, 소리 연결
import * as THREE from 'three';
import { createGame } from './game.js';
import { createAudio } from './audio.js';
import { HANDLING } from './ride.js';
import { createRanking } from './ranking.js';

const $ = id => document.getElementById(id);
const KEY = 'makcall.drive.v1';
let saved = {};
try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { /* 저장소가 없어도 동작 */ }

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

  const game = createGame(THREE, font, Object.assign({ music: true, sfx: true, fps: false }, saved));
  const S = game.settings;
  const D = game.delivery;
  D.setProgress(S.progress);
  D.name = typeof S.name === 'string' && S.name ? S.name.slice(0, 8) : '라이더';
  D.ranking = createRanking(window.MAKCALL_FIREBASE, (url, opt) => fetch(url, opt));
  const nameBox = $('name'); nameBox.value = D.name;
  nameBox.addEventListener('input', () => { D.name = nameBox.value.trim().slice(0, 8) || '라이더'; S.name = D.name; save(); });
  const audio = createAudio(S);
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* 무시 */ } };

  function fit() {
    const H = S.pixels, W = Math.round(Math.min(Math.max(H * innerWidth / innerHeight, H * 0.46), H * 2.1));
    renderer.setPixelRatio(1);
    renderer.setSize(W, H, false);
    game.resize(W, H);
    const k = Math.min(innerWidth / W, innerHeight / H);
    canvas.style.width = Math.floor(W * k) + 'px';
    canvas.style.height = Math.floor(H * k) + 'px';
  }
  addEventListener('resize', fit);
  fit();

  // ---------- 조작 ----------
  const keys = {}, hold = { gas: new Set(), brake: new Set() };
  let drag = null, touchSteer = 0, running = false;
  const release = () => { drag = null; touchSteer = 0; hold.gas.clear(); hold.brake.clear(); for (const k in keys) keys[k] = false; };
  addEventListener('keydown', e => {
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    if (e.target === nameBox) return;
    if (!running) return;
    if (D.inMenu()) { if (!e.repeat) D.key(e.code); if (e.code === 'Escape') open_(true); return; }
    keys[e.code] = true;
    if (e.code === 'Space' && !e.repeat) audio.play('horn', 0.7);
    if (e.code === 'KeyM' && !e.repeat) { S.music = !S.music; audio.apply(); sync(); save(); }
    if (e.code === 'Escape') open_(true);
  });
  addEventListener('keyup', e => { keys[e.code] = false; });
  addEventListener('blur', release);
  document.addEventListener('visibilitychange', () => { release(); audio.suspend(document.hidden); });
  // 화면 아무 곳이나 누르고 좌우로 끌면 조향(누른 위치가 가운데)
  canvas.addEventListener('pointerdown', e => {
    e.preventDefault();
    if (D.inMenu()) { // 메뉴 화면: 화면 좌표를 내부 해상도 좌표로 바꿔 전달
      if (!running) return;
      const r = canvas.getBoundingClientRect();
      game.tap((e.clientX - r.left) * canvas.width / r.width, (e.clientY - r.top) * canvas.height / r.height);
      handleEvents();
      return;
    }
    if (drag) return; drag = { id: e.pointerId, x: e.clientX }; canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', e => {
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
  addEventListener('contextmenu', e => e.preventDefault());

  function gamepad() {
    try {
      for (const p of navigator.getGamepads ? navigator.getGamepads() : []) if (p) {
        const x = Math.abs(p.axes[0]) > 0.12 ? p.axes[0] : 0;
        return { steer: x, gas: p.buttons[7]?.value > 0.2 || p.buttons[0]?.pressed, brake: p.buttons[6]?.value > 0.2 || p.buttons[1]?.pressed };
      }
    } catch (e) { /* 막힌 환경에서는 건너뜀 */ }
    return { steer: 0 };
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
  }
  for (const el of document.querySelectorAll('[data-set]')) el.addEventListener('click', () => {
    const [k, v] = el.dataset.set.split(':');
    S[k] = v === 'true' ? true : v === 'false' ? false : isNaN(+v) ? v : +v;
    if (k === 'traffic') game.resetTraffic(game.state.bike.s);
    if (k === 'pixels') fit();
    audio.apply(); audio.play('click', 0.5); sync(); save();
  });
  function open_(on) { document.activeElement?.blur?.(); $('next').hidden = D.mode !== 'free'; $('home').hidden = D.mode === 'title'; $('sheet').hidden = !on; running = !on; release(); if (on) audio.play('click', 0.5); }
  $('gear').addEventListener('click', () => open_(true));
  $('resume').addEventListener('click', () => open_(false));
  $('next').addEventListener('click', () => { game.jumpZone(); open_(false); });
  $('home').addEventListener('click', () => { D.home(); open_(false); });
  sync();

  $('start').addEventListener('click', () => { audio.start(); $('intro').hidden = true; running = true; });
  $('start').disabled = false;
  $('start').textContent = '시동 걸기';

  // 게임에서 생긴 일: 소리, 진동, 저장. 메뉴를 누른 직후에도 바로 처리해 저장을 놓치지 않는다
  function handleEvents() {
    const SFX = { bank: 'bank', call: 'call', accept: 'accept', pickup: 'pickup', arrive: 'pickup', deliver: 'deliver', siren: 'siren', countdown: 'count', spill: 'spill', click: 'click' };
    for (const e of game.events) {
      if (e.startsWith('near:')) { audio.play('near', 0.9, +e.slice(5) * 0.7); audio.play('combo', 0.4); }
      else if (e === 'crash') { audio.play('crash', 0.9); if (navigator.vibrate) try { navigator.vibrate(120); } catch (err) { /* 무시 */ } }
      else if (e === 'result') { S.progress = D.progress; save(); }
      else if (SFX[e]) audio.play(SFX[e], 0.7);
    }
    game.events.length = 0;
  }
  let last = performance.now(), acc = 0, frames = 0;
  function loop(now) {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
    if (running) {
      const i = input();
      game.update(dt, i);
      handleEvents();
      audio.frame(game.state.bike, game.zoneAt(game.state.bike.s).z, i.brake, !D.inMenu());
      if (D.inMenu() && (drag || hold.gas.size || hold.brake.size)) release();
    } else if (!$('intro').hidden) game.update(0, { steer: 0 });
    $('pad').hidden = !(running && !D.inMenu());
    renderer.clear();
    renderer.render(game.scene, game.camera);
    renderer.clearDepth();
    renderer.render(game.overlay, game.overlayCamera);
    acc += dt; frames++;
    if (acc > 0.5) { $('fps').textContent = Math.round(frames / acc) + ' FPS'; acc = 0; frames = 0; }
    requestAnimationFrame(loop);
  }
  window.claude?.hot?.snapshot?.(() => ({ shift: D.shift }));
  const resume = data => { if (data && data.shift) D.shift = data.shift; requestAnimationFrame(loop); };
  if (window.claude?.hot?.ready) window.claude.hot.ready(resume); else resume(window.claude?.hot?.data);
  $('handling-note').textContent = Object.values(HANDLING).map(h => h.label).join(' · ');
}
boot();

// 소리: 엔진(속도와 기어에 따라), 바람, 빗소리, 터널 울림, 구역 음악
export function createAudio(settings) {
  let ac = null, sfxBus, musicBus, wet, buffers = {}, engine, wind, rain, music = null, musicName = '', wantMusic = 'bgm_dusk';
  let missing = ['bgm_dusk', 'bgm_night', 'bgm_dawn', 'engine', 'rain', 'near', 'combo', 'crash', 'horn', 'bank', 'click', 'call', 'accept', 'pickup', 'deliver', 'siren', 'count', 'spill'], meta = null, loading = false, tried = 0, dead = 0, away = false;

  function source(name, bus, vol) {
    const b = buffers[name]; if (!b) return null;
    const src = ac.createBufferSource(), gain = ac.createGain();
    src.buffer = b.buf; gain.gain.value = vol;
    if (b.loop) { src.loop = true; src.loopStart = b.loop[0]; src.loopEnd = b.loop[1]; }
    src.connect(gain); gain.connect(bus);
    src.start(0, b.loop ? b.loop[0] : 0);
    return { src, gain };
  }
  function noiseLoop(filterType, freq) {
    const buf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = ac.createBufferSource(), f = ac.createBiquadFilter(), gain = ac.createGain();
    src.buffer = buf; src.loop = true; f.type = filterType; f.frequency.value = freq; gain.gain.value = 0;
    src.connect(f); f.connect(gain); gain.connect(sfxBus); src.start();
    return { src, gain, f };
  }

  async function start() {
    if (ac) { if (ac.state !== 'running') resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    ac = new C();
    sfxBus = ac.createGain(); musicBus = ac.createGain(); sfxBus.connect(ac.destination); musicBus.connect(ac.destination);
    // 터널 울림용 잔향(reverb)
    const conv = ac.createConvolver(), ir = ac.createBuffer(2, ac.sampleRate, ac.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3); }
    conv.buffer = ir; wet = ac.createGain(); wet.gain.value = 0; sfxBus.connect(conv); conv.connect(wet); wet.connect(ac.destination);
    wind = noiseLoop('bandpass', 600); wind.f.Q.value = 0.6;
    apply();
    if (ac.state !== 'running') resume(); // 사파리는 손길 안에서 만들어도 멈춘 채 시작할 때가 있다
    await load();
  }
  const resume = () => { try { const p = ac.resume(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* 통화 중에는 거절된다 */ } };
  // 아직 못 받은 소리만 받는다. 인터넷이 잠깐 끊겼어도 다음에 이어서 받는다
  async function load() {
    if (loading || !missing.length) return; loading = true; tried = Date.now();
    try {
      meta = meta || await (await fetch('audio/meta.json')).json();
      await Promise.all(missing.map(async n => {
        try {
          const r = await fetch('audio/' + n + '.mp3'); if (!r.ok) return;
          buffers[n] = { buf: await ac.decodeAudioData(await r.arrayBuffer()), loop: meta[n] || null };
        } catch (e) { /* 소리 하나가 없어도 게임은 계속 */ }
      }));
      missing = missing.filter(n => !buffers[n]);
    } catch (e) { /* 다음에 다시 */ }
    loading = false; loops_();
  }
  function loops_() { if (!engine) engine = source('engine', sfxBus, 0); if (!rain) rain = source('rain', sfxBus, 0); }
  /** 1초에 두 번: 전화·시리로 끊긴 소리를 다시 켜고, 못 받은 소리를 10초마다 다시 받는다 */
  function wake() {
    if (!ac || away) return;
    if (ac.state === 'running') dead = 0; else { dead = dead || Date.now(); resume(); }
    if (missing.length && Date.now() - tried > 10000) load();
  }
  /** 손을 댔을 때: 3초 넘게 안 켜지면 소리 장치를 새로 만든다 */
  function touched() {
    if (!ac || away || ac.state === 'running') return; resume();
    if (window.top === window && dead && Date.now() - dead > 3000) { // 본 프로그램 안에서는 소리 끄기로 멈춘 것일 수 있어 그대로 둔다
      try { const p = ac.close(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* 무시 */ } ac = engine = rain = wind = music = null; musicName = ''; dead = 0; start().then(loops_); }
  }
  function apply() {
    if (!ac) return;
    sfxBus.gain.value = settings.sfx ? 0.9 : 0;
    musicBus.gain.value = settings.music ? 0.5 : 0;
  }
  function frame(bike, zone, braking, riding = true, raining = 0) {
    if (!ac) return;
    const t = ac.currentTime;
    if (engine) {
      engine.src.playbackRate.setTargetAtTime(0.55 + bike.rpm * 1.25 + bike.gear * 0.04, t, 0.04);
      engine.gain.gain.setTargetAtTime(!riding ? 0 : bike.shift > 0 ? 0.08 : braking ? 0.13 : 0.24, t, 0.05);
    }
    const v = riding ? bike.v / 48 : 0;
    wind.gain.gain.setTargetAtTime(v * v * 0.55 + bike.scrape * 0.6, t, 0.1);
    wind.f.frequency.setTargetAtTime(350 + v * 900 + bike.scrape * 1500, t, 0.1);
    if (rain) rain.gain.gain.setTargetAtTime(riding ? raining * 0.32 : 0, t, 0.4);
    wet.gain.setTargetAtTime(riding && zone.key === 'tunnel' ? 0.5 : 0, t, 0.3);
    wantMusic = 'bgm_' + (riding ? zone.bgm : 'dusk');
    if (wantMusic !== musicName && buffers[wantMusic]) {
      if (music) { music.gain.gain.setTargetAtTime(0, t, 0.5); music.src.stop(t + 2.5); }
      music = source(wantMusic, musicBus, 0); music.gain.gain.setTargetAtTime(1, t, 0.8); musicName = wantMusic;
    }
  }
  /** 설정을 연 동안: 엔진·바람·빗소리만 멈추고 음악은 둔다 */
  function hush() {
    if (!ac) return; const t = ac.currentTime;
    for (const g of [engine && engine.gain, rain && rain.gain, wind && wind.gain]) if (g) g.gain.setTargetAtTime(0, t, 0.08);
  }
  function play(name, vol = 0.8, pan = 0) {
    if (!ac || !buffers[name]) return;
    let bus = sfxBus;
    if (pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = pan; p.connect(sfxBus); bus = p; }
    source(name, bus, vol);
  }
  function suspend(on) { away = on; if (!ac) return; if (on) { const p = ac.suspend(); if (p && p.catch) p.catch(() => {}); } else resume(); }
  return { start, frame, hush, play, apply, suspend, wake, touched };
}

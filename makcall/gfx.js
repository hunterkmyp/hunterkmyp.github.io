// 그래픽 엔진: 3D 레이서·픽셀 레이서의 효과를 막콜에 맞게 옮긴 것. 그림 파일 없이 모두 코드로 계산한다.
//   재질 무늬·요철·젖은 길·눈 쌓임 / 하늘(구름·별·달) / 부드러운 그림자 / 빛 번짐 / 틈 그늘(AO)
//   젖은 길 반사(SSR) / 속도 번짐(motion blur) / 빛줄기 / 비·눈 / 물보라 / 바퀴 자국 / 색 보정
export const lin = c => { c = c < 0 ? 0 : c / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
export const LAMPS = 10; // 길을 실제로 비추는 가로등 수(가까운 것부터)

/** 화질 단계. msaa: 계단 현상 제거, ao: 틈 그늘과 깊이를 쓰는 효과, rain: 비·눈 알갱이 비율 */
export const QUALITY = {
  low:   { label: '가볍게', height: 720,  msaa: 0, ao: false, shadow: 1024, rain: 0.4, mirror: 0, ahead: 6 },
  high:  { label: '선명',   height: 1080, msaa: 4, ao: true,  shadow: 2048, rain: 0.8, mirror: 2, ahead: 8 },
  ultra: { label: '최고',   height: 1600, msaa: 4, ao: true,  shadow: 4096, rain: 1,   mirror: 1, ahead: 9 },
};
export const QUALITY_ORDER = ['low', 'high', 'ultra'];

export function createGfx(T, renderer) {
  const V3 = (r, g, b) => new T.Vector3(lin(r), lin(g), lin(b));
  const U = {
    uN: { value: null }, uT: { value: 0 }, uWet: { value: 0 }, uSnow: { value: 0 }, uRain: { value: 0 }, uNight: { value: 0 },
    uLamp: { value: Array.from({ length: LAMPS }, () => new T.Vector4(0, -99, 0, 0)) }, uLampC: { value: new T.Vector3(1, 0.7, 0.4) },
    uHead: { value: new T.Vector4(0, 0, 0, 0) }, uHeadD: { value: new T.Vector3(0, 0, -1) },
  };
  let seed = 99;
  const R = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 8) / 16777216;

  // ---------- 이어 붙는 잡음 그림: R 큰 얼룩, G 고운 알갱이, B 가는 금 ----------
  {
    const S = 256, d = new Uint8Array(S * S * 4);
    const lattice = n => {
      const a = new Float32Array(n * n).map(R), q = (i, j) => a[(j % n) * n + (i % n)];
      return (x, y) => { const fx = x * n / S, fy = y * n / S, i = fx | 0, j = fy | 0; let u = fx - i, v = fy - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return (q(i, j) * (1 - u) + q(i + 1, j) * u) * (1 - v) + (q(i, j + 1) * (1 - u) + q(i + 1, j + 1) * u) * v; };
    };
    const L = [4, 8, 16, 32, 64].map(lattice), M = [6, 12, 24, 48].map(lattice), F = lattice(128);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      let a = 0, w = 0, r = 0;
      L.forEach((f, i) => { const k = 0.55 ** i; a += f(x, y) * k; w += k; });
      M.forEach((f, i) => { r += Math.abs(f(x, y) - 0.5) * 2 * 0.5 ** i; });
      const k = (y * S + x) * 4;
      d[k] = Math.max(0, Math.min(255, ((a / w - 0.5) * 1.9 + 0.5) * 255)); d[k + 1] = (R() * 0.6 + F(x, y) * 0.4) * 255; d[k + 2] = Math.max(0, (1 - r / 1.875) * 255); d[k + 3] = 255;
    }
    const t = new T.DataTexture(d, S, S, T.RGBAFormat);
    t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
    U.uN.value = t;
  }
  // 안개: 앞은 맑고 뒤로 갈수록 부드럽게 짙어진다
  T.ShaderChunk.fog_fragment = T.ShaderChunk.fog_fragment.replace('float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );',
    'float fgd = clamp( ( vFogDepth - fogNear * 0.4 ) / ( fogFar - fogNear * 0.4 ), 0.0, 1.0 ); float fogFactor = ( 1.0 - exp( - fgd * fgd * 4.2 ) ) / 0.985;');

  // ---------- 섞기 방식: 화면의 알파 칸에는 '젖은 정도'를 적어 두므로 투명한 것이 건드리지 않게 한다 ----------
  const keepAlpha = { blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor };
  const ADD = { transparent: true, depthWrite: false, blending: T.CustomBlending, blendEquation: T.AddEquation, blendSrc: T.SrcAlphaFactor, blendDst: T.OneFactor, ...keepAlpha };
  const MIX = { transparent: true, depthWrite: false, blending: T.CustomBlending, blendEquation: T.AddEquation, blendSrc: T.SrcAlphaFactor, blendDst: T.OneMinusSrcAlphaFactor, ...keepAlpha };

  // ---------- 재질에 무늬와 가로등·전조등 빛을 끼워 넣기 ----------
  const HEAD = `varying vec3 vWP; varying vec3 vWN; uniform sampler2D uN; uniform float uT, uWet, uSnow, uRain, uNight;
    uniform vec4 uLamp[${LAMPS}]; uniform vec3 uLampC; uniform vec4 uHead; uniform vec3 uHeadD;
    #define NX(p) texture2D(uN, p)
    #define LUM(c) dot(c, vec3(.3,.59,.11))
    float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    vec3 lampLight(vec3 p, vec3 n){ vec3 s = vec3(0.);
      for (int i = 0; i < ${LAMPS}; i++) { vec3 L = uLamp[i].xyz - p; float d2 = dot(L, L); if (uLamp[i].w <= 0. || d2 > 700.) continue; float k = clamp(dot(n, L) * inversesqrt(d2) * .85 + .15, 0., 1.); s += uLampC * uLamp[i].w * k * (1. - d2 / 700.) / (1. + d2 * .035); }
      if (uHead.w > 0.) { vec3 L = p - uHead.xyz; float d = length(L); L /= max(d, .01); float c = smoothstep(.86, .985, dot(L, uHeadD)); s += vec3(1., .93, .8) * uHead.w * c * clamp(-dot(n, L) * 1.6 + .12, 0., 1.) / (1. + d * .05 + d * d * .0022); }
      return s; }
`;
  const LIT = '{ vec3 ln = normalize(vWN); if (dot(ln, vWP - cameraPosition) > 0.) ln = -ln; totalEmissiveRadiance += diffuseColor.rgb * lampLight(vWP, ln); }';
  const BUMP = (amt, src) => `{ float bh = ${src}; vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition); vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx); float dt = dot(dpx, r1); vec3 gr = sign(dt) * (dFdx(bh) * r1 + dFdy(bh) * r2); normal = normalize(abs(dt) * normal - gr * ${amt}); }`;
  const SNOWCAP = 'float cap = uSnow * smoothstep(.45, .85, abs(vWN.y)) * smoothstep(.25, .5, NX(vWP.xz / 9.).r + .25); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.72, .78, .88), cap * .9);';
  const SPARK = `{ vec2 sc = floor(vWP.xz * 30.); float sh = h21(sc), sv = h21(sc + floor(cameraPosition.xz * .7)); totalEmissiveRadiance += uSnow * step(.5, abs(vWN.y)) * (vec3(.85, .93, 1.) * step(.985, sh) * step(.7, sv) * clamp(1. - length(vViewPosition) / 24., 0., 1.) * .5 + diffuseColor.rgb * vec3(.01, .03, .075)); }`;
  function inject(m, key, o) { // o: vh, vb, fh, color, rough, metal, emi, normal, bump, mask
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U, o.uni || {});
      sh.vertexShader = 'varying vec3 vWP; varying vec3 vWN; uniform float uT;\n' + (o.vh || '') + sh.vertexShader
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n vec3 wn0 = objectNormal;\n#ifdef USE_INSTANCING\n mat3 im3 = mat3(instanceMatrix); wn0 = im3 * (wn0 / vec3(dot(im3[0], im3[0]), dot(im3[1], im3[1]), dot(im3[2], im3[2])));\n#endif\n vWN = normalize(mat3(modelMatrix) * wn0);')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (o.vb || '') + '\n vec4 wp4 = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\n wp4 = instanceMatrix * wp4;\n#endif\n vWP = (modelMatrix * wp4).xyz;');
      let f = sh.fragmentShader;
      const after = (inc, code) => { if (code) f = f.replace('#include <' + inc + '>', '#include <' + inc + '>\n' + code); };
      after('color_fragment', o.color); after('roughnessmap_fragment', o.rough); after('metalnessmap_fragment', o.metal); after('emissivemap_fragment', LIT + (o.emi || ''));
      if (o.normal) f = f.replace('#include <normal_fragment_begin>', o.normal);
      after('normal_fragment_maps', o.bump);
      if (o.mask) after('opaque_fragment', 'gl_FragColor.a = 1. - clamp(' + o.mask + ', 0., 1.);');
      sh.fragmentShader = HEAD + (o.fh || '') + '\n' + f;
    };
    m.customProgramCacheKey = () => 'mk-' + key;
    return m;
  }
  const std = o => new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 0.9, ...o });

  // 빗방울 파문: 고인 물 위에 동그랗게 퍼진다
  const RIPPLE = `if (uRain > .3) { float rk = clamp(1. - length(vViewPosition) / 30., 0., 1.); for (int k = 0; k < 2; k++) { vec2 q = vWP.xz * 1.6 + float(k) * 5.7, ci = floor(q); float ph = fract(uT * 1.3 + h21(ci + float(k) * 3.1)); vec2 of = fract(q) - .5 - (vec2(h21(ci + 4.), h21(ci + 9.)) - .5) * .4; float rr = length(of); vec2 g = of / max(rr, .01) * sin((rr - ph * .5) * 42.) * smoothstep(.09, 0., abs(rr - ph * .5)) * (1. - ph) * rk * .35 * uRain; normal = normalize(normal + (viewMatrix * vec4(g.x, 0., g.y, 0.)).xyz); } }`;
  const mats = {
    // 아스팔트: 알갱이, 얼룩, 금, 바퀴 자국, 물웅덩이, 눈이 쌓였다 눌린 길
    road: inject(std({ roughness: 0.9 }), 'road', {
      vh: 'attribute vec2 aR; varying vec2 vR;\n', vb: 'vR = aR;', fh: 'varying vec2 vR;\n',
      color: `vec2 ap = vWP.xz; float aa = NX(ap / 41.).r, ab = NX(ap / 9.7 + .21).r, ac = NX(ap / 1.9).g, ad2 = NX(ap / .63).g, near = clamp(1. - length(vViewPosition) / 45., 0., 1.);
        float lc = mod(vR.x + 7., 3.5) - 1.75, tq = (abs(lc) - .78) / .27, trk = exp(-tq * tq) * step(abs(vR.x), 7.);
        vec3 asp = diffuseColor.rgb * (.62 + .42 * aa + .34 * ab) * (1. + (ac - .5) * .35 + (ad2 - .5) * .8 * near) * (1. - .16 * trk) * (1. - .16 * exp(-lc * lc * 9.) * smoothstep(.35, .75, ab));
        asp *= 1. - .5 * smoothstep(.962, .985, NX(ap / 23. + .5).b) * smoothstep(.5, .66, aa) * near;
        float pud = smoothstep(.44, .62, aa * .55 + ab * .45), wetA = uWet * mix(.45, 1., pud) * (1. - uSnow);
        asp *= mix(1., mix(.72, .45, pud), uWet);
        float sn = uSnow * clamp(.95 - .62 * trk + (ab - .5) * .7, 0., 1.); asp = mix(asp, vec3(.66, .72, .82) * (.8 + .25 * ab), sn); diffuseColor.rgb = asp;`,
      rough: 'roughnessFactor = mix(mix(.82 + .16 * ab - .2 * trk, mix(.38, .06, pud), uWet), .85, sn);',
      bump: BUMP('.004', '(ad2 * .6 + ac) * near * (1. - wetA)') + '{ float keep = wetA;' + RIPPLE + '}',
      emi: SPARK, mask: 'wetA',
    }),
    // 차선 페인트: 닳은 자국. 길과 같이 젖는다
    mark: inject(std({ roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 'mark', {
      color: `float wr = clamp(1.3 - .8 * smoothstep(.45, .85, NX(vWP.xz / 2.3 + .7).r) - .4 * NX(vWP.xz / .63).g, 0., 1.); float pud = smoothstep(.44, .62, NX(vWP.xz / 41.).r * .55 + NX(vWP.xz / 9.7 + .21).r * .45), wetA = uWet * mix(.4, .9, pud) * (1. - uSnow);
        diffuseColor.rgb = mix(vec3(.05), diffuseColor.rgb, .25 + .75 * wr) * mix(1., .7, uWet); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.62, .68, .78), uSnow * .8);`,
      rough: 'roughnessFactor = mix(.72, .16, uWet * (1. - uSnow));', mask: 'wetA',
    }),
    // 땅: 풀밭과 흙, 가까이서 거친 결
    ground: inject(std({ roughness: 0.95 }), 'ground', {
      color: `vec2 gp = vWP.xz; float ga = NX(gp / 97.).r, gb = NX(gp / 17.3 + .37).r, gc = NX(gp / 3.1).g, gd = clamp(1. - length(vViewPosition) / 90., 0., 1.);
        diffuseColor.rgb *= (.45 + .5 * ga + .55 * gb) * (1. + (gc - .5) * .8 * (.3 + gd)); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.4, 1.08, .7), smoothstep(.4, .8, NX(gp / 41. + .6).r) * .5 * (1. - uSnow));` + SNOWCAP,
      bump: BUMP('.05', '(NX(vWP.xz / 3.1).g * .5 + NX(vWP.xz / 7.).r) * clamp(1. - length(vViewPosition) / 60., 0., 1.)'), emi: SPARK,
    }),
    // 보도블록
    walk: inject(std({ roughness: 0.88 }), 'walk', {
      color: `vec2 gp = vWP.xz; float gb = NX(gp / 17.3 + .37).r, gd = clamp(1. - length(vViewPosition) / 60., 0., 1.); vec2 cl = gp / vec2(.6, .3); cl.x += .5 * mod(floor(cl.y), 2.); vec2 sl = abs(fract(cl) - .5); float jn = max(smoothstep(.46, .49, sl.x), smoothstep(.42, .47, sl.y)) * gd;
        diffuseColor.rgb *= (.72 + .5 * gb) * (1. - .35 * jn) * mix(1., .86 + .28 * h21(floor(cl)), gd) * mix(1., .68, uWet); float wetA = uWet * smoothstep(.5, .7, gb) * .6 * (1. - uSnow);` + SNOWCAP,
      rough: 'roughnessFactor = mix(.88, .3, uWet * (1. - uSnow));', emi: SPARK, mask: 'wetA',
    }),
    // 벽·기둥: 얼룩과 빗물 자국, 아래쪽 검댕
    solid: inject(std({ roughness: 0.86 }), 'solid', {
      color: `float wl = step(abs(vWN.y), .6); vec2 cw = vec2(vWP.x + vWP.z, vWP.x - vWP.z); float ca = NX(cw / 23.).r, cb = NX(cw / 5.1 + vWP.y / 4.).r, cs = NX(vec2(cw.x / 2.7, vWP.y / 19.)).r, cg = NX(vec2(cw.x + vWP.y, cw.y - vWP.y) / 1.3).g;
        diffuseColor.rgb *= (.66 + .28 * ca + .32 * cb) * (1. + (cg - .5) * .18) * (1. - .26 * smoothstep(.5, .8, cs) * wl) * mix(1., .7 + .3 * smoothstep(0., 2.2, vWP.y), wl);` + SNOWCAP,
      rough: 'roughnessFactor = .8 + .15 * cb;', emi: SPARK,
    }),
    // 터널 벽: 타일과 검댕
    tile: inject(std({ roughness: 0.4 }), 'tile', {
      color: `vec2 tl = vec2(vWP.z, vWP.y) / vec2(.6, .3), tf = abs(fract(tl) - .5), tw = fwidth(tl); float gt = max(smoothstep(.47 - tw.x, .5 - tw.x * .5, tf.x), smoothstep(.45 - tw.y, .5 - tw.y * .5, tf.y)) * clamp(1. - max(tw.x, tw.y) * 2., 0., 1.); float tn = NX(vec2(vWP.z / 31., vWP.y / 11.)).r;
        diffuseColor.rgb *= (.84 + .2 * h21(floor(tl))) * (1. - .45 * gt) * (.5 + .5 * smoothstep(0., 1.4, vWP.y + (tn - .5) * 1.4)) * (.75 + .45 * tn);`,
      rough: 'roughnessFactor = .32 + .3 * tn;',
    }),
    // 유리창: 하늘이 비친다
    glass: inject(std({ roughness: 0.08, metalness: 0.55 }), 'glass', {}),
    // 차 도장: 반들반들하고 비가 오면 물방울이 맺힌다
    paint: inject(std({ roughness: 0.34, metalness: 0.12, envMapIntensity: 1.25 }), 'paint', { rough: 'roughnessFactor = mix(roughnessFactor, .16, uWet * .7);', color: SNOWCAP.replace('cap * .9', 'cap * .55') }),
    // 강물: 잔물결 + 하늘과 불빛 반사
    water: inject(std({ roughness: 0.07, metalness: 0.1 }), 'water', {
      bump: `{ float wf = clamp(1. - length(vViewPosition) / 500., .06, 1.); vec2 w1 = NX(vWP.xz / 23. + uT * vec2(.011, .007)).rg - .5, w2 = NX(vWP.zx / 7.1 - uT * vec2(.017, .02)).rg - .5; normal = normalize((viewMatrix * vec4(normalize(vec3((w1.x + w2.x * .6) * .3 * wf, 1., (w1.y * .35 + w2.x * .5) * .3 * wf)), 0.)).xyz); }` + RIPPLE,
      mask: '.9',
    }),
    glow: new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }),
    sign: new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }),
    // 가게 안: 진열대, 천장등, 손님 그림자를 계산으로 그린다
    shop: (() => { const m = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }); m.onBeforeCompile = sh => {
      sh.vertexShader = 'attribute vec2 aR; varying vec2 vR;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vR = aR;');
      sh.fragmentShader = 'varying vec2 vR; float sh1(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        vec2 q = vec2(fract(vR.x), vR.y); float id = floor(vR.x), r = sh1(vec2(id, 3.)); vec3 c = diffuseColor.rgb * (.35 + .5 * q.y);
        vec2 g = vec2(q.x * 11., q.y * 6.), gi = floor(g), gf = fract(g); float item = step(.14, gf.x) * step(gf.x, .86) * step(gf.y, .35 + .5 * sh1(gi + id)); vec3 ic = .25 + .75 * vec3(sh1(gi + id + 1.), sh1(gi + id + 5.), sh1(gi + id + 9.));
        float shelf = step(q.y, .72) * step(.12, q.y) * step(.35, r); c = mix(c, ic * diffuseColor.rgb * .55, item * shelf); c *= 1. - .5 * shelf * step(.92, gf.y);
        c += diffuseColor.rgb * 1.3 * smoothstep(.03, .0, abs(q.y - .9)) * step(.12, q.x) * step(q.x, .88);
        for (int i = 0; i < 2; i++) { float x = .2 + .6 * sh1(vec2(id, 11. + float(i))); vec2 d = q - vec2(x, 0.); float body = step(abs(d.x), .075) * step(d.y, .52) + step(length((d - vec2(0., .6)) * vec2(1.35, 1.)), .075); if (sh1(vec2(id, 20. + float(i))) < .55) c = mix(c, vec3(.03, .028, .035), clamp(body, 0., 1.)); }
        vec2 fr = abs(q - .5); c *= 1. - .85 * max(step(.475, fr.x), step(.47, fr.y)); c *= 1. - .8 * step(abs(q.x - .5), .012); diffuseColor.rgb = c;`); }; m.customProgramCacheKey = () => 'mk-shop'; return m; })(),
    lamp: new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }),
    reflect: new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, fog: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, ...ADD }),
  };

  // ---------- 나무: 잎 뭉치 판을 둥글게 모아 공처럼 부드럽게 빛을 받게 한다 ----------
  const canvasTex = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.anisotropy = 4; return t; };
  function leafTexture(kind) {
    if (kind === 'leaf') return canvasTex(256, 256, g => {
      for (let k = 0; k < 330; k++) {
        const a = R() * 6.283, q = R() ** 0.62 * 112, r = 9 + R() * 7, v = 90 + (k / 330) * 110 + R() * 25 | 0;
        g.save(); g.translate(128 + Math.cos(a) * q, 128 + Math.sin(a) * q); g.rotate(R() * 6.283); g.fillStyle = `rgb(${v},${v},${v})`;
        g.beginPath(); g.moveTo(-r, 0); g.quadraticCurveTo(0, -r * 0.62, r, 0); g.quadraticCurveTo(0, r * 0.62, -r, 0); g.fill(); g.restore();
      }
    });
    if (kind === 'needle') return canvasTex(256, 256, g => {
      g.lineCap = 'round'; g.lineWidth = 2.1;
      for (let b = 0; b < 15; b++) { const a = (b / 14 - 0.5) * 1.5, len = 235 - Math.abs(a) * 60; for (let t = 0.06; t < 1; t += 0.022) { const x = 128 + Math.sin(a) * t * len, y = 6 + Math.cos(a) * t * len, v = 85 + t * 95 + R() * 45 | 0; g.strokeStyle = `rgb(${v},${v},${v})`; for (const sd of [-1, 1]) { const an = a + sd * (0.65 + R() * 0.35), l = 17 * (1 - t * 0.45); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.sin(an) * l, y + Math.cos(an) * l); g.stroke(); } } }
    });
    return canvasTex(128, 128, g => { for (let k = 0; k < 60; k++) { const x = 10 + R() * 108, h = 50 + R() * 70, b = (R() - 0.5) * 34, v = 100 + R() * 130 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.moveTo(x - 2.4, 128); g.quadraticCurveTo(x + b * 0.3, 128 - h * 0.6, x + b, 128 - h); g.quadraticCurveTo(x + b * 0.4 + 2, 128 - h * 0.5, x + 2.4, 128); g.fill(); } });
  }
  function cards(list) {
    const P = [], N = [], UV = [], C = [], I = [];
    for (const c of list) {
      const b = P.length / 3;
      c.p.forEach((p, i) => { P.push(...p); const n = c.n[i] || c.n[0], l = Math.hypot(...n) || 1, v = Array.isArray(c.c) ? c.c[i] : c.c; N.push(n[0] / l, n[1] / l, n[2] / l); C.push(v, v, v); });
      UV.push(0, 0, 1, 0, 1, 1, 0, 1); I.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(UV, 2)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); g.setIndex(I);
    return g;
  }
  function leafGeometry(kind) {
    const L = [];
    if (kind === 'leaf') { // 지름 1 공 자리
      const blobs = Array.from({ length: 7 }, (_, k) => { const a = k / 7 * 6.283 * 1.9 + R(), y = -0.2 + k / 6 * 0.44; return [Math.cos(a) * 0.23 * (1 - Math.abs(y)), y, Math.sin(a) * 0.23 * (1 - Math.abs(y)), 0.2 + R() * 0.07]; });
      for (let k = 0; k < 60; k++) {
        const B = blobs[k % 7]; let x, y, z, l;
        do { x = R() * 2 - 1; y = R() * 2 - 1; z = R() * 2 - 1; l = Math.hypot(x, y, z); } while (l > 1 || l < 0.35);
        x = B[0] + x / l * B[3]; y = B[1] + y / l * B[3] * 0.9; z = B[2] + z / l * B[3];
        const s = 0.14 + R() * 0.05, q = new T.Quaternion().setFromEuler(new T.Euler(R() * 6.28, R() * 6.28, R() * 6.28)), ax = new T.Vector3(s, 0, 0).applyQuaternion(q), ay = new T.Vector3(0, s, 0).applyQuaternion(q);
        const ps = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [x + ax.x * a + ay.x * b, y + ax.y * a + ay.y * b, z + ax.z * a + ay.z * b]);
        L.push({ p: ps, n: ps.map(p => [p[0], p[1] + 0.12, p[2]]), c: 0.5 + 0.5 * Math.min(1, Math.max(0, (y + 0.42) / 0.8)) + (R() - 0.5) * 0.16 });
      }
    } else if (kind === 'needle') { // 밑변 지름 1, 높이 1 고깔 자리
      for (let t = 0; t < 8; t++) { const f = t / 7, y = -0.46 + f * 0.86, r = 0.56 * (1 - f) + 0.07, m = t < 4 ? 6 : 5; for (let k = 0; k < m; k++) { const a = (k + (t % 2) * 0.5 + R() * 0.3) / m * 6.283, ca = Math.cos(a), sa = Math.sin(a), w = r * 0.62, y0 = y + 0.12, y1 = y - 0.06 - R() * 0.03, pt = (d, s, yy) => [ca * d - sa * s, yy, sa * d + ca * s]; L.push({ p: [pt(0.01, -w * 0.9, y0), pt(0.01, w * 0.9, y0), pt(r, w, y1), pt(r, -w, y1)], n: [[ca * 0.3, 0.9, sa * 0.3], [ca * 0.3, 0.9, sa * 0.3], [ca, 0.6, sa], [ca, 0.6, sa]], c: [0.35, 0.35, 0.75 + f * 0.3, 0.75 + f * 0.3] }); } }
    } else for (let k = 0; k < 3; k++) { const a = k / 3 * 3.1416 + 0.2, c = Math.cos(a) * 0.62, s = Math.sin(a) * 0.62; L.push({ p: [[-c, 0, -s], [c, 0, s], [c, 1, s], [-c, 1, -s]], n: [[0, 1, 0]], c: [0.4, 0.4, 1.05, 1.05] }); }
    return cards(L);
  }
  const plants = {};
  for (const kind of ['leaf', 'needle', 'tuft']) plants[kind] = {
    geometry: leafGeometry(kind),
    material: inject(new T.MeshStandardMaterial({ map: leafTexture(kind), alphaTest: 0.36, side: T.DoubleSide, vertexColors: true, roughness: 0.82 }), 'plant-' + kind, {
      vb: '#ifdef USE_INSTANCING\n transformed.xz += vec2(sin(uT * 1.7 + instanceMatrix[3].x), cos(uT * 1.3 + instanceMatrix[3].z)) * .014 * (position.y + .5) + sin(uT * 4.1 + position.x * 17. + instanceMatrix[3].z) * .005;\n#endif',
      color: 'diffuseColor.rgb *= 1.9; diffuseColor.rgb *= mix(vec3(.82, .9, .8), vec3(1.12, 1.06, .9), NX(vWP.xz / 31.).r); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.7, .76, .86), uSnow * smoothstep(-.1, .6, vWN.y) * .8);',
      normal: 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;', emi: 'totalEmissiveRadiance += diffuseColor.rgb * .05;',
    }),
  };
  const im = new T.Matrix4(), ic = new T.Color(), iq = new T.Quaternion(), iv = new T.Vector3(), is = new T.Vector3(), up = new T.Vector3(0, 1, 0);
  /** list: [x, y, z, 폭, 높이, [r,g,b], 돌림] */
  function plantMesh(kind, list) {
    const m = new T.InstancedMesh(plants[kind].geometry, plants[kind].material, list.length);
    list.forEach((p, i) => { im.compose(iv.set(p[0], p[1], p[2]), iq.setFromAxisAngle(up, p[6]), is.set(p[3], p[4], p[3])); m.setMatrixAt(i, im); m.setColorAt(i, ic.setRGB(lin(p[5][0]), lin(p[5][1]), lin(p[5][2]))); });
    m.computeBoundingSphere(); m.castShadow = kind !== 'tuft'; m.receiveShadow = true;
    return m;
  }

  // ---------- 화면 전체에 한 번 그리는 도구 ----------
  const NOI = `float hs(vec2 p){ p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
    float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hs(i), hs(i + vec2(1, 0)), f.x), mix(hs(i + vec2(0, 1)), hs(i + 1.), f.x), f.y); }
    float fb(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 6; i++) { s += a * vn(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3; a *= .5; } return s; }`;
  const fsC = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), fsQ = new T.Mesh(new T.PlaneGeometry(2, 2), null), fsS = new T.Scene();
  fsQ.frustumCulled = false; fsS.add(fsQ);
  const pass = (mat, rt) => { fsQ.material = mat; renderer.setRenderTarget(rt); renderer.render(fsS, fsC); };
  const fsM = (frag, uniforms, o) => new T.ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'varying vec2 vUv;\n' + frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false, fog: false, ...(o || {}) });

  // ---------- 하늘: 구름 무늬는 한 번만 구워 두고 색·해·별·달·구름 양은 그때그때 ----------
  const cloudRT = new T.WebGLRenderTarget(2048, 512, { depthBuffer: false, magFilter: T.LinearFilter, minFilter: T.LinearFilter, wrapS: T.RepeatWrapping, type: T.HalfFloatType });
  {
    const bake = fsM(NOI + `void main(){ float az = vUv.x * 6.28318, el = vUv.y * vUv.y * 1.5708; vec3 d = vec3(cos(el) * cos(az), sin(el), cos(el) * sin(az)); vec2 p = d.xz / (d.y + .16) * 1.15 + 4.2; vec2 w = vec2(fb(p * 1.3 + 3.1), fb(p * 1.3 + 9.7));
      float n = fb(p + w * .55), n2 = fb(p + w * .55 + vec2(.06, -.15)); gl_FragColor = vec4(n, n2, fb(p * vec2(.5, 2.4) + 20.), 1.); }`, {});
    pass(bake, cloudRT); renderer.setRenderTarget(null); bake.dispose();
  }
  const skyU = { uC: { value: cloudRT.texture }, uTop: { value: new T.Vector3() }, uHor: { value: new T.Vector3() }, uSun: { value: new T.Vector3() }, uS: { value: new T.Vector3(0, 1, 0) }, uNight: U.uNight, uCov: { value: 0.5 }, uStar: { value: 0 }, uT: U.uT, uDisc: { value: 1 } };
  const skyM = new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, depthTest: false, fog: false, toneMapped: false, uniforms: skyU,
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: NOI + `varying vec3 vD; uniform sampler2D uC; uniform vec3 uTop, uHor, uSun, uS; uniform float uNight, uCov, uStar, uT, uDisc;
      void main(){ vec3 d = normalize(vD); float h = clamp(d.y, 0., 1.), day = 1. - uNight, clr = smoothstep(.36, .5, uCov);
        vec3 c = mix(uHor, uTop, 1. - pow(1. - h, 3.4)); float s = max(dot(d, uS), 0.);
        c += uSun * day * clr * (pow(s, 6.) * .16 * (1. - h) + pow(s, 48.) * .3 + pow(s, 400.) * .7);
        c += vec3(.5, .24, .12) * uNight * pow(1. - h, 9.) * .1;
        vec4 k = d.y > 0. ? texture2D(uC, vec2(fract(atan(d.z, d.x) / 6.28318 + 1. + uT * .0006), sqrt(asin(clamp(d.y, 0., 1.)) / 1.5708))) : vec4(0.);
        float cl = smoothstep(uCov, uCov + .2, k.r) * smoothstep(.015, .2, h), l = clamp(.62 + (k.r - k.g) * 3.2 - (k.r - uCov) * .9, 0., 1.);
        if (uStar > .01 && d.y > 0.) { vec2 g = vec2(atan(d.z, d.x) * 90., asin(d.y) * 110.), i = floor(g); float r = hs(i + 5.); vec2 o = fract(g) - .5 - (vec2(hs(i + 1.7), hs(i + 8.3)) - .5) * .7; o.x *= cos(asin(d.y));
          c += uStar * (1. - cl) * vec3(.85, .92, 1.) * step(.93, r) * smoothstep(.09, 0., length(o)) * (.3 + 2.2 * pow(fract(r * 91.), 3.)) * (.7 + .3 * sin(uT * 2. + r * 400.)) * smoothstep(.02, .3, d.y);
          vec3 md = normalize(vec3(-.32, .3, -.9)); float m = dot(d, md); c += uStar * (1. - cl * .8) * (vec3(1., .96, .86) * smoothstep(.9993, .9995, m) * (1.4 + .5 * vn(d.xy * 90.)) + vec3(.3, .36, .5) * pow(max(m, 0.), 260.) * .3); }
        c += uSun * day * clr * uDisc * smoothstep(.9994, .9997, dot(d, uS)) * 9. * (1. - cl);
        vec3 lit = mix(uTop * .5 + uHor * .3, uHor * .75 + uSun * .3, l) * day + uNight * mix(uHor * .55, uHor * 1.5 + vec3(.02, .025, .04), l); lit += uSun * day * clr * pow(s, 12.) * (1. - cl * .6) * .5;
        c = mix(c, lit, cl * .85); c = mix(uHor, c, smoothstep(0., .03, h)); if (d.y < 0.) c = mix(uHor, uHor * .35, clamp(-d.y * 4., 0., 1.)); gl_FragColor = vec4(c, 1.); }`,
  });
  const sky = new T.Mesh(new T.SphereGeometry(700, 40, 20), skyM); sky.renderOrder = -10; sky.frustumCulled = false;
  // 차·유리·물에 비칠 하늘(환경 반사). 구역과 날씨마다 한 번만 굽는다
  const envs = new Map(), pm = new T.PMREMGenerator(renderer), envScene = new T.Scene(), envBall = new T.Mesh(new T.SphereGeometry(50, 40, 20), skyM);
  envScene.add(envBall);
  function environment(key, v) { // v: { top, hor, sun(색), dir, night, cov, star } (선형 색)
    if (envs.has(key)) return envs.get(key).texture;
    const keep = {}; for (const k in skyU) keep[k] = skyU[k].value; const night = U.uNight.value;
    Object.assign(skyU.uTop, { value: v.top }); Object.assign(skyU.uHor, { value: v.hor }); Object.assign(skyU.uSun, { value: v.sun }); Object.assign(skyU.uS, { value: v.dir }); skyU.uCov.value = v.cov; skyU.uStar.value = 0; skyU.uDisc.value = 0; U.uNight.value = v.night;
    const rt = pm.fromScene(envScene, 0.008);
    for (const k in keep) skyU[k].value = keep[k]; U.uNight.value = night; renderer.setRenderTarget(null);
    envs.set(key, rt); return rt.texture;
  }

  // ---------- 먼 도시 실루엣: 창문이 드문드문 켜진다 ----------
  const skylineM = new T.ShaderMaterial({
    side: T.DoubleSide, fog: false, depthWrite: false, toneMapped: false, uniforms: { uCol: { value: new T.Vector3() }, uNight: U.uNight },
    vertexShader: 'varying vec3 vP, vNo; void main(){ vP = position; vNo = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 vP, vNo; uniform vec3 uCol; uniform float uNight; float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      void main(){ vec2 w = vec2(vP.x * abs(vNo.z) + vP.z * abs(vNo.x), vP.y) / vec2(2.4, 3.1), f = fract(w), i = floor(w); float win = step(.28, f.x) * step(f.x, .72) * step(.3, f.y) * step(f.y, .75) * step(abs(vNo.y), .5) * step(2., vP.y), on = step(.72, h21(i + floor(vP.xz * .02)));
        gl_FragColor = vec4(uCol * (1. - .1 * abs(vNo.x)) + vec3(1., .66, .34) * win * on * mix(.1, .75, uNight), 1.); }`,
  });

  // 테두리에서는 vT가 1을 살짝 넘는다(MSAA). 음수를 거듭제곱하면 점이 깨지므로 0에서 막는다
  // ---------- 빛줄기: 전조등과 가로등. 안개·비·눈일수록 진하다 ----------
  const beamG = new T.CylinderGeometry(1, 0.06, 1, 24, 1, true); beamG.translate(0, 0.5, 0); beamG.rotateX(Math.PI / 2);
  const beamMat = () => new T.ShaderMaterial({
    side: T.DoubleSide, fog: false, toneMapped: false, uniforms: { c: { value: new T.Vector3() }, far: { value: 200 }, uN: U.uN, uT: U.uT }, ...ADD, blendSrc: T.OneFactor,
    vertexShader: `varying float vT; varying vec3 vP, vC, vW; void main(){ vT = position.z; vec4 p = vec4(position, 1.), c0 = vec4(0., 0., position.z, 1.);
      #ifdef USE_INSTANCING
      p = instanceMatrix * p; c0 = instanceMatrix * c0;
      #endif
      vW = p.xyz; p = modelViewMatrix * p; vP = p.xyz; vC = p.xyz - (modelViewMatrix * c0).xyz; gl_Position = projectionMatrix * p; }`,
    fragmentShader: `varying float vT; varying vec3 vP, vC, vW; uniform vec3 c; uniform float far, uT; uniform sampler2D uN; void main(){ float e = abs(dot(normalize(vC), normalize(vP))), a = pow(e, 2.2) * pow(max(1. - vT, 0.), 1.5) * smoothstep(0., .04, vT) * smoothstep(.5, 3., -vP.z) * (1. - smoothstep(far * .4, far, -vP.z));
      a *= .6 + .8 * texture2D(uN, vec2(vW.x + vW.z, vW.y * 1.4 - uT * .5) * .05).r; gl_FragColor = vec4(c * a, 1.); }`,
  });
  const LAMP_BEAMS = 40;
  const lampBeams = new T.InstancedMesh(beamG, beamMat(), LAMP_BEAMS); lampBeams.frustumCulled = false; lampBeams.renderOrder = 6; lampBeams.count = 0;
  const headBeam = new T.Mesh(beamG, beamMat()); headBeam.frustumCulled = false; headBeam.renderOrder = 6;

  // ---------- 비·눈: 세상에 붙어 있어 달리면 뒤로 흘러간다 ----------
  function fall(snow) {
    const N = snow ? 1800 : 1500, S = snow ? 40 : 36, p = [], e = [];
    for (let i = 0; i < N; i++) { const a = [R() * S, R() * S, R() * S]; p.push(...a); e.push(0); if (!snow) { p.push(...a); e.push(1); } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('e', new T.Float32BufferAttribute(e, 1));
    const u = { o: { value: new T.Vector3() }, d: { value: new T.Vector3(0, -0.4, 0) }, c: { value: snow ? V3(226, 234, 250) : V3(170, 190, 224) }, uT: U.uT, al: { value: 0 }, px: { value: 600 } };
    const m = new T.ShaderMaterial({ fog: false, toneMapped: false, uniforms: u, ...MIX,
      vertexShader: `attribute float e; uniform vec3 o, d; uniform float uT, px; varying float vA; void main(){ vec3 p = position + o; ${snow ? 'p.x += sin(uT * 1.3 + position.y) * .5; p.z += cos(uT * 1.1 + position.x) * .5;' : ''} p = mod(p, ${S}.) - ${S / 2}.; float l = length(p); vA = smoothstep(.8, 3., l) * smoothstep(${S / 2}., ${S / 4}., l) ${snow ? '' : '* (1. - .8 * e)'};
        p -= d * e; vec4 q = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * q; ${snow ? 'gl_PointSize = clamp(px * (.035 + .05 * fract(position.x * 7.3)) / max(-q.z, .1), 1., px * .03);' : ''} }`,
      fragmentShader: `uniform vec3 c; uniform float al; varying float vA; void main(){ float a = vA * al; ${snow ? 'a *= smoothstep(.5, .12, length(gl_PointCoord - .5));' : ''} gl_FragColor = vec4(c, a); }` });
    const o = new (snow ? T.Points : T.LineSegments)(g, m); o.frustumCulled = false; o.renderOrder = 8;
    const last = new T.Vector3(), w = new T.Vector3(snow ? 1.2 : 1.5, snow ? -2.4 : -19, 0.6), v = new T.Vector3(); let had = false;
    o.userData.tick = (pos, dt, amount, rate) => {
      o.visible = amount > 0.03; u.al.value = amount * (snow ? 0.85 : 0.42); g.setDrawRange(0, Math.floor(N * rate) * (snow ? 1 : 2));
      if (had && dt > 0) {
        v.copy(pos).sub(last); if (v.length() > 6) v.set(0, 0, 0);
        for (const k of ['x', 'y', 'z']) u.o.value[k] = ((u.o.value[k] - v[k] + w[k] * dt) % S + S) % S;
        if (!snow) { v.divideScalar(dt); u.d.value.lerp(v.multiplyScalar(-1).add(w).multiplyScalar(0.024), Math.min(1, dt * 8)); }
      }
      had = true; last.copy(pos); o.position.copy(pos); u.px.value = P.h || 720;
    };
    return o;
  }
  const rain = fall(false), snow = fall(true);

  // ---------- 물보라·눈가루·연기 ----------
  const PN = 420, pt = { p: new Float32Array(PN * 3), c: new Float32Array(PN * 4), s: new Float32Array(PN), d: Array.from({ length: PN }, () => ({ t: 0 })), i: 0, live: 0 };
  const ptG = new T.BufferGeometry();
  ptG.setAttribute('position', new T.BufferAttribute(pt.p, 3)); ptG.setAttribute('aC', new T.BufferAttribute(pt.c, 4)); ptG.setAttribute('aS', new T.BufferAttribute(pt.s, 1));
  const puffs = new T.Points(ptG, new T.ShaderMaterial({ fog: false, toneMapped: false, uniforms: { uP: { value: 700 } }, ...MIX,
    vertexShader: 'attribute vec4 aC; attribute float aS; uniform float uP; varying vec4 vC; void main(){ vC = aC; vec4 m = modelViewMatrix * vec4(position, 1.); gl_PointSize = aC.a <= 0. ? 0. : clamp(aS * uP / max(-m.z, .5), 1., 200.); gl_Position = projectionMatrix * m; vC.a *= smoothstep(.8, 3.5, -m.z); }',
    fragmentShader: 'varying vec4 vC; void main(){ float a = smoothstep(.5, .1, length(gl_PointCoord - .5)) * vC.a; if (a < .003) discard; gl_FragColor = vec4(vC.rgb, a); }' }));
  puffs.frustumCulled = false; puffs.renderOrder = 7;
  function puff(x, y, z, vx, vy, vz, col, a, size, grow, life, grav = 0) {
    const i = pt.i = (pt.i + 1) % PN, q = pt.d[i];
    pt.p.set([x, y, z], i * 3); pt.c.set([col[0], col[1], col[2], 0], i * 4); pt.s[i] = size; Object.assign(q, { vx, vy, vz, a, grow, life, t: life, grav });
  }
  function movePuffs(dt) {
    let live = 0;
    for (let i = 0; i < PN; i++) {
      const q = pt.d[i]; if (q.t <= 0) continue; live++;
      q.t -= dt; const k = Math.max(0, q.t / q.life), drag = 1 - Math.min(1, dt * 1.6);
      q.vy -= q.grav * dt; pt.p[i * 3] += q.vx * dt; pt.p[i * 3 + 1] = Math.max(0.05, pt.p[i * 3 + 1] + q.vy * dt); pt.p[i * 3 + 2] += q.vz * dt;
      q.vx *= drag; q.vz *= drag; pt.s[i] += q.grow * dt; pt.c[i * 4 + 3] = q.a * k * Math.min(1, (1 - k) * 8 + 0.15);
    }
    puffs.visible = live > 0; if (live || pt.live) for (const k of ['position', 'aC', 'aS']) ptG.attributes[k].needsUpdate = true; pt.live = live;
  }
  function clearPuffs() { for (const q of pt.d) q.t = 0; pt.c.fill(0); pt.live = 1; for (let i = 0; i < TN; i++) trail.setMatrixAt(i, zero); trail.instanceMatrix.needsUpdate = true; }

  // ---------- 바퀴 자국: 눈길과 젖은 길에 앞차가 남긴다 ----------
  const TN = 2400, zero = new T.Matrix4().makeScale(0, 0, 0), trailG = new T.PlaneGeometry(1, 1); trailG.rotateX(-Math.PI / 2);
  const trail = new T.InstancedMesh(trailG, new T.ShaderMaterial({ toneMapped: false, fog: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -4, uniforms: { uSnow: U.uSnow, uFog: { value: new T.Vector3() }, far: { value: 200 } }, ...MIX,
    vertexShader: 'varying vec2 v; varying float d; void main(){ v = uv; vec4 p = modelViewMatrix * instanceMatrix * vec4(position, 1.); d = -p.z; gl_Position = projectionMatrix * p; }',
    fragmentShader: `varying vec2 v; varying float d; uniform float uSnow, far; uniform vec3 uFog; void main(){ float e = smoothstep(0., .2, v.x) * smoothstep(1., .8, v.x), tr = .62 + .38 * step(.5, fract(v.y * 5. + abs(v.x - .5) * 1.4)); gl_FragColor = vec4(mix(mix(vec3(.012), vec3(.2, .24, .32), uSnow), uFog, smoothstep(0., far, d)), e * tr * mix(.4, .75, uSnow) * smoothstep(far, far * .5, d)); }` }), TN);
  trail.frustumCulled = false; trail.renderOrder = 2; let ti = 0;
  function track(x, z, yaw, len, w = 0.22) { im.compose(iv.set(x, 0.03, z), iq.setFromAxisAngle(up, yaw), is.set(w, 1, len)); trail.setMatrixAt(ti, im); trail.instanceMatrix.addUpdateRange(ti * 16, 16); trail.instanceMatrix.needsUpdate = true; ti = (ti + 1) % TN; }
  for (let i = 0; i < TN; i++) trail.setMatrixAt(i, zero);

  // ---------- 후처리 ----------
  const half = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float') ? T.HalfFloatType : T.UnsignedByteType;
  const P = { w: 0, h: 0, ao: false, msaa: 0, rt: null, B: [], aoR: null, rfR: null, mir: null, q: QUALITY.high };
  const hf = (w, h, o) => new T.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type: half, depthBuffer: false, ...(o || {}) });
  const tv = () => ({ value: null }), t2 = () => ({ value: new T.Vector2() });
  const IGN = 'fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))))';
  // 화면 자리와 깊이로 카메라 기준 3차원 위치를 되살린다. pc는 화면을 위로 민 만큼의 보정
  const VZ = 'float Z(vec2 u){ float d = texture2D(dT, u).x; return n * f / (f - d * (f - n)); } vec3 Q(vec2 u){ return vec3((u * 2. - 1. + pc) * pj, -1.) * Z(u); } vec2 S(vec3 q){ return (q.xy / (-q.z) / pj - pc) * .5 + .5; }';
  const mDown = fsM(`uniform sampler2D a; uniform vec2 t; uniform float first, thr; vec3 G(vec2 o){ return min(texture2D(a, vUv + o * t).rgb, vec3(16.)); }
    void main(){ vec3 c = G(vec2(0.)) * 4. + G(vec2(-1., -1.)) + G(vec2(1., -1.)) + G(vec2(-1., 1.)) + G(vec2(1., 1.)); c /= 8.; if (first > .5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(thr, thr * 2.2, l); } gl_FragColor = vec4(c, 1.); }`, { a: tv(), t: t2(), first: { value: 0 }, thr: { value: 0.9 } });
  const mUp = fsM('uniform sampler2D a; uniform vec2 t; void main(){ vec3 c = vec3(0.); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) c += texture2D(a, vUv + vec2(x, y) * t).rgb * float((2 - abs(x)) * (2 - abs(y))); gl_FragColor = vec4(c / 16., 1.); }', { a: tv(), t: t2() }, { blending: T.AdditiveBlending, transparent: true });
  const mAO = fsM(`uniform sampler2D dT; uniform vec2 t, pj, pc; uniform float n, f; ${VZ} vec3 K(vec2 v){ return Q((floor(v / t) + .5) * t); }
    void main(){ vec3 p = K(vUv); if (-p.z > 80.) { gl_FragColor = vec4(1.); return; } vec2 q = t * 2.; vec3 px = K(vUv + vec2(q.x, 0.)) - p, mx = p - K(vUv - vec2(q.x, 0.)), py = K(vUv + vec2(0., q.y)) - p, my = p - K(vUv - vec2(0., q.y)); vec3 nn = normalize(cross(abs(px.z) < abs(mx.z) ? px : mx, abs(py.z) < abs(my.z) ? py : my));
      float a0 = ${IGN} * 6.28318, o = 0., R = 1.1; vec2 rs = R / (-p.z) / pj * .5; for (int i = 0; i < 10; i++) { float r = (float(i) + .6) / 10., a = a0 + float(i) * 2.39996; vec3 v = K(vUv + vec2(cos(a), sin(a)) * r * min(rs, vec2(.12))) - p; float l2 = dot(v, v); o += max(0., dot(v, nn) - .0035 * -p.z - .022) / (l2 + .06) * smoothstep(R * R * 2.2, 0., l2); }
      gl_FragColor = vec4(vec3(mix(clamp(1. - o * .2, 0., 1.), 1., smoothstep(40., 80., -p.z))), 1.); }`, { dT: tv(), t: t2(), pj: t2(), pc: t2(), n: { value: 0.3 }, f: { value: 900 } });
  const mRef = fsM(`uniform sampler2D a, dT; uniform vec2 t, pj, pc; uniform vec3 up; uniform float n, f; ${VZ}
    void main(){ gl_FragColor = vec4(0.); float k = clamp(1. - texture2D(a, vUv).a, 0., 1.); if (k < .05) return; vec3 p = Q(vUv); if (-p.z > 160.) return; float j = ${IGN};
      vec3 v = normalize(p), nn = normalize(up + (j - .5) * .03 * v), r = normalize(reflect(v, nn)); float c = clamp(dot(-v, nn), 0., 1.), F = .14 + .86 * pow(1. - c, 3.); if (r.z > .2) return;
      float s = .12 + j * .12, st = .16; for (int i = 0; i < 36; i++) { vec3 q = p + nn * .03 + r * s; if (q.z > -n) return; vec2 u = S(q); if (u.x < 0. || u.x > 1. || u.y < 0. || u.y > 1.) return;
        float dz = -q.z - Z(u); if (dz > 0. && dz < st * 1.6 + .35) { vec4 h = texture2D(a, u); if (h.a < .6) { s += st; st *= 1.16; continue; }
          vec2 e = smoothstep(vec2(0.), vec2(.08), u) * smoothstep(vec2(0.), vec2(.08), 1. - u); float A = k * F * e.x * e.y * smoothstep(160., 80., -p.z) * smoothstep(90., 35., s); gl_FragColor = vec4(min(h.rgb, vec3(6.)) * A, A); return; }
        s += st; st *= 1.16; } }`, { a: tv(), dT: tv(), t: t2(), pj: t2(), pc: t2(), up: { value: new T.Vector3(0, 1, 0) }, n: { value: 0.3 }, f: { value: 900 } });
  const MB = 6, m4s = () => ({ value: Array.from({ length: MB }, () => new T.Matrix4()) });
  const mFin = fsM(`uniform sampler2D a, b, o, dT, rf; uniform vec2 t, ot, rt2, pj, pc; uniform float exp0, blm, aoK, vig, sat, mbK, mbR, rfK, n, f; uniform vec3 tint; uniform mat4 mA, mB, cI[${MB}], cB[${MB}]; uniform vec3 cS[${MB}]; uniform int cN; ${VZ}
    bool inC(vec4 p, int i){ vec3 q = abs((cI[i] * p).xyz - vec3(0., cS[i].y, 0.)); return q.x < cS[i].x && q.y < cS[i].y && q.z < cS[i].z; }
    vec3 blur(vec2 u){ vec3 c0 = texture2D(a, u).rgb;
      if (mbK > 0.) { vec4 p = vec4(Q(u), 1.), A = mA * p, B = mB * p; for (int i = 0; i < ${MB}; i++) { if (i >= cN) break; if (inC(p, i)) { B = cB[i] * p; break; } }
        if (B.w < .05 || A.w < .05) return c0; vec2 v = (A.xy / A.w - B.xy / B.w) * .5 * mbK; float l = length(v * vec2(1., t.x / t.y)); if (l < t.x * .8) return c0; v *= min(1., .045 / l); float j = ${IGN} - .5, w = 1.; vec3 s = c0;
        for (int i = 0; i < 9; i++) { vec2 q = u + v * ((float(i) + .5 + j) / 9. - .5); if (q.x < 0. || q.x > 1. || q.y < 0. || q.y > 1.) continue; s += min(texture2D(a, q).rgb, vec3(16.)); w += 1.; } return s / w; }
      if (mbR > 0.) { vec2 d = u - vec2(.5, .58); float k = smoothstep(.24, .62, length(d)) * mbR; if (k > .002) { vec3 s = c0; for (int i = 1; i < 6; i++) s += texture2D(a, u - d * k * float(i) / 5.).rgb; return s / 6.; } } return c0; }
    vec3 aces(vec3 c){ const mat3 A = mat3(.59719, .07600, .02840, .35458, .90834, .13383, .04823, .01566, .83777), B = mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602); c = A * c; c = (c * (c + .0245786) - .000090537) / (c * (.983729 * c + .4329510) + .238081); return clamp(B * c, 0., 1.); }
    void main(){ vec3 c = blur(vUv);
      if (aoK > 0.) { float q = 0.; for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) q += texture2D(o, vUv + (vec2(x, y) - 1.5) * ot).r; float l = dot(c, vec3(.3, .59, .11)); c *= mix(1., q / 16., aoK * (1. - smoothstep(.8, 2., l))); }
      if (rfK > 0.) { vec4 r = vec4(0.); float w = 0.; for (int y = -4; y <= 4; y++) { float g = exp(-float(y * y) * .11); r += (texture2D(rf, vUv + vec2(.5, float(y) * 1.7) * rt2) + texture2D(rf, vUv + vec2(-.5, float(y) * 1.7) * rt2)) * g; w += g * 2.; } r /= w; c = c * (1. - r.a * .6) + r.rgb * rfK; }
      c += texture2D(b, vUv).rgb * blm; c *= exp0 / .6 * tint; c = aces(c); float L = dot(c, vec3(.2126, .7152, .0722)); c = mix(vec3(L), c, sat); vec2 q = vUv - .5; c *= 1. - vig * smoothstep(.18, .62, dot(q, q) * 1.35);
      c = mix(c * 12.92, 1.055 * pow(max(c, vec3(.0031308)), vec3(1. / 2.4)) - .055, step(.0031308, c)); c += (${IGN} - .5) / 255.; gl_FragColor = vec4(c, 1.); }`, {
    a: tv(), b: tv(), o: tv(), dT: tv(), rf: tv(), t: t2(), ot: t2(), rt2: t2(), pj: t2(), pc: t2(), exp0: { value: 0.82 }, blm: { value: 0.12 }, aoK: { value: 0 }, vig: { value: 0.28 }, sat: { value: 1.12 }, tint: { value: new T.Vector3(1, 1, 1) },
    mbK: { value: 0 }, mbR: { value: 0 }, rfK: { value: 0 }, n: { value: 0.3 }, f: { value: 900 }, mA: { value: new T.Matrix4() }, mB: { value: new T.Matrix4() }, cI: m4s(), cB: m4s(), cS: { value: Array.from({ length: MB }, () => new T.Vector3()) }, cN: { value: 0 } });
  // 뒷거울: 작은 화면에 뒤쪽을 그려 손잡이 거울에 비춘다
  const mirrorCam = new T.PerspectiveCamera(38, 1.6, 0.5, 900), mirrorM = side => new T.ShaderMaterial({ side: T.DoubleSide, depthTest: false, depthWrite: false, transparent: true, fog: false, toneMapped: false,
    uniforms: { a: { value: null }, on: { value: 0 }, flat0: { value: new T.Vector3(0.2, 0.2, 0.25) }, exp0: { value: 0.8 } }, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec2 v; uniform sampler2D a; uniform float on, exp0; uniform vec3 flat0; void main(){ vec3 c = flat0; if (on > .5) { c = texture2D(a, vec2(${side < 0 ? '.5 + .5 * (1. - v.x)' : '.5 * (1. - v.x)'}, 1. - v.y)).rgb * exp0 * 1.3; c = pow(c / (c + .75) * 1.25, vec3(1. / 2.2)); } gl_FragColor = vec4(c, 1.); }` });
  function free() { for (const r of [P.rt, P.aoR, P.rfR, P.mir, ...P.B]) if (r) { if (r.depthTexture) r.depthTexture.dispose(); r.dispose(); } P.rt = P.aoR = P.rfR = P.mir = null; P.B = []; P.w = 0; }
  function size(w, h, q) {
    if (P.rt && P.w === w && P.h === h && P.q === q) return;
    free(); Object.assign(P, { w, h, q, ao: q.ao });
    const dt = q.ao ? new T.DepthTexture(w, h, T.UnsignedIntType) : null;
    P.rt = hf(w, h, { depthBuffer: true, samples: q.msaa, ...(dt ? { depthTexture: dt } : {}) });
    for (let i = 0, bw = w >> 1, bh = h >> 1; i < 6 && bh > 6; i++, bw >>= 1, bh >>= 1) P.B.push(hf(bw, bh));
    if (q.ao) { P.aoR = new T.WebGLRenderTarget(w >> 1, h >> 1, { depthBuffer: false }); P.rfR = hf(w >> 1, h >> 1); }
    if (q.mirror) P.mir = hf(q.mirror === 1 ? 640 : 384, q.mirror === 1 ? 400 : 240, { depthBuffer: true });
  }
  // 속도 번짐 재료: 흔들림을 뺀 카메라와 차들의 지난 자리. 화면이 1초에 몇 장이든 번지는 길이가 같다
  const MV = { on: false, k: 0, v: 0, has: false, V0: new T.Matrix4(), V1: new T.Matrix4(), cars: [], n: 0, f: 0 }, _a = new T.Matrix4(), _b = new T.Matrix4(), _c = new T.Matrix4(), _p = new T.Vector3(), _q = new T.Vector3();
  function motion(view, cars, dt, v, on) {
    MV.v = v; if (!on || !(dt > 1e-4)) { MV.on = false; if (!on) MV.has = false; return; }
    const cut = !MV.has || _p.setFromMatrixPosition(view).distanceTo(_q.setFromMatrixPosition(MV.V1)) > 6;
    MV.V0.copy(cut ? view : MV.V1); MV.V1.copy(view); MV.has = true; MV.k = Math.min(5, 1 / 60 / dt); MV.n = 0;
    for (const m of cars) {
      m.updateWorldMatrix(true, false); const u = m.userData;
      if (!u.mv1) { u.mv1 = m.matrixWorld.clone(); u.mv0 = u.mv1.clone(); }
      if (cut || u.mvF !== MV.f || _p.setFromMatrixPosition(m.matrixWorld).distanceTo(_q.setFromMatrixPosition(u.mv1)) > 6) u.mv0.copy(m.matrixWorld); else u.mv0.copy(u.mv1);
      u.mv1.copy(m.matrixWorld); u.mvF = MV.f + 1; if (MV.n < MB) MV.cars[MV.n++] = m;
    }
    MV.f++; MV.on = !cut;
  }
  function setMotion(cam) {
    const f = mFin.uniforms, on = MV.on && P.ao; f.mbK.value = on ? MV.k : 0; f.mbR.value = MV.on && !P.ao ? Math.min(0.05, Math.max(0, MV.v - 12) * 0.0016) : 0; if (!on) return;
    _a.copy(MV.V1).invert().multiply(cam.matrixWorld); f.mA.value.multiplyMatrices(cam.projectionMatrix, _a);
    _b.copy(MV.V0).invert(); _a.copy(_b).multiply(cam.matrixWorld); f.mB.value.multiplyMatrices(cam.projectionMatrix, _a); f.cN.value = MV.n;
    for (let i = 0; i < MV.n; i++) { const m = MV.cars[i], s = m.userData.size || [1, 0.9, 2.4]; _a.copy(m.matrixWorld).invert().multiply(cam.matrixWorld); f.cI.value[i].copy(_a); f.cB.value[i].copy(_b).multiply(m.userData.mv0).multiply(_a).premultiply(cam.projectionMatrix); f.cS.value[i].set(s[0], s[1], s[2]); }
  }
  const look = { exp: 0.82, bloom: 0.12, wet: 0, mirror: false, warm: new T.Vector3(1, 1, 1) };
  let frame = 0;
  function render(scene, cam) {
    frame++;
    const px = (u, r) => u.value.set(1 / r.width, 1 / r.height), lens = u => { const e = cam.projectionMatrix.elements; u.pj.value.set(1 / e[0], 1 / e[5]); u.pc.value.set(e[8], e[9]); u.n.value = cam.near; u.f.value = cam.far; };
    renderer.autoClear = true; puffs.material.uniforms.uP.value = P.h * cam.projectionMatrix.elements[5] / 2;
    renderer.shadowMap.needsUpdate = true;
    renderer.setRenderTarget(P.rt); renderer.render(scene, cam); renderer.shadowMap.needsUpdate = false;
    const calls = renderer.info.render.calls, triangles = renderer.info.render.triangles;
    if (P.mir && look.mirror && frame % P.q.mirror === 0) {
      cam.getWorldPosition(mirrorCam.position); cam.getWorldQuaternion(mirrorCam.quaternion); mirrorCam.rotation.setFromQuaternion(mirrorCam.quaternion, 'YXZ'); mirrorCam.rotation.set(-0.06, mirrorCam.rotation.y + Math.PI, 0); mirrorCam.updateMatrixWorld();
      renderer.setRenderTarget(P.mir); renderer.render(scene, mirrorCam);
    }
    renderer.autoClear = false;
    let src = P.rt;
    P.B.forEach((r, i) => { const u = mDown.uniforms; u.a.value = src.texture; px(u.t, src); u.first.value = i ? 0 : 1; pass(mDown, r); src = r; });
    for (let i = P.B.length - 1; i > 0; i--) { mUp.uniforms.a.value = P.B[i].texture; px(mUp.uniforms.t, P.B[i]); pass(mUp, P.B[i - 1]); }
    const f = mFin.uniforms; lens(f); px(f.t, P.rt); f.rfK.value = 0; f.aoK.value = 0;
    if (P.ao) {
      const dT = P.rt.depthTexture, u = mAO.uniforms; u.dT.value = f.dT.value = dT; px(u.t, P.rt); lens(u); pass(mAO, P.aoR); f.o.value = P.aoR.texture; px(f.ot, P.aoR); f.aoK.value = 0.9;
      if (look.wet > 0.04) { const v = mRef.uniforms; v.a.value = P.rt.texture; v.dT.value = dT; px(v.t, P.rt); lens(v); v.up.value.set(0, 1, 0).transformDirection(cam.matrixWorldInverse); pass(mRef, P.rfR); f.rf.value = P.rfR.texture; px(f.rt2, P.rfR); f.rfK.value = 1; }
    }
    setMotion(cam);
    f.a.value = P.rt.texture; f.b.value = P.B[0].texture; f.exp0.value = look.exp; f.blm.value = look.bloom; f.tint.value.copy(look.warm);
    pass(mFin, null); renderer.autoClear = false;
    renderer.info.render.calls = calls; renderer.info.render.triangles = triangles;
  }
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  return { U, mats, ADD, MIX, plantMesh, plants, sky, skyU, skylineM, environment, lampBeams, headBeam, LAMP_BEAMS, rain, snow, puffs, puff, movePuffs, clearPuffs, trail, track, mirrorM, size, motion, render, look, post: P };
}

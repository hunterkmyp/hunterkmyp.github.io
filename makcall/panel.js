// 픽셀 글자판: Unifont 비트맵을 RGBA 버퍼에 직접 그려 화면 텍스처(texture)로 쓴다.
export class Panel {
  constructor(THREE, font, w, h) {
    this.font = font; this.w = w; this.h = h;
    this.data = new Uint8Array(w * h * 4);
    this.tex = new THREE.DataTexture(this.data, w, h, THREE.RGBAFormat);
    this.tex.magFilter = THREE.NearestFilter; this.tex.minFilter = THREE.NearestFilter;
    this.tex.needsUpdate = true;
  }
  clear() { this.data.fill(0); }
  rect(x, y, w, h, c, a = 255) {
    x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
    for (let j = Math.max(0, y); j < Math.min(this.h, y + h); j++)
      for (let i = Math.max(0, x); i < Math.min(this.w, x + w); i++) {
        const p = (j * this.w + i) * 4;
        this.data[p] = c[0]; this.data[p + 1] = c[1]; this.data[p + 2] = c[2]; this.data[p + 3] = a;
      }
  }
  width(s, k = 1) { let w = 0; for (const ch of s) w += (this.font[ch] || this.font['?'])[0]; return w * k; }
  text(s, x, y, c, k = 1, align = 0, shadow = true) {
    s = String(s);
    const w = this.width(s, k);
    if (align === 1) x -= w / 2; else if (align === 2) x -= w;
    x = Math.round(x); y = Math.round(y);
    if (shadow) this.glyphs(s, x + 1, y + 1, [0, 0, 0], k);
    this.glyphs(s, x, y, c, k);
  }
  glyphs(s, x, y, c, k) {
    for (const ch of s) {
      const [gw, rows] = this.font[ch] || this.font['?'];
      for (let j = 0; j < 16; j++) {
        const bits = parseInt(rows.substr(j * gw / 4, gw / 4), 16);
        if (!bits) continue;
        for (let i = 0; i < gw; i++) if (bits & (1 << (gw - 1 - i))) this.rect(x + i * k, y + j * k, k, k, c);
      }
      x += gw * k;
    }
  }
  flush() { this.tex.needsUpdate = true; }
}

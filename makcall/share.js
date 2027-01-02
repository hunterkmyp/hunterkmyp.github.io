// 도전 결과를 그림 한 장으로 만들어 공유하거나 내려받는다. 서버로 보내지 않는다
const won = n => Math.round(n).toLocaleString('en-US') + '원';

export function drawDay(r, name) {
  const c = document.createElement('canvas'); c.width = c.height = 1080;
  const g = c.getContext('2d'), font = (px, w = 700) => `${w} ${px}px system-ui, "Malgun Gothic", "Apple SD Gothic Neo", sans-serif`;
  const sky = g.createLinearGradient(0, 0, 0, 1080); sky.addColorStop(0, '#0b0d22'); sky.addColorStop(0.62, '#3b2452'); sky.addColorStop(1, '#14162a'); g.fillStyle = sky; g.fillRect(0, 0, 1080, 1080);
  let seed = r.day; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let x = 0; x < 1080;) { const w = 60 + rnd() * 90, h = 120 + rnd() * 260; g.fillStyle = '#10122a'; g.fillRect(x, 800 - h, w, h); for (let y = 820 - h; y < 780; y += 34) for (let k = x + 12; k < x + w - 20; k += 28) if (rnd() < 0.4) { g.fillStyle = rnd() < 0.7 ? '#ffd98a' : '#8ad8ff'; g.globalAlpha = 0.6; g.fillRect(k, y, 12, 16); g.globalAlpha = 1; } x += w + 6; }
  g.fillStyle = '#1b1d30'; g.fillRect(0, 800, 1080, 280); g.fillStyle = '#ffe85a'; for (let x = 20; x < 1080; x += 150) g.fillRect(x, 832, 86, 8);
  g.fillStyle = 'rgba(8,9,22,.78)'; g.fillRect(70, 210, 940, 540);
  const T = (s, x, y, f, col, a = 'center') => { g.font = f; g.fillStyle = col; g.textAlign = a; g.fillText(s, x, y, 900); };
  T('막콜', 540, 150, font(110, 900), '#ffe85a');
  const d = String(r.day); T(`${d.slice(0, 4)}. ${+d.slice(4, 6)}. ${+d.slice(6)}.  오늘의 도전 ${r.min}분`, 540, 290, font(40), '#aab4e0');
  T(won(r.total), 540, 450, font(140, 900), '#ffe454'); T(`배달 ${r.count}건`, 540, 540, font(56), '#ffffff');
  T(r.all ? '역대 최고 기록!' : r.today ? '오늘 최고 기록!' : '1건 평균 ' + won(r.total / r.count), 540, 620, font(44), r.all || r.today ? '#ff7cc0' : '#82f0aa');
  T(name === '라이더' ? name : '라이더 ' + name, 540, 705, font(40, 500), '#d6dcf4');
  T('같은 콜, 같은 오토바이. 더 벌 수 있나요?', 540, 920, font(42), '#ffffff'); T('hunterkmyp.github.io/makcall', 540, 1000, font(38, 500), '#8ad8ff');
  return c;
}

let busy = false; // 두 번 눌러도 그림은 한 번만
/** 결과 안내 글을 돌려준다 */
export async function shareDay(r, name) {
  if (!r || !r.count || busy) return '';
  busy = true;
  try { return await make(r, name); } finally { setTimeout(() => { busy = false; }, 1000); }
}
async function make(r, name) {
  // 손가락을 뗀 뒤에야 공유 창을 열 수 있는 브라우저가 있어 잠깐 기다린다
  const up = navigator.userActivation && navigator.userActivation.isActive ? null : new Promise(ok => { addEventListener('pointerup', ok, { once: true }); setTimeout(ok, 700); });
  try {
    const canvas = drawDay(r, name), blob = await new Promise(ok => canvas.toBlob(ok, 'image/png')); if (!blob) return '그림을 만들지 못했어요';
    await up;
    const file = new File([blob], `막콜-도전-${r.day}-${r.min}분.png`, { type: 'image/png' });
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], text: `막콜 오늘의 도전 ${r.min}분: ${won(r.total)}, 배달 ${r.count}건\nhttps://hunterkmyp.github.io/makcall/` }); return '공유했어요'; }
      catch (e) { if (e && e.name === 'AbortError') return ''; /* 막히면 내려받기로 */ }
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    return '그림을 저장했어요';
  } catch (e) { return '그림을 만들지 못했어요'; }
}

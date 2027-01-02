// 온라인 순위(선택): Firebase REST API. firebase-config.js에 설정이 없으면 꺼져 있다.
// 이름 없는 로그인(익명)으로 한 기기에 기록 하나만 갖게 하고, 한 번 올린 기록은 고치지 않는다(하루 첫 판).
// 순위는 '오늘의 도전'만 받는다: 모두 기본 오토바이라 산 물건이나 고친 저장 파일로 유리해지지 않는다
export const COLLECTION = 'makcall_day';
export const MAX_PER_CALL = 60000; // 배달 1건으로 벌 수 있는 상한. 규칙 파일의 값과 같아야 한다
const TOKEN_KEY = 'makcall.rank.v1';

// 거친 별명: 사이에 낀 숫자·기호·띄어쓰기를 빼고 살핀다. 뜻이 다른 흔한 말(새끼고양이, 시발점)은 통과
const RUDE = [/[씨씹][발팔빨벌]/, /시[발팔빨](?!점|역)/, /[ㅅㅆ]ㅂ/, /병신|ㅂㅅ|ㅄ/, /지랄|ㅈㄹ/, /좆|좃|ㅈ같|존나|졸라/, /개(새|색|쌔)(?!벽|우)/, /새끼(?!고양|강아|손|발)/, /미친[놈년]/, /썅|쌍[놈년]/, /니[애에]미|느금마|엠창/, /창녀|걸레년|섹스|야동/, /보지(?!마)|자지(?!마)/, /한남충|김치녀|틀딱/, /f+u+c+k|sh[i1]t|b[i1]tch|n[i1]gg|cunt|asshole|porn|^sex$/i];
export const rude = v => { const s = String(v || ''), bare = s.replace(/[^A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ]/g, ''), latin = s.replace(/[^0-9A-Za-z]/g, ''); return RUDE.some(r => r.test(bare) || r.test(latin)); };
/** 쓸 수 없는 글자를 빼고, 거친 말이면 기본 이름으로 바꾼다(올릴 때와 보여 줄 때 모두) */
export const cleanName = v => { const s = String(v || '').replace(/[^0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ _.-]/g, '').trim().slice(0, 8); return !s || rude(s) ? '라이더' : s; };

export function createRanking(config, fetcher, store) {
  if (!config || typeof config.projectId !== 'string' || typeof config.apiKey !== 'string' || !config.projectId || !config.apiKey) return null;
  const root = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(config.projectId)}/databases/(default)/documents`;
  const key = `key=${encodeURIComponent(config.apiKey)}`;
  const call = async (url, method, body, token, type = 'application/json') => {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 9000);
    try {
      const headers = {}; if (body) headers['Content-Type'] = type; if (token) headers.Authorization = 'Bearer ' + token;
      const res = await fetcher(url, { method, headers, body: body ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined, signal: ctl.signal, credentials: 'omit', referrerPolicy: 'strict-origin-when-cross-origin' });
      if (res.status === 404 && method === 'GET') return null;
      if (!res.ok) throw new Error('순위 서버 응답 ' + res.status);
      return await res.json();
    } finally { clearTimeout(timer); }
  };
  let auth = null;
  async function login() { // 새로 고침 열쇠(refresh token)만 이 브라우저에 남긴다
    if (auth && auth.until > Date.now()) return auth;
    let saved = null; try { saved = store && store.getItem(TOKEN_KEY); } catch (e) { /* 저장소가 막혀도 동작 */ }
    let r = null;
    if (saved) try { const a = await call(`https://securetoken.googleapis.com/v1/token?${key}`, 'POST', 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(saved), null, 'application/x-www-form-urlencoded'); r = { uid: a.user_id, token: a.id_token, refresh: a.refresh_token }; } catch (e) { r = null; }
    if (!r) { const a = await call(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?${key}`, 'POST', { returnSecureToken: true }); r = { uid: a.localId, token: a.idToken, refresh: a.refreshToken }; }
    try { if (store) store.setItem(TOKEN_KEY, r.refresh); } catch (e) { /* 무시 */ }
    return (auth = { uid: r.uid, token: r.token, until: Date.now() + 50 * 60000 });
  }
  const num = f => Number((f && f.integerValue) || 0);
  let last = 0;
  return {
    /** 하루 첫 도전이 끝날 때 한 번만 */
    async submit(name, score, count, day, min) {
      score = Math.floor(score); count = Math.floor(count);
      if (!(count >= 1 && count <= 999 && score > 0 && score <= Math.min(1000000, count * MAX_PER_CALL))) return false;
      const wait = Math.max(0, last + 5000 - Date.now()); last = Date.now() + wait; if (wait) await new Promise(ok => setTimeout(ok, wait)); // 5초 간격: 버리지 말고 차례를 기다린다
      const me = await login(), url = `${root}/${COLLECTION}/${day}-${min}/s/${encodeURIComponent(me.uid)}`;
      const old = await call(`${url}?${key}`, 'GET', null, me.token);
      if (old) return false;
      await call(`${url}?currentDocument.exists=false&${key}`, 'PATCH', { fields: { name: { stringValue: cleanName(name) }, score: { integerValue: String(score) }, count: { integerValue: String(count) } } }, me.token);
      return true;
    },
    async top(day, min, limit = 10) {
      const rows = await call(`${root}/${COLLECTION}/${day}-${min}:runQuery?${key}`, 'POST', { structuredQuery: { from: [{ collectionId: 's' }], orderBy: [{ field: { fieldPath: 'score' }, direction: 'DESCENDING' }], limit: Math.min(20, limit) } });
      return (Array.isArray(rows) ? rows : []).filter(r => r.document).map(r => { const f = r.document.fields || {}; return { name: cleanName(f.name && f.name.stringValue), score: num(f.score), count: num(f.count) }; });
    },
  };
}

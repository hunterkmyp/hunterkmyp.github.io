// 온라인 순위(선택): Firebase Firestore REST API. firebase-config.js에 설정이 없으면 꺼져 있다.
export const COLLECTION = 'makcall_scores';

export function createRanking(config, fetcher) {
  if (!config || !config.projectId || !config.apiKey) return null;
  const root = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(config.projectId)}/databases/(default)/documents`;
  const key = `?key=${encodeURIComponent(config.apiKey)}`;
  const post = async (url, body) => {
    const res = await fetcher(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!res.ok) throw new Error('순위 서버 응답 ' + res.status);
    return res.json();
  };
  return {
    /** 근무 1번이 끝날 때 문서 1개만 쓴다(쓰기 횟수를 아낀다) */
    submit(name, score, count) {
      return post(`${root}/${COLLECTION}${key}`, {
        fields: {
          name: { stringValue: String(name || '라이더').slice(0, 8) },
          score: { integerValue: String(Math.floor(score)) },
          count: { integerValue: String(Math.floor(count)) },
        },
      });
    },
    async top(limit = 10) {
      const rows = await post(`${root}:runQuery${key}`, {
        structuredQuery: {
          from: [{ collectionId: COLLECTION }],
          orderBy: [{ field: { fieldPath: 'score' }, direction: 'DESCENDING' }],
          limit,
        },
      });
      return rows.filter(r => r.document).map(r => {
        const f = r.document.fields || {};
        return { name: String(f.name?.stringValue || '?').slice(0, 8), score: Number(f.score?.integerValue || 0), count: Number(f.count?.integerValue || 0) };
      });
    },
  };
}

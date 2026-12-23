// rank.js — 멜리스 문명 온라인 점수 순위 (Firestore REST). play.html 에서만 불러옴.
// 게임 묶음(melisrealm.js)은 인터넷에 접속하지 않으며, window.MELIS_RANK 가 있을 때만 순위 칸을 보여 줌.
(function () {
  "use strict";
  var BASE = "https://firestore.googleapis.com/v1/projects/melisrealm/databases/(default)/documents/rk/";
  function post(url, body) {
    var ctl = new AbortController();
    var timer = setTimeout(function () { ctl.abort(); }, 6000); // 6초 안에 답이 없으면 그만둠
    return fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: ctl.signal })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .finally(function () { clearTimeout(timer); });
  }
  window.MELIS_RANK = {
    // board: "standard" | "quick"
    top: function (board) {
      return post(BASE + board + ":runQuery", { structuredQuery: { from: [{ collectionId: "s" }], orderBy: [{ field: { fieldPath: "s" }, direction: "DESCENDING" }], limit: 10 } })
        .then(function (rows) {
          return rows.filter(function (x) { return x.document; }).map(function (x) {
            var f = x.document.fields || {};
            function str(k) { return f[k] ? String(f[k].stringValue || "") : ""; }
            function num(k) { return f[k] ? Number(f[k].integerValue || 0) : 0; }
            return { n: str("n"), s: num("s"), r: str("r"), w: str("w"), t: num("t") };
          });
        });
    },
    // rec: { n, s, r, w, t }
    submit: function (board, rec) {
      return post(BASE + board + "/s", { fields: {
        n: { stringValue: rec.n }, s: { integerValue: String(rec.s) }, r: { stringValue: rec.r },
        w: { stringValue: rec.w }, t: { integerValue: String(rec.t) } } });
    },
  };
})();

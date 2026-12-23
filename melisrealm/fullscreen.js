// 폰(터치 기기)에서는 전체화면으로. 브라우저는 손으로 누른 뒤에만 전체화면을 허락함.
(function () {
  "use strict";
  var touch = window.matchMedia && matchMedia("(pointer: coarse)").matches;
  if (!touch) return;
  var el = document.documentElement;
  var request = el.requestFullscreen || el.webkitRequestFullscreen; // requestFullscreen(전체화면 요청)
  var installed = matchMedia("(display-mode: fullscreen), (display-mode: standalone)").matches || navigator.standalone;
  var isFull = function () { return document.fullscreenElement || document.webkitFullscreenElement; };
  if (request) {
    var go = function () {
      if (isFull()) return;
      try { var p = request.call(el, { navigationUI: "hide" }); if (p && p.catch) p.catch(function () {}); } catch (e) { /* 거절되면 다음 누름에서 다시 */ }
    };
    // 빠져나가도 다음에 누를 때 다시 전체화면
    addEventListener("touchend", go, true);
    addEventListener("click", go, true);
  } else if (!installed) {
    // 아이폰 Safari 는 웹 화면의 전체화면을 지원하지 않음 → 홈 화면에 추가 안내
    addEventListener("load", function () {
      var tip = document.createElement("div");
      tip.style.cssText = "position:fixed;left:8px;right:8px;top:8px;z-index:9999;background:#2a2635;color:#f4eefb;border:1px solid #c9a14a;border-radius:8px;padding:10px 12px;font:14px/1.5 sans-serif";
      tip.textContent = "전체화면으로 하려면: 공유 단추 → '홈 화면에 추가' 를 누른 뒤 홈 화면 아이콘으로 여세요. (눌러서 닫기)";
      tip.onclick = function () { tip.remove(); };
      document.body.appendChild(tip);
    });
  }
})();

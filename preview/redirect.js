// 옛 주소(board/ 등)로 들어오면 한 문서 셸의 새 주소로 넘긴다. 예) board/ → ../#board , stock/#day → ../#stock/day
(function () {
  var page = document.body.getAttribute("data-to"), t = location.hash.slice(1);
  if (page) location.replace("../#" + page + (t ? "/" + t : ""));
})();

/* ביוטי – תמונות מוצר בגודל אחיד: חותך שוליים אחידים (לבנים/אפורים/שקופים) מסביב למוצר
   וממרכז אותו בריבוע. תמונה עם רקע מצולם נשארת כמו שהיא. הקובץ המקורי לא משתנה. */
(function () {
  var SEL = ".wc-img img, .ws-view-img img", cache = {};
  function trim(img) {
    var k = Math.min(1, 800 / Math.max(img.naturalWidth, img.naturalHeight));
    var w = Math.round(img.naturalWidth * k), h = Math.round(img.naturalHeight * k);
    if (!w || !h) return null;
    var c = document.createElement("canvas"); c.width = w; c.height = h;
    var g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
    var px = g.getImageData(0, 0, w, h).data;
    function at(x, y) { var i = (y * w + x) * 4; return [px[i], px[i + 1], px[i + 2]]; }
    function far(a, b, t) { return Math.abs(a[0] - b[0]) > t || Math.abs(a[1] - b[1]) > t || Math.abs(a[2] - b[2]) > t; }
    var bg = at(1, 1);
    if ([at(w - 2, 1), at(1, h - 2), at(w - 2, h - 2)].some(function (p) { return far(p, bg, 24); })) return null;   // אין רקע אחיד
    var x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) if (far(at(x, y), bg, 16)) {
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    var bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    if (x1 < 0 || bw < 8 || bh < 8) return null;
    var side = Math.round(Math.max(bw, bh) * 1.06), o = document.createElement("canvas"); o.width = o.height = side;
    var q = o.getContext("2d"); q.fillStyle = "rgb(" + bg.join(",") + ")"; q.fillRect(0, 0, side, side);
    q.drawImage(c, x0, y0, bw, bh, Math.round((side - bw) / 2), Math.round((side - bh) / 2), bw, bh);
    return o.toDataURL("image/jpeg", 0.92);
  }
  function fit(img) {
    if (img.dataset.fit) return;
    var key = img.getAttribute("src");
    img.dataset.fit = "1";
    if (!(key in cache)) { try { cache[key] = trim(img); } catch (e) { cache[key] = null; } }   // תמונה מאתר אחר – אי אפשר לחתוך
    if (cache[key]) img.src = cache[key];
  }
  document.addEventListener("load", function (e) { var t = e.target; if (t && t.matches && t.matches(SEL)) fit(t); }, true);
})();

/* ביוטי – אתר הסיטונאות.
   הלקוח העסקי בוחר מוצרים וכמויות, ממלא פרטי עסק ושולח הזמנה (בלי תשלום).
   בסיום: טופס הזמנה ב-PDF להורדה, ושליחה לחנות בוואטסאפ או במייל (מתוכנת המייל של הלקוח – בלי שירות חיצוני).
   שליחת מייל אוטומטית תתווסף כשהאתר יעבור לשרת שמריץ קוד (PHP וכד'). */
(function () {
  var S = BeautyStore, U = BeautyUtil, esc = U.esc;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var KEY_ORDER = "bw_order_v1", KEY_BIZ = "bw_biz_v1";
  var PDF_LIB = "https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js";
  var PAGE = 30;

  function read(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  var settings = S.getSettings();
  var all = [], state = { cat: "", subs: [], brands: [], q: "", stock: false, priced: false, sort: "reco", cols: read("bw_cols", 4), limit: PAGE };
  var order = read(KEY_ORDER, []);          // [{id, size, color, qty}]
  var biz = read(KEY_BIZ, {});              // פרטי העסק נשמרים להזמנה הבאה
  var step = "lines";                       // lines | form
  /* לקוח מחובר: פרטי העסק נלקחים מהחשבון, כדי שבעל האתר יקבל תמיד אותו שם */
  var LOCKED_FIELDS = ["business", "bizId", "contact", "phone", "email"];
  if (S.me) {
    if (biz.user !== S.me.username) biz = { user: S.me.username, address: S.me.address || "" };
    LOCKED_FIELDS.forEach(function (k) { biz[k] = S.me[k] || ""; });
    write(KEY_BIZ, biz);
  }

  function load() { all = S.getProducts().filter(function (p) { return !p.wholesaleHide; }); }
  function byId(id) { for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i]; return null; }
  function src(path) { return !path ? "" : /^(https?:|data:|\/)/.test(path) ? path : path; }
  function img(p) {
    return p.image ? '<img src="' + esc(src(p.image)) + '" alt="' + esc(p.brand + " " + p.name) + '" loading="lazy">'
      : '<div class="ph"><div><b>' + esc(p.brand) + "</b></div></div>";
  }
  function minOf(p) { return Math.max(1, Math.round(Number(p.wholesaleMin) || 1)); }
  function hasVariants(p) { return (p.sizes && p.sizes.length > 1) || (p.colors && p.colors.length > 0); }
  function waLink(text) { return "https://wa.me/" + U.waNumber(settings.whatsapp) + (text ? "?text=" + encodeURIComponent(text) : ""); }
  var toastT;
  function toast(m) { var t = $("#toast"); t.textContent = m; t.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove("show"); }, 2400); }

  /* ---------- filters ---------- */
  var CATS = S.CATEGORIES;
  function has(arr, v) { return arr.indexOf(v) > -1; }
  function toggle(arr, v) { var i = arr.indexOf(v); if (i > -1) arr.splice(i, 1); else arr.push(v); }
  function textOk(p) { var q = state.q.trim().toLowerCase(); return !q || (p.name + " " + (p.nameEn || "") + " " + p.brand + " " + (p.type || "") + " " + (p.kind || "") + " " + U.skus(p).join(" ")).toLowerCase().indexOf(q) > -1; }
  /* skip = פיצ'ר שמתעלמים ממנו (כדי לספור כמה מוצרים יש בכל אפשרות בסינון) */
  function matches(p, skip) {
    if (skip !== "cat" && state.cat && p.category !== state.cat) return false;
    if (skip !== "sub" && state.subs.length && !has(state.subs, p.type)) return false;
    if (skip !== "brand" && state.brands.length && !has(state.brands, p.brand)) return false;
    if (state.stock && !p.inStock) return false;
    if (state.priced && U.wholesaleFrom(p) === null) return false;
    return textOk(p);
  }
  function sorted(list) {
    var w = function (p) { var v = U.wholesaleFrom(p); return v === null ? Infinity : v; };
    var byName = function (a, b) { return a.brand.localeCompare(b.brand) || a.name.localeCompare(b.name); };
    var cmp = {
      reco: function (a, b) { return (U.wholesaleFrom(b) !== null) - (U.wholesaleFrom(a) !== null) || (b.inStock ? 1 : 0) - (a.inStock ? 1 : 0) || byName(a, b); },
      priceAsc: function (a, b) { return w(a) - w(b) || byName(a, b); },
      priceDesc: function (a, b) { var x = U.wholesaleFrom(a), y = U.wholesaleFrom(b); return (y === null ? -1 : y) - (x === null ? -1 : x) || byName(a, b); },
      name: function (a, b) { return a.name.localeCompare(b.name); },
      brand: byName
    }[state.sort] || byName;
    return list.slice().sort(cmp);
  }
  function visible() { return sorted(all.filter(function (p) { return matches(p); })); }
  function count(fn) { return all.filter(fn).length; }

  /* sidebar */
  function chk(kind, value, label, n, on) {
    return '<label class="wf-opt"><input type="checkbox" data-f="' + kind + '" value="' + esc(value) + '"' + (on ? " checked" : "") + '><span>' + esc(label) + '</span><small>' + n + "</small></label>";
  }
  function section(title, inner, open) { return '<details class="wf-g"' + (open ? " open" : "") + "><summary>" + title + "</summary><div class=\"wf-in\">" + inner + "</div></details>"; }
  function brandOpts() {
    var map = {}, q = ($("#fBrandQ") ? $("#fBrandQ").value : "").trim().toLowerCase();
    all.forEach(function (p) { if (matches(p, "brand")) map[p.brand] = (map[p.brand] || 0) + 1; });
    state.brands.forEach(function (b) { if (!map[b]) map[b] = 0; });
    return Object.keys(map).sort().filter(function (b) { return !q || b.toLowerCase().indexOf(q) > -1; }).map(function (b) { return chk("brand", b, b, map[b], has(state.brands, b)); }).join("") || '<p class="muted">לא נמצאו מותגים</p>';
  }
  function renderFilters() {
    var open = {}; $$("#fBody details").forEach(function (d) { open[d.dataset.k] = d.open; });
    var cats = '<label class="wf-opt"><input type="radio" name="fcat" data-f="cat" value=""' + (state.cat ? "" : " checked") + "><span>הכל</span><small>" + count(function (p) { return matches(p, "cat"); }) + "</small></label>" +
      Object.keys(CATS).map(function (c) {
        return '<label class="wf-opt"><input type="radio" name="fcat" data-f="cat" value="' + c + '"' + (state.cat === c ? " checked" : "") + "><span>" + CATS[c] + "</span><small>" + count(function (p) { return p.category === c && matches(p, "cat"); }) + "</small></label>";
      }).join("");
    var subs = "";
    Object.keys(CATS).forEach(function (c) {
      if (state.cat && state.cat !== c) return;
      S.groupsOf(c).forEach(function (g) {
        var rows = g.subs.map(function (t) { return [t, count(function (p) { return p.category === c && p.type === t && matches(p, "sub"); })]; })
          .filter(function (x) { return state.cat || x[1] || has(state.subs, x[0]); });
        if (!rows.length) return;
        subs += '<div class="wf-sub"><div class="wf-sub-h">' + (state.cat ? "" : CATS[c] + " · ") + esc(g.group) + "</div>" +
          rows.map(function (x) { return chk("sub", x[0], x[0], x[1], has(state.subs, x[0])); }).join("") + "</div>";
      });
    });
    var avail = '<label class="wf-opt"><input type="checkbox" data-f="stock"' + (state.stock ? " checked" : "") + "><span>במלאי בלבד</span></label>" +
      '<label class="wf-opt"><input type="checkbox" data-f="priced"' + (state.priced ? " checked" : "") + "><span>רק מוצרים עם מחיר סיטונאי</span></label>";
    var mk = function (k, t, inner, dflt) { return section(t, inner, k in open ? open[k] : dflt).replace("<details", '<details data-k="' + k + '"'); };
    $("#fBody").innerHTML = mk("cat", "קטגוריה", cats, true) + mk("sub", "סוג מוצר", subs || '<p class="muted">אין סוגים להצגה</p>', true) +
      mk("brand", "מותג", '<input type="search" class="wf-q" id="fBrandQ" placeholder="חיפוש מותג" aria-label="חיפוש מותג"><div class="wf-list" id="fBrandList">' + brandOpts() + "</div>", true) +
      mk("avail", "זמינות ומחיר", avail, true);
  }
  function activeFilters() {
    var out = [];
    if (state.cat) out.push(["cat", state.cat, CATS[state.cat]]);
    state.subs.forEach(function (t) { out.push(["sub", t, t]); });
    state.brands.forEach(function (b) { out.push(["brand", b, b]); });
    if (state.stock) out.push(["stock", "", "במלאי בלבד"]);
    if (state.priced) out.push(["priced", "", "עם מחיר סיטונאי"]);
    if (state.q.trim()) out.push(["q", "", "חיפוש: " + state.q.trim()]);
    return out;
  }
  function clearAll() { state.cat = ""; state.subs = []; state.brands = []; state.stock = false; state.priced = false; state.q = ""; $("#q").value = ""; state.limit = PAGE; }
  function renderTop() {
    var af = activeFilters();
    $("#chips").innerHTML = af.length ? af.map(function (f) { return '<button type="button" class="wchip" data-chip="' + f[0] + '" data-v="' + esc(f[1]) + '">' + esc(f[2]) + " <i aria-hidden=\"true\">✕</i></button>"; }).join("") +
      '<button type="button" class="btn-link" data-chip="all">ניקוי הכל</button>' : "";
    $("#fNum").textContent = af.length || ""; $("#fNum").hidden = !af.length;
    var title = state.subs.length === 1 ? state.subs[0] : state.cat ? CATS[state.cat] : "קטלוג סיטונאות";
    $("#title").textContent = title;
    var crumbs = ['<a href="#catalog" data-crumb="all">קטלוג סיטונאות</a>'];
    if (state.cat) crumbs.push('<a href="#catalog" data-crumb="cat">' + CATS[state.cat] + "</a>");
    if (state.subs.length === 1) crumbs.push("<span>" + esc(state.subs[0]) + "</span>");
    $("#crumbs").innerHTML = crumbs.join(" <i>›</i> ");
    $$(".wbar-dens button").forEach(function (b) { b.setAttribute("aria-pressed", String(Number(b.dataset.cols) === state.cols)); });
    $("#list").style.setProperty("--cols", state.cols);
  }

  /* פרטי המוצר: סוג, אריזה, גודל */
  function sizeText(p) { return (p.sizes || []).map(function (s) { return s.label; }).join(" / "); }
  function facts(p, extra) {
    var rows = [p.kind, p.pack, sizeText(p)].concat(extra || []).filter(Boolean);
    return rows.length ? '<div class="wc-facts">' + rows.map(function (v) { return "<div><bdi>" + esc(v) + "</bdi></div>"; }).join("") + "</div>" : "";
  }
  function nameEn(p) { return p.nameEn ? '<div class="wc-en" dir="ltr">' + esc(p.nameEn) + "</div>" : ""; }

  /* מק״ט מתחת למוצר: מק״ט יחיד מוצג כמו שאר הפרטים; יותר מאחד – מפנים ללחיצה על המוצר */
  function skuBlock(p) {
    var list = [];
    U.skuVariants(p).forEach(function (v) { if (v.sku && list.indexOf(v.sku) < 0) list.push(v.sku); });
    if (!list.length) return "";
    return '<div class="wc-facts wc-sku"><div>' + (list.length > 1 ? "מק״ט לפי גודל וגוון – לחצו על המוצר" : 'מק״ט <bdi dir="ltr">' + esc(list[0]) + "</bdi>") + "</div></div>";
  }

  /* cards */
  function inOrder(id) { return order.filter(function (l) { return l.id === id; }).reduce(function (a, l) { return a + l.qty; }, 0); }
  function renderList() {
    var list = visible(), shown = list.slice(0, state.limit);
    $("#count").textContent = list.length + " מוצרים";
    $("#fApply").textContent = "הצגת " + list.length + " מוצרים";
    $("#list").innerHTML = shown.map(function (p) {
      var w = U.wholesaleFrom(p), min = minOf(p), n = inOrder(p.id);
      var multi = (p.sizes || []).filter(function (s) { return s.wprice != null && s.wprice !== ""; }).length > 1;
      var sw = (p.colors || []).length ? '<div class="wc-sw" title="' + p.colors.length + ' גוונים">' + p.colors.slice(0, 6).map(function (c) { return '<i style="background:' + esc(c.hex) + '"></i>'; }).join("") +
        (p.colors.length > 6 ? "<em>+" + (p.colors.length - 6) + "</em>" : "") + "</div>" : "";
      return '<article class="wc' + (n ? " picked" : "") + (p.inStock ? "" : " out") + '">' +
        '<div class="wc-img" data-view="' + esc(p.id) + '">' + img(p) + (min > 1 ? '<span class="wc-badge">מינימום ' + min + "</span>" : "") + (n ? '<span class="wc-in">' + n + " בהזמנה</span>" : "") + "</div>" +
        '<div class="wc-body" data-view="' + esc(p.id) + '"><div class="wc-brand">' + esc(p.brand) + '</div><h3 class="wc-name"><button type="button">' + esc(p.name) + "</button></h3>" + nameEn(p) + facts(p) + skuBlock(p) + sw +
        '<div class="wc-price">' + (w === null ? '<span class="tbd">מחיר לפי הצעה</span>' : "<b>" + (multi ? "<small>החל מ-</small>" : "") + U.money(w) + "</b><small>סיטונאי ליח׳</small>") + "</div></div>" +
        '<div class="wc-buy">' + (!p.inStock ? '<span class="ws-oos">אזל מהמלאי</span>' : hasVariants(p) ?
          '<button class="btn btn-primary sm" data-var="' + esc(p.id) + '">בחירת ' + (p.colors && p.colors.length ? "גוונים" : "גדלים") + " וכמויות</button>" :
          '<div class="qty ws-qty"><button type="button" data-step="1" aria-label="הוספה">+</button>' +
          '<input type="number" inputmode="numeric" min="' + min + '" step="1" value="' + min + '" aria-label="כמות"><button type="button" data-step="-1" aria-label="הפחתה">−</button></div>' +
          '<button class="btn btn-primary sm" data-add="' + esc(p.id) + '">הוספה להזמנה</button>') + "</div></article>";
    }).join("");
    $("#more").hidden = list.length <= shown.length;
    $("#more").textContent = "הצגת עוד מוצרים (" + (list.length - shown.length) + ")";
    $("#empty").hidden = list.length > 0;
    if (!all.length) $("#empty").innerHTML = "הקטלוג בהכנה – המוצרים יתווספו בקרוב.";
  }
  function render() { renderFilters(); renderTop(); renderList(); }
  function refresh() { state.limit = PAGE; render(); }

  /* dropdown menus */
  function renderMega() {
    Object.keys(CATS).forEach(function (c) {
      var el = $("#mega-" + c); if (!el) return;
      var cols = S.groupsOf(c).map(function (g) {
        var subs = g.subs;
        return '<div class="wh-col"><a class="wh-col-h" href="#catalog" data-go="' + c + '">' + esc(g.group) + "</a>" +
          subs.map(function (t) { return '<a href="#catalog" data-go="' + c + '" data-s="' + esc(t) + '">' + esc(t) + "</a>"; }).join("") + "</div>";
      }).join("");
      el.innerHTML = '<div class="wrap wh-mega-in">' + cols + '<div class="wh-col wh-all"><a class="wh-all-a" href="#catalog" data-go="' + c + '">לכל ה' + CATS[c] + " ←</a></div></div>";
    });
  }
  function closeMega() {
    $$(".wh-item").forEach(function (n) { n.classList.add("shut"); });
    if (document.activeElement && document.activeElement.closest(".wh-item")) document.activeElement.blur();
  }

  /* ---------- order ---------- */
  function key(l) { return l.id + "|" + (l.size || "") + "|" + (l.color || ""); }
  function lines() { return order.map(function (l) { return { l: l, p: byId(l.id) }; }).filter(function (x) { return x.p; }); }
  function unit(x) { return U.wholesaleOf(x.p, x.l.size); }
  function totals() {
    var sum = 0, missing = 0, units = 0;
    lines().forEach(function (x) { var u = unit(x); units += x.l.qty; if (u === null) missing++; else sum += u * x.l.qty; });
    return { sum: sum, missing: missing, units: units, count: lines().length };
  }
  /* המחירים באתר הם לפני מע״מ; האחוז נקבע בהגדרות הניהול */
  function vatOf(sum) {
    var r = parseFloat(settings.vatRate); if (!(r >= 0 && r <= 100)) r = 18;
    var vat = Math.round(sum * r) / 100;
    return { rate: r, vat: vat, gross: Math.round((sum + vat) * 100) / 100 };
  }
  function save() { write(KEY_ORDER, order); renderBadge(); }
  function renderBadge() {
    var t = totals();
    $("#orderCount").textContent = t.units; $("#orderCount").hidden = !t.units;
    $("#orderSum").textContent = t.sum ? U.money(t.sum) : "";
    $("#obUnits").textContent = t.units; $("#obSum").textContent = t.sum ? " · " + U.money(t.sum) : "";
    $("#orderBar").hidden = !t.units;
  }
  function add(id, size, color, qty) {
    var p = byId(id); if (!p || qty < 1) return;
    var line = { id: id, size: size || "", color: color || "", qty: qty };
    var ex = order.filter(function (l) { return key(l) === key(line); })[0];
    if (ex) ex.qty += qty; else order.push(line);
    save(); renderList();
  }

  /* variants dialog – a quantity per size / shade */
  var varId = null;
  function variants(p) {
    var sizes = p.sizes && p.sizes.length ? p.sizes.map(function (s) { return s.label; }) : [""];
    var colors = p.colors && p.colors.length ? p.colors : [null];
    var out = [];
    sizes.forEach(function (s) { colors.forEach(function (c) { out.push({ size: s, color: c ? c.name : "", hex: c ? c.hex : "" }); }); });
    return out;
  }
  function openVariants(id) {
    var p = byId(id); if (!p) return; varId = id;
    var min = minOf(p), one = !hasVariants(p), from = U.wholesaleFrom(p);
    var rows = '<div class="ws-var-rows">' + variants(p).map(function (v, i) {
      var u = U.wholesaleOf(p, v.size), sku = U.skuOf(p, v.size, v.color);
      return '<label class="ws-var-row">' + (v.hex ? '<span class="sw" style="background:' + esc(v.hex) + '"></span>' : "") +
        '<span class="nm">' + esc([v.size, v.color].filter(Boolean).join(" · ") || "כמות") + (sku ? '<small class="ws-var-sku">מק״ט <bdi dir="ltr">' + esc(sku) + "</bdi></small>" : "") + "</span>" +
        '<span class="pr">' + (u === null ? "לפי הצעה" : U.money(u)) + "</span>" +
        '<input type="number" inputmode="numeric" min="0" step="1" placeholder="0"' + (one ? ' value="' + min + '"' : "") + ' data-v="' + i + '" aria-label="כמות"></label>';
    }).join("") + "</div>" +
      '<div class="ws-var-foot"><span id="varSum" class="muted"></span><button class="btn btn-primary" type="button" id="varAdd">הוספה להזמנה</button></div>';
    $("#varBody").innerHTML = '<div class="ws-view"><div class="ws-view-img">' + img(p) + '</div><div class="ws-view-info">' +
      '<div class="wc-brand">' + esc(p.brand) + '</div><h2 id="varTitle">' + esc(p.name) + "</h2>" + nameEn(p) +
      '<div class="ws-view-price">' + (from === null ? '<span class="tbd">מחיר לפי הצעה</span>' : "<b>" + U.money(from) + "</b><small>סיטונאי ליח׳</small>") + "</div>" +
      facts(p, [p.type]) + (p.desc ? '<p class="ws-view-desc">' + esc(p.desc) + "</p>" : "") +
      (min > 1 ? '<p class="ws-min">מינימום ' + min + " יח׳</p>" : "") +
      (p.inStock ? rows : '<p class="ws-oos">אזל מהמלאי</p>') + "</div></div>";
    $("#varModal").showModal();
    $("#varModal").scrollTop = 0;
  }
  $("#varModal").addEventListener("input", function () {
    var n = $$("#varBody input[data-v]").reduce(function (a, i) { return a + (Math.max(0, parseInt(i.value, 10) || 0)); }, 0);
    $("#varSum").textContent = n ? "סה״כ " + n + " יח׳" : "";
  });
  $("#varModal").addEventListener("click", function (e) {
    if (e.target === this || e.target.closest("[data-close-var]")) { this.close(); return; }
    if (!e.target.closest("#varAdd")) return;
    var p = byId(varId), vs = variants(p), min = minOf(p), added = 0, low = [], picks = [];
    $$("#varBody input[data-v]").forEach(function (inp) {
      var q = Math.max(0, parseInt(inp.value, 10) || 0); inp.classList.remove("low"); if (!q) return;
      var v = vs[inp.dataset.v];
      if (q < min) { low.push([v.size, v.color].filter(Boolean).join(" · ") || "יחידה"); inp.classList.add("low"); return; }
      picks.push([v, q]);
    });
    if (low.length) { toast("מינימום " + min + " יח׳ – לתקן: " + low.join(", ")); return; }
    if (!picks.length) { toast("לא נבחרה כמות"); return; }
    picks.forEach(function (x) { add(p.id, x[0].size, x[0].color, x[1]); added += x[1]; });
    this.close(); toast("✓ נוספו " + added + " יח׳ להזמנה");
  });

  /* drawer */
  function renderDrawer() {
    var ls = lines(), t = totals();
    if (!ls.length) {
      step = "lines";
      $("#lines").innerHTML = '<div class="cart-empty"><b>ההזמנה ריקה</b>בוחרים מוצרים וכמויות מהקטלוג</div>';
      $("#checkout").innerHTML = '<button class="btn btn-primary" style="width:100%" data-close-order>לקטלוג</button>';
      return;
    }
    $("#lines").innerHTML = '<table class="ws-table"><thead><tr><th>מוצר</th><th>כמות</th><th>סה״כ</th><th></th></tr></thead><tbody>' + ls.map(function (x, i) {
      var u = unit(x), opt = [x.l.size, x.l.color].filter(Boolean).join(" · ");
      return "<tr><td><b>" + esc(x.p.name) + '</b><div class="muted">' + esc(x.p.brand) + (opt ? " · " + esc(opt) : "") + (U.skuOf(x.p, x.l.size, x.l.color) ? ' · מק״ט <bdi dir="ltr">' + esc(U.skuOf(x.p, x.l.size, x.l.color)) + "</bdi>" : "") + " · " + (u === null ? "מחיר לפי הצעה" : U.money(u) + " ליח׳") + "</div></td>" +
        '<td><input class="ws-lq" type="number" inputmode="numeric" min="' + minOf(x.p) + '" step="1" value="' + x.l.qty + '" data-i="' + i + '" aria-label="כמות"></td>' +
        "<td>" + (u === null ? "–" : U.money(u * x.l.qty)) + '</td><td><button class="line-del" data-del="' + i + '" aria-label="הסרה">✕</button></td></tr>';
    }).join("") + "</tbody></table>";
    var v = vatOf(t.sum);
    var sumHtml = (t.sum ? '<div class="totals-sub"><span>סה״כ לפני מע״מ</span><span>' + U.money(t.sum) + "</span></div>" +
        '<div class="totals-sub"><span>מע״מ ' + v.rate + "%</span><span>" + U.money(v.vat) + "</span></div>" : "") +
      '<div class="totals"><span>' + (t.sum ? "סה״כ כולל מע״מ" : "סה״כ") + " (" + t.units + " יח׳)</span><span>" + (t.sum ? U.money(v.gross) : "יתואם") + (t.sum && t.missing ? " +" : "") + "</span></div>" +
      (t.missing ? '<p class="totals-note">' + t.missing + " פריטים במחיר לפי הצעה – לא כלולים בסכום, המחיר יתואם מולכם.</p>" : "");
    if (step === "lines") {
      $("#checkout").innerHTML = sumHtml + '<button class="btn btn-primary" style="width:100%" data-step-form>המשך – פרטי העסק</button>';
    } else {
      var f = function (name, label, attrs, req) {
        var fixed = S.me && has(LOCKED_FIELDS, name) && biz[name] ? " readonly" : "";
        return '<label><span>' + label + (req ? ' <i class="req">*</i>' : "") + '</span><input name="' + name + '" ' + (attrs || "") + fixed + (req ? " required" : "") + ' value="' + esc(biz[name] || "") + '"></label>';
      };
      $("#checkout").innerHTML = sumHtml +
        '<form class="checkout ws-form" id="bizForm" novalidate>' +
        f("business", "שם העסק", 'autocomplete="organization"', true) +
        '<div class="two">' + f("bizId", "ח.פ / עוסק מורשה", 'inputmode="numeric"') + (S.me ? "" : f("contact", "איש קשר", 'autocomplete="name"', true)) + "</div>" +
        '<div class="two">' + f("phone", "טלפון", 'type="tel" inputmode="tel" autocomplete="tel"', true) + f("email", "מייל (לקבלת העתק)", 'type="email" dir="ltr" autocomplete="email"', true) + "</div>" +
        f("address", "כתובת לאספקה", 'autocomplete="street-address"') +
        '<label>הערות להזמנה<textarea name="notes" rows="2">' + esc(biz.notes || "") + "</textarea></label>" +
        '<p class="totals-note">' + esc(settings.wholesaleNote || "") + "</p>" +
        '<button class="btn btn-primary" type="submit" style="width:100%">שליחת ההזמנה</button>' +
        '<button class="btn-link" type="button" data-step-lines>← חזרה לרשימת המוצרים</button></form>';
    }
  }
  function openOrder() { renderDrawer(); $("#drawer").classList.add("open"); $("#drawer").setAttribute("aria-hidden", "false"); $("#scrim").hidden = false; document.body.style.overflow = "hidden"; }
  function closeOrder() { readBiz(); $("#drawer").classList.remove("open"); $("#drawer").setAttribute("aria-hidden", "true"); $("#scrim").hidden = true; document.body.style.overflow = ""; }
  function readBiz() {
    var f = $("#bizForm"); if (!f) return;
    ["business", "bizId", "contact", "phone", "email", "address", "notes"].forEach(function (k) { if (f.elements[k]) biz[k] = f.elements[k].value.trim(); });
    write(KEY_BIZ, biz);
  }

  /* ---------- submit ---------- */
  function orderNo() {
    var d = new Date(), z = function (n) { return (n < 10 ? "0" : "") + n; };
    return "W" + String(d.getFullYear()).slice(2) + z(d.getMonth() + 1) + z(d.getDate()) + "-" + z(d.getHours()) + z(d.getMinutes()) + z(Math.floor(Math.random() * 100));
  }
  function snapshot() {
    var t = totals();
    return {
      no: orderNo(), date: new Date().toLocaleString("he-IL", { dateStyle: "short", timeStyle: "short" }), biz: JSON.parse(JSON.stringify(biz)),
      items: lines().map(function (x) { var u = unit(x); return { name: x.p.name, brand: x.p.brand, sku: U.skuOf(x.p, x.l.size, x.l.color), opt: [x.l.size, x.l.color].filter(Boolean).join(" · "), qty: x.l.qty, unit: u, total: u === null ? null : u * x.l.qty }; }),
      sum: t.sum, missing: t.missing, units: t.units
    };
  }
  function orderText(o) {
    return "הזמנת סיטונאות " + o.no + " · " + o.date + "\n\n" +
      o.items.map(function (it, i) { return (i + 1) + ". " + it.brand + " – " + it.name + (it.opt ? " (" + it.opt + ")" : "") + (it.sku ? " [מק\"ט " + it.sku + "]" : "") + " × " + it.qty + (it.unit !== null ? " = " + U.money(it.total) : " (מחיר לפי הצעה)"); }).join("\n") +
      "\n\n" + (o.sum ? "סה\"כ לפני מע\"מ: " + U.money(o.sum) + "\nמע\"מ " + vatOf(o.sum).rate + "%: " + U.money(vatOf(o.sum).vat) + "\nסה\"כ כולל מע\"מ: " + U.money(vatOf(o.sum).gross) : "סה\"כ: יתואם") +
      (o.sum && o.missing ? " + פריטים במחיר לפי הצעה" : "") + " (" + o.units + " יח׳)" +
      "\n\nעסק: " + o.biz.business + (o.biz.bizId ? " (ח.פ " + o.biz.bizId + ")" : "") + "\nאיש קשר: " + o.biz.contact + "\nטלפון: " + o.biz.phone + "\nמייל: " + o.biz.email +
      (o.biz.address ? "\nכתובת לאספקה: " + o.biz.address : "") + (o.biz.notes ? "\nהערות: " + o.biz.notes : "");
  }
  function docHtml(o) {
    var b = o.biz, row = function (k, v) { return v ? "<tr><th>" + k + "</th><td>" + esc(v) + "</td></tr>" : ""; };
    return '<div class="od-head"><img src="images/logo-order.png" alt="" width="101" height="50"><div><h1>טופס הזמנה – סיטונאות</h1><p>מס׳ הזמנה <b>' + esc(o.no) + "</b> · " + esc(o.date) + "</p></div></div>" +
      '<div class="od-cols"><table class="od-kv"><caption>פרטי הלקוח</caption>' + row("שם העסק", b.business) + row("ח.פ / עוסק", b.bizId) + row("איש קשר", b.contact) +
      row("טלפון", b.phone) + row("מייל", b.email) + row("כתובת לאספקה", b.address) + "</table>" +
      '<table class="od-kv"><caption>הספק</caption>' + row("שם", "ביוטי – איפור · בישום · טיפוח") + row("טלפון", settings.phoneDisplay || settings.whatsapp) +
      row("מייל", settings.orderEmail) + row("סניף ראשי", (window.BEAUTY_BRANCHES || [])[0] ? BEAUTY_BRANCHES[0].street + ", " + BEAUTY_BRANCHES[0].city : "") + "</table></div>" +
      '<table class="od-items"><thead><tr><th>#</th><th>מק״ט</th><th>מוצר</th><th>מותג</th><th>גודל / גוון</th><th>כמות</th><th>מחיר ליח׳</th><th>סה״כ</th></tr></thead><tbody>' +
      o.items.map(function (it, i) {
        return "<tr><td>" + (i + 1) + '</td><td><bdi dir="ltr">' + esc(it.sku || "–") + '</bdi></td><td class="nm">' + esc(it.name) + "</td><td>" + esc(it.brand) + "</td><td>" + esc(it.opt || "–") + "</td><td>" + it.qty + "</td><td>" +
          (it.unit === null ? "לפי הצעה" : U.money(it.unit)) + "</td><td>" + (it.total === null ? "–" : U.money(it.total)) + "</td></tr>";
      }).join("") + '</tbody><tfoot><tr><td colspan="5">' + (o.sum ? "סה״כ לפני מע״מ" : "סה״כ") + "</td><td>" + o.units + "</td><td></td><td>" + (o.sum ? U.money(o.sum) : "יתואם") + (o.sum && o.missing ? " +" : "") + "</td></tr>" +
      (o.sum ? '<tr><td colspan="7">מע״מ ' + vatOf(o.sum).rate + "%</td><td>" + U.money(vatOf(o.sum).vat) + "</td></tr>" +
        '<tr><td colspan="7">סה״כ כולל מע״מ</td><td>' + U.money(vatOf(o.sum).gross) + (o.missing ? " +" : "") + "</td></tr>" : "") + "</tfoot></table>" +
      (o.missing ? '<p class="od-note">' + o.missing + " פריטים במחיר לפי הצעה – לא כלולים בסכומים, המחיר הסופי יתואם מול הלקוח.</p>" : "") +
      (b.notes ? '<p class="od-note"><b>הערות:</b> ' + esc(b.notes) + "</p>" : "") +
      '<p class="od-note">' + esc(settings.wholesaleNote || "") + "</p>" +
      '<div class="od-sign"><span>חתימת הלקוח: ____________________</span><span>אישור ביוטי: ____________________</span></div>';
  }

  var pdfLib;
  function loadPdf() {
    if (window.html2pdf) return Promise.resolve(window.html2pdf);
    if (!pdfLib) pdfLib = new Promise(function (ok, fail) {
      var s = document.createElement("script"); s.src = PDF_LIB;
      s.onload = function () { ok(window.html2pdf); }; s.onerror = function () { pdfLib = null; fail(); };
      document.head.appendChild(s);
    });
    return pdfLib;
  }
  function saveBlob(blob, o) {
    var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "הזמנה-" + o.no + ".pdf";
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
  }
  /* silent: מייצר את הקובץ (לצירוף למייל) בלי להוריד אותו למחשב של הלקוח */
  function downloadPdf(o, silent) {
    $("#orderDoc").innerHTML = docHtml(o);
    return loadPdf().then(function (h) {
      return h().set({ margin: [8, 8, 10, 8], filename: "הזמנה-" + o.no + ".pdf", image: { type: "jpeg", quality: 0.95 },
        html2canvas: { scale: 2, useCORS: true, scrollX: 0, scrollY: 0 /* אחרת גלילה בדף מזיזה וחותכת את הטופס */ },jsPDF: { unit: "mm", format: "a4", orientation: "portrait" }, pagebreak: { mode: ["css", "legacy"], avoid: "tr" } })
        .from($("#orderDoc")).outputPdf("blob").then(function (blob) {
          if (!silent) saveBlob(blob, o);
          return blob;
        });
    });
  }
  function toBase64(blob) {
    return new Promise(function (ok) {
      if (!blob) { ok(""); return; }
      var r = new FileReader(); r.onload = function () { ok(String(r.result).split(",")[1] || ""); }; r.onerror = function () { ok(""); }; r.readAsDataURL(blob);
    });
  }
  function printDoc(o) { $("#orderDoc").innerHTML = docHtml(o); window.print(); }

  var last = null;
  function submit() {
    readBiz();
    var f = $("#bizForm"), need = ["business", "contact", "phone", "email"];
    for (var i = 0; i < need.length; i++) if (!biz[need[i]]) { f.elements[need[i]].focus(); toast("נא למלא " + f.elements[need[i]].closest("label").firstChild.textContent.replace("*", "").trim()); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(biz.email)) { f.elements.email.focus(); toast("כתובת המייל לא תקינה"); return; }
    var bad = lines().filter(function (x) { return x.l.qty < minOf(x.p); })[0];
    if (bad) { step = "lines"; renderDrawer(); toast("מינימום " + minOf(bad.p) + " יח׳ ל" + bad.p.name); return; }
    var btn = f.querySelector("[type=submit]"); btn.disabled = true; btn.textContent = "שולח…";
    last = snapshot();
    downloadPdf(last, !!S.server).then(function (b) { return { pdf: "ok", blob: b }; }, function () { return { pdf: "fail", blob: null }; }).then(function (res) {
      var finish = function (sent) { if (sent && !sent.ok && res.blob && S.server) saveBlob(res.blob, last); order = []; save(); step = "lines"; closeOrder(); renderList(); showDone(last, res.pdf, sent); };
      if (!S.server) { finish(null); return; }
      toBase64(res.blob).then(function (b64) { return S.sendOrder(last, b64); }).then(finish);
    });
  }
  function mailLink(o) {
    var to = String(settings.orderEmail || "").trim(); if (!to) return "";
    return "mailto:" + encodeURIComponent(to) + "?cc=" + encodeURIComponent(o.biz.email) + "&subject=" + encodeURIComponent("הזמנת סיטונאות " + o.no + " – " + o.biz.business) +
      "&body=" + encodeURIComponent(orderText(o) + "\n\n(טופס ההזמנה ב-PDF מצורף)");
  }
  function showDone(o, pdf, sent) {
    var ml = mailLink(o);
    var got = sent && sent.ok;
    var mailMsg = got ? "<b>ההזמנה התקבלה אצלנו.</b> " + (sent.mailed ? "עותק של ההזמנה נשלח למייל שלכם. " : "") + "ניצור איתכם קשר בהקדם."
      : (sent ? "<b>לא הצלחנו לשלוח את ההזמנה אוטומטית.</b> " : "") + "<b>שלב אחרון:</b> שלחו את ההזמנה לביוטי" + (ml ? " בוואטסאפ או במייל." : " בוואטסאפ.") + (pdf === "ok" && ml ? " במייל – צרפו את קובץ ה-PDF שירד." : "");
    $("#doneBody").innerHTML = '<div class="ws-done-in"><div class="ok-ic" aria-hidden="true">✓</div><h2 id="doneTitle">' + (got ? "ההזמנה התקבלה" : "טופס ההזמנה מוכן") + '</h2>' +
      '<p>מספר הזמנה <b>' + esc(o.no) + "</b> · " + o.units + " יח׳" + (o.sum ? " · " + U.money(vatOf(o.sum).gross) + " כולל מע״מ" : "") + "</p>" +
      "<p>" + (pdf === "ok" && !got ? "טופס ההזמנה ירד למחשב שלכם כקובץ PDF. " : "") + mailMsg + "</p>" +
      '<div class="ws-done-btns">' + (got ? "" : '<a class="btn btn-wa" target="_blank" rel="noopener" href="' + waLink("שלום ביוטי, שולחים הזמנת סיטונאות:\n\n" + orderText(o)) + '">שליחת ההזמנה בוואטסאפ</a>' +
      (ml ? '<a class="btn btn-primary" href="' + ml + '">שליחת ההזמנה במייל</a>' : "")) +
      '<button class="btn btn-ghost" type="button" data-pdf>הורדת טופס ההזמנה (PDF)</button>' +
      (got ? "" : '<button class="btn btn-ghost" type="button" data-print>הדפסה</button>') +
      '<button class="btn-link" type="button" data-close-done>חזרה לקטלוג</button></div></div>';
    $("#doneModal").showModal();
  }
  $("#doneModal").addEventListener("click", function (e) {
    if (e.target.closest("[data-close-done]")) this.close();
    else if (e.target.closest("[data-pdf]")) downloadPdf(last).catch(function () { toast("לא הצלחנו ליצור PDF – נסו הדפסה ושמירה כ-PDF"); });
    else if (e.target.closest("[data-print]")) printDoc(last);
  });

  /* ---------- wiring ---------- */
  /* סינון */
  $("#fBody").addEventListener("change", function (e) {
    var f = e.target.dataset.f; if (!f) return;
    if (f === "cat") { state.cat = e.target.value; state.subs = []; }
    else if (f === "sub") toggle(state.subs, e.target.value);
    else if (f === "brand") toggle(state.brands, e.target.value);
    else if (f === "stock") state.stock = e.target.checked;
    else if (f === "priced") state.priced = e.target.checked;
    refresh();
  });
  $("#fBody").addEventListener("input", function (e) { if (e.target.id === "fBrandQ") $("#fBrandList").innerHTML = brandOpts(); });
  $("#chips").addEventListener("click", function (e) {
    var c = e.target.closest("[data-chip]"); if (!c) return;
    var k = c.dataset.chip, v = c.dataset.v;
    if (k === "all") clearAll();
    else if (k === "cat") { state.cat = ""; state.subs = []; }
    else if (k === "sub") toggle(state.subs, v);
    else if (k === "brand") toggle(state.brands, v);
    else if (k === "stock") state.stock = false;
    else if (k === "priced") state.priced = false;
    else if (k === "q") { state.q = ""; $("#q").value = ""; }
    refresh();
  });
  $("#crumbs").addEventListener("click", function (e) {
    var c = e.target.closest("[data-crumb]"); if (!c) return;
    if (c.dataset.crumb === "all") clearAll(); else state.subs = [];
    refresh();
  });
  $("#fClear").addEventListener("click", function () { clearAll(); refresh(); });
  $("#emptyClear").addEventListener("click", function () { clearAll(); refresh(); });
  $("#sort").addEventListener("change", function () { state.sort = this.value; state.limit = PAGE; renderList(); });
  $(".wbar-dens").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-cols]"); if (!b) return;
    state.cols = Number(b.dataset.cols); write("bw_cols", state.cols); renderTop();
  });
  $("#q").addEventListener("input", function () { state.q = this.value; state.limit = PAGE; renderFilters(); renderTop(); renderList(); });
  $("#more").addEventListener("click", function () { state.limit += PAGE; renderList(); });
  /* פאנל סינון בנייד */
  function openFilters() { document.body.classList.add("wf-open"); $("#fScrim").hidden = false; }
  function closeFilters() { document.body.classList.remove("wf-open"); $("#fScrim").hidden = true; }
  $("#fOpen").addEventListener("click", openFilters);
  $("#fClose").addEventListener("click", closeFilters);
  $("#fApply").addEventListener("click", function () { closeFilters(); $("#catalog").scrollIntoView(); });
  $("#fScrim").addEventListener("click", closeFilters);
  /* תפריטי הקטגוריות בכותרת */
  $$(".wh-item").forEach(function (n) { n.addEventListener("mouseleave", function () { n.classList.remove("shut"); }); });
  $(".wh-nav").addEventListener("click", function (e) {
    var a = e.target.closest("[data-go]"); if (!a) return;
    clearAll(); state.cat = a.dataset.go || ""; if (a.dataset.s) state.subs = [a.dataset.s];
    refresh(); closeMega();
  });
  $("#list").addEventListener("click", function (e) {
    var st = e.target.closest("[data-step]"), ad = e.target.closest("[data-add]"), vr = e.target.closest("[data-var]");
    var vw = e.target.closest("[data-view]"); if (vw) { openVariants(vw.dataset.view); return; }
    if (st) {
      var inp = st.closest(".ws-qty").querySelector("input"), min = Number(inp.min) || 1;
      inp.value = Math.max(min, (parseInt(inp.value, 10) || min) + Number(st.dataset.step));
    } else if (ad) {
      var p = byId(ad.dataset.add), q = parseInt(ad.closest(".wc-buy").querySelector("input").value, 10) || 0;
      if (q < minOf(p)) { toast("מינימום " + minOf(p) + " יח׳"); return; }
      add(p.id, p.sizes && p.sizes[0] ? p.sizes[0].label : "", "", q); toast("✓ " + q + " יח׳ " + p.name + " נוספו להזמנה");
    } else if (vr) openVariants(vr.dataset.var);
  });
  $("#orderBar").addEventListener("click", openOrder);
  $("#orderOpen").addEventListener("click", openOrder);
  $("#orderClose").addEventListener("click", closeOrder);
  $("#scrim").addEventListener("click", closeOrder);
  document.addEventListener("keydown", function (e) { if (e.key !== "Escape") return; if ($("#drawer").classList.contains("open")) closeOrder(); closeFilters(); });
  $("#drawer").addEventListener("click", function (e) {
    var t = e.target.closest("button"); if (!t) return;
    if (t.dataset.del !== undefined) { var x = lines()[t.dataset.del]; if (x) { order.splice(order.indexOf(x.l), 1); save(); renderDrawer(); renderList(); } }
    else if (t.hasAttribute("data-step-form")) { step = "form"; renderDrawer(); var i = $("#bizForm input"); if (i && !i.value) i.focus(); }
    else if (t.hasAttribute("data-step-lines")) { readBiz(); step = "lines"; renderDrawer(); }
    else if (t.hasAttribute("data-close-order")) closeOrder();
  });
  $("#drawer").addEventListener("change", function (e) {
    if (!e.target.classList.contains("ws-lq")) return;
    var x = lines()[e.target.dataset.i]; if (!x) return;
    var q = parseInt(e.target.value, 10) || 0, min = minOf(x.p);
    if (q < 1) order.splice(order.indexOf(x.l), 1);
    else { if (q < min) { q = min; toast("מינימום " + min + " יח׳ למוצר זה"); } x.l.qty = q; }
    save(); renderDrawer(); renderList();
  });
  $("#drawer").addEventListener("submit", function (e) { e.preventDefault(); submit(); });
  window.addEventListener("storage", function (e) {
    if (e.key === S.KEYS.products || e.key === S.KEYS.settings || e.key === null) { settings = S.getSettings(); load(); applySettings(); renderMega(); render(); renderBadge(); }
  });

  function applySettings() {
    $("#wsNote").textContent = settings.wholesaleNote || "";
    var fp = $("#footPhone"); fp.textContent = settings.phoneDisplay || settings.whatsapp; fp.href = "tel:" + String(settings.whatsapp).replace(/\D/g, "");
  }
  $("#year").textContent = new Date().getFullYear();
  load(); applySettings(); renderMega(); render(); renderBadge();
})();

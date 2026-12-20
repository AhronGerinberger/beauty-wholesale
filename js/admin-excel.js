/* ביוטי – ייבוא מוצרים מאקסל (וייצוא לאקסל) במסך הניהול.
   ספריית הקריאה של אקסל (SheetJS) נטענת רק כשפותחים את חלון הייבוא. */
(function () {
  var S = BeautyStore, U = BeautyUtil, esc = U.esc;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var XLSX_URL = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js";

  /* עמודות הקובץ. כל עמודה מקבלת גם כמה שמות חלופיים, כדי שקובץ שנכתב קצת אחרת עדיין ייקרא */
  var COLS = [
    { key: "name", title: "שם המוצר בעברית", alt: ["שם המוצר", "שם", "מוצר", "שם בעברית", "name"] },
    { key: "nameEn", title: "שם המוצר באנגלית", alt: ["שם באנגלית", "english name", "name en"] },
    { key: "kind", title: "סוג", alt: ["kind"] },
    { key: "pack", title: "אריזה", alt: ["pack", "packaging"] },
    { key: "sizes", title: "גודל", alt: ["גדלים", "sizes", "size"] },
    { key: "brand", title: "מותג", alt: ["brand"] },
    { key: "category", title: "קטגוריה", alt: ["category"] },
    { key: "type", title: "תת קטגוריה", alt: ["סוג מוצר", "type", "subcategory"] },
    { key: "wholesalePrice", title: "מחיר סיטונאי", alt: ["מחיר", "סיטונאי", "מחיר סיטונאות", "price", "wholesale"] },
    { key: "wholesaleMin", title: "מינימום להזמנה", alt: ["מינימום סיטונאות", "מינימום", "כמות מינימום", "min"] },
    { key: "colors", title: "גוונים", alt: ["גוון", "צבעים", "colors"] },
    { key: "image", title: "קישור לתמונה", alt: ["תמונה", "image"] },
    { key: "desc", title: "תיאור", alt: ["desc", "description"] },
    { key: "inStock", title: "במלאי", alt: ["מלאי", "instock"] },
    { key: "featured", title: "מומלץ", alt: ["featured"] }
  ];
  var CAT_BY_NAME = {};
  Object.keys(S.CATEGORIES).forEach(function (k) { CAT_BY_NAME[k] = k; CAT_BY_NAME[S.CATEGORIES[k]] = k; });

  function norm(s) { return String(s == null ? "" : s).replace(/[\s"'״׳*]/g, "").toLowerCase(); }
  function keyFor(header) {
    var h = norm(header);
    for (var i = 0; i < COLS.length; i++) {
      if (norm(COLS[i].title) === h) return COLS[i].key;
      for (var j = 0; j < COLS[i].alt.length; j++) if (norm(COLS[i].alt[j]) === h) return COLS[i].key;
    }
    return null;
  }
  function toNum(v) {
    if (v === "" || v == null) return null;
    var n = Number(String(v).replace(/[₪,\s]/g, ""));
    return isNaN(n) ? NaN : n;
  }
  function yes(v, dflt) {
    var s = norm(v); if (!s) return dflt;
    if (["לא", "no", "0", "false", "אזל", "x"].indexOf(s) > -1) return false;
    return true;
  }
  function parts(v) { return String(v || "").split(/[;\n]+/).map(function (x) { return x.trim(); }).filter(Boolean); }

  /* "30 מ״ל=250; 50 מ״ל=320" – מחיר סיטונאי לכל גודל */
  function parseSizes(v, errs) {
    return parts(v).map(function (x) {
      var i = x.lastIndexOf("="), label = i > -1 ? x.slice(0, i).trim() : x;
      var wprice = i > -1 ? toNum(x.slice(i + 1)) : null;
      if (wprice !== null && isNaN(wprice)) { errs.push("מחיר סיטונאי לא תקין בגודל \"" + label + "\""); wprice = null; }
      return { label: label, wprice: wprice };
    });
  }
  /* "Ruby=#9B1B30; Nude" */
  function parseColors(v, errs) {
    return parts(v).map(function (x) {
      var i = x.lastIndexOf("="), name = i > -1 ? x.slice(0, i).trim() : x, hex = i > -1 ? x.slice(i + 1).trim() : "";
      if (hex && hex[0] !== "#") hex = "#" + hex;
      if (hex && !/^#[0-9a-f]{6}$/i.test(hex)) { errs.push("קוד צבע לא תקין בגוון \"" + name + "\""); hex = ""; }
      return { name: name, hex: hex || "#D9A3B4" };
    });
  }

  function subsOf(cat) { var out = []; S.groupsOf(cat).forEach(function (g) { out = out.concat(g.subs); }); return out; }
  function sameKey(p) { return norm(p.brand) + "|" + norm(p.name); }

  /* ---------- קריאת הקובץ והכנת תצוגה מקדימה ---------- */
  var pending = [];
  function analyze(rows) {
    var existing = {}, products = S.getProducts(), aliases = window.BEAUTY_TYPE_ALIASES || {};
    products.forEach(function (p) { existing[sameKey(p)] = p; });
    var seen = {};
    pending = [];
    rows.forEach(function (raw, idx) {
      var r = {};
      Object.keys(raw).forEach(function (h) { var k = keyFor(h); if (k) r[k] = typeof raw[h] === "string" ? raw[h].trim() : raw[h]; });
      if (!Object.keys(r).some(function (k) { return r[k] !== "" && r[k] != null; })) return;   // שורה ריקה
      var errs = [], warn = [];
      if (!r.name) errs.push("חסר שם מוצר");
      if (!r.brand) errs.push("חסר מותג");
      var match = r.name && r.brand ? existing[sameKey(r)] : null;
      var cat = CAT_BY_NAME[String(r.category || "").trim()] || CAT_BY_NAME[norm(r.category)];
      if (!cat && match && !r.category) cat = match.category;
      if (!cat) errs.push(r.category ? "קטגוריה לא מוכרת: \"" + r.category + "\" (איפור / בישום / טיפוח)" : "חסרה קטגוריה");
      var type = String(r.type || "").trim();
      if (aliases[type]) type = aliases[type];
      if (!type && match) type = match.type;
      if (cat && type !== "אחר" && subsOf(cat).indexOf(type) === -1) errs.push(type ? "תת קטגוריה \"" + type + "\" לא קיימת ב" + S.CATEGORIES[cat] : "חסרה תת קטגוריה");
      var wp = toNum(r.wholesalePrice), wmin = toNum(r.wholesaleMin);
      if (isNaN(wp)) errs.push("מחיר סיטונאי לא תקין");
      if (isNaN(wmin) || (wmin !== null && wmin < 1)) errs.push("מינימום סיטונאות לא תקין");
      var sizes = parseSizes(r.sizes, warn), colors = parseColors(r.colors, warn);
      var k = sameKey(r);
      if (r.name && r.brand && seen[k]) errs.push("מופיע פעמיים בקובץ (שורה " + seen[k] + ")");
      seen[k] = idx + 2;
      pending.push({
        row: idx + 2, errs: errs, warn: warn, match: match,
        data: { name: r.name, nameEn: String(r.nameEn || ""), kind: String(r.kind || ""), pack: String(r.pack || ""), brand: r.brand, category: cat, type: type,
          sizes: sizes, colors: colors, image: r.image ? String(r.image).trim() : "", desc: r.desc ? String(r.desc) : "",
          inStock: yes(r.inStock, true), featured: yes(r.featured, false),
          wholesalePrice: isNaN(wp) ? null : wp, wholesaleMin: isNaN(wmin) ? null : wmin,
          _has: { nameEn: !!r.nameEn, kind: !!r.kind, pack: !!r.pack, sizes: !!sizes.length, colors: !!colors.length,
            image: !!r.image, desc: !!r.desc, wholesalePrice: wp !== null, wholesaleMin: wmin !== null, inStock: norm(r.inStock) !== "", featured: norm(r.featured) !== "" } }
      });
    });
    renderPreview();
  }

  function renderPreview() {
    var ok = pending.filter(function (x) { return !x.errs.length; });
    var nNew = ok.filter(function (x) { return !x.match; }).length, nUpd = ok.length - nNew, nErr = pending.length - ok.length;
    $("#xlSummary").innerHTML = "<span class=\"ok\">" + nNew + " מוצרים חדשים</span>" + "<span>" + nUpd + " יעודכנו</span>" +
      (nErr ? "<span class=\"bad\">" + nErr + " שורות עם שגיאה (לא ייובאו)</span>" : "");
    $("#xlRows").innerHTML = pending.map(function (x) {
      var d = x.data, st = x.errs.length ? "bad" : x.match ? "upd" : "new";
      var price = d.wholesalePrice !== null ? U.money(d.wholesalePrice) : d.sizes.length && d.sizes[0].wprice !== null ? U.money(d.sizes[0].wprice) + "+" : "–";
      return '<tr class="' + st + '"><td>' + x.row + "</td><td><b>" + esc(d.name || "") + "</b><div class=\"muted\">" + esc(d.brand || "") +
        (d.category ? " · " + S.CATEGORIES[d.category] : "") + (d.type ? " › " + esc(d.type) : "") + "</div></td><td>" + price + "</td><td>" +
        (x.errs.length ? x.errs.map(esc).join("<br>") : (x.match ? "עדכון מוצר קיים" : "חדש") + (x.warn.length ? '<div class="muted">' + x.warn.map(esc).join("<br>") + "</div>" : "")) + "</td></tr>";
    }).join("");
    $("#xlPreview").hidden = false;
    var b = $("#xlApply"); b.disabled = !ok.length;
    b.textContent = ok.length ? "ייבוא " + ok.length + " מוצרים" : "אין מה לייבא";
  }

  function apply() {
    var products = S.getProducts(), added = 0, updated = 0, stamp = Date.now().toString(36);
    pending.forEach(function (x, i) {
      if (x.errs.length) return;
      var d = x.data, has = d._has;
      if (x.match) {
        var p = products.filter(function (q) { return q.id === x.match.id; })[0]; if (!p) return;
        /* בעדכון – משנים רק שדות שמולאו בקובץ, כך שתא ריק לא מוחק מידע קיים */
        p.category = d.category; p.type = d.type;
        ["nameEn", "kind", "pack", "wholesalePrice", "wholesaleMin", "sizes", "colors", "image", "desc", "inStock", "featured"].forEach(function (k) { if (has[k]) p[k] = d[k]; });
        updated++;
      } else {
        products.unshift({ id: "p-" + stamp + "-" + i, name: d.name, nameEn: d.nameEn, kind: d.kind, pack: d.pack, brand: d.brand, category: d.category, type: d.type, image: d.image, gallery: [],
          desc: d.desc, wholesalePrice: d.wholesalePrice, wholesaleMin: d.wholesaleMin, sizes: d.sizes, colors: d.colors, inStock: d.inStock, featured: d.featured });
        added++;
      }
    });
    if (!S.saveProducts(products)) { alert("השמירה נכשלה – ייתכן שאין מספיק מקום בדפדפן."); return; }
    $("#xlModal").close();
    document.dispatchEvent(new CustomEvent("beauty:products-changed"));
    var t = $("#toast"); t.textContent = "✓ " + added + " נוספו, " + updated + " עודכנו – האתר עודכן"; t.classList.add("show");
    setTimeout(function () { t.classList.remove("show"); }, 3200);
  }

  /* ---------- טעינת הספרייה ---------- */
  var libPromise;
  function lib() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    if (!libPromise) libPromise = new Promise(function (ok, fail) {
      var s = document.createElement("script"); s.src = XLSX_URL;
      s.onload = function () { ok(window.XLSX); }; s.onerror = function () { libPromise = null; fail(); };
      document.head.appendChild(s);
    });
    return libPromise;
  }
  function libFail() { alert("לא הצלחנו לטעון את רכיב האקסל. בדקו את החיבור לאינטרנט ונסו שוב."); }

  function readFile(file) {
    $("#xlFileName").textContent = file.name;
    lib().then(function (X) {
      return file.arrayBuffer().then(function (buf) {
        var wb = X.read(buf, { type: "array" });
        var name = wb.SheetNames.filter(function (n) { return n === "מוצרים"; })[0] || wb.SheetNames[0];
        var rows = X.utils.sheet_to_json(wb.Sheets[name], { defval: "", raw: false });
        if (!rows.length || !Object.keys(rows[0]).some(keyFor)) { alert("לא מצאנו בקובץ את העמודות של המוצרים. מומלץ להוריד את קובץ הדוגמה ולמלא בו."); return; }
        analyze(rows);
      });
    }, libFail).catch(function () { alert("לא הצלחנו לקרוא את הקובץ. ודאו שזה קובץ אקסל (xlsx) או CSV."); });
  }

  /* ---------- קובץ דוגמה וייצוא ---------- */
  function rowOf(p) {
    var o = {};
    o["שם המוצר בעברית"] = p.name; o["שם המוצר באנגלית"] = p.nameEn || ""; o["סוג"] = p.kind || ""; o["אריזה"] = p.pack || ""; o["מותג"] = p.brand; o["קטגוריה"] = S.CATEGORIES[p.category] || ""; o["תת קטגוריה"] = p.type || "";
    o["מחיר סיטונאי"] = p.wholesalePrice == null ? "" : p.wholesalePrice; o["מינימום להזמנה"] = p.wholesaleMin == null ? "" : p.wholesaleMin;
    o["גודל"] = (p.sizes || []).map(function (s) {
      var b = s.wprice != null && s.wprice !== "" ? s.wprice : "";
      return s.label + (b !== "" ? "=" + b : "");
    }).join("; ");
    o["גוונים"] = (p.colors || []).map(function (c) { return c.name + "=" + c.hex; }).join("; ");
    o["קישור לתמונה"] = p.image && p.image.indexOf("data:") !== 0 ? p.image : "";
    o["תיאור"] = p.desc || ""; o["במלאי"] = p.inStock === false ? "לא" : "כן"; o["מומלץ"] = p.featured ? "כן" : "";
    return o;
  }
  function download(products, fileName) {
    lib().then(function (X) {
      var head = COLS.map(function (c) { return c.title; });
      var ws = X.utils.json_to_sheet(products.map(rowOf), { header: head });
      ws["!cols"] = [28, 28, 18, 16, 22, 16, 10, 18, 11, 12, 30, 28, 30, 8, 8].map(function (w) { return { wch: w }; });
      var lists = [["קטגוריה", "קבוצה", "תת קטגוריה"]];
      Object.keys(S.CATEGORIES).forEach(function (cat) { S.groupsOf(cat).forEach(function (g) { g.subs.forEach(function (t) { lists.push([S.CATEGORIES[cat], g.group, t]); }); }); });
      var ws2 = X.utils.aoa_to_sheet(lists); ws2["!cols"] = [{ wch: 10 }, { wch: 14 }, { wch: 22 }];
      var help = [["איך ממלאים"],
        ["כל שורה בגיליון \"מוצרים\" היא מוצר אחד. חובה: שם המוצר בעברית, מותג, קטגוריה, תת קטגוריה."],
        ["סוג: תיאור קצר של המוצר (למשל או דה פרפיום). אריזה: למשל בקבוק ספריי, שפופרת. אלה מוצגים מתחת לתמונה."],
        ["קטגוריה: איפור / בישום / טיפוח. תת קטגוריה: רק מהרשימה בגיליון \"תתי קטגוריות\"."],
        ["מחיר סיטונאי: מספר בלבד, בלי ₪ (למשל 85). מינימום להזמנה: כמות יחידות מינימלית (ריק = 1)."],
        ["גודל: למשל 100 מ\"ל. לכמה גדלים מפרידים ב-; ואפשר מחיר סיטונאי לכל גודל עם = . לדוגמה: 30 מ\"ל=250; 50 מ\"ל=320"],
        ["גוונים: מפרידים ב-; ואפשר קוד צבע עם = . לדוגמה: Ruby=#9B1B30; Nude=#D9A38A"],
        ["במלאי: כן / לא (ריק = כן). מומלץ: כן = המוצר יופיע ראשון."],
        ["תמונה: קישור לתמונה באינטרנט. אפשר גם להשאיר ריק ולהעלות תמונה אחר כך בעריכת המוצר."],
        ["מוצר שכבר קיים באתר (אותו שם ואותו מותג) יתעדכן במקום להיווסף שוב – תאים ריקים לא מוחקים מידע קיים."],
        ["כך אפשר לעדכן מחירים של הרבה מוצרים: \"ייצוא כל המוצרים לאקסל\", לשנות מחירים, ולייבא בחזרה."]];
      var ws3 = X.utils.aoa_to_sheet(help); ws3["!cols"] = [{ wch: 110 }];
      var wb = X.utils.book_new();
      X.utils.book_append_sheet(wb, ws, "מוצרים"); X.utils.book_append_sheet(wb, ws2, "תתי קטגוריות"); X.utils.book_append_sheet(wb, ws3, "הוראות");
      wb.Workbook = { Views: [{ RTL: true }] };
      X.writeFile(wb, fileName);
    }, libFail);
  }
  var SAMPLE = [
    { name: "שפתון נוזלי מט", nameEn: "Ultra Matte Liquid Lipstick", kind: "שפתון נוזלי", pack: "שפופרת", brand: "MAC", category: "makeup", type: "שפתונים", wholesalePrice: 85, wholesaleMin: 6, sizes: [], colors: [{ name: "Ruby", hex: "#9B1B30" }, { name: "Nude", hex: "#C98F7C" }], image: "", desc: "", inStock: true, featured: false },
    { name: "גוד גירל", nameEn: "Good Girl", kind: "או דה פרפיום", pack: "בקבוק ספריי", brand: "Carolina Herrera", category: "perfume", type: "בשמים לאישה", sizes: [{ label: "50 מ\"ל", wprice: 300 }, { label: "80 מ\"ל", wprice: 410 }], colors: [], image: "", desc: "", inStock: true, featured: true }
  ];

  /* ---------- חיבור לממשק ---------- */
  $("#xlOpen").addEventListener("click", function () {
    pending = []; $("#xlPreview").hidden = true; $("#xlFileName").textContent = "";
    $("#xlModal").showModal(); lib().catch(function () {});
  });
  $("#xlModal").addEventListener("click", function (e) { if (e.target === this || e.target.closest("[data-xl-close]")) this.close(); });
  $("#xlTemplate").addEventListener("click", function () { download(SAMPLE, "ביוטי-סיטונאות-קובץ-דוגמה.xlsx"); });
  $("#xlExport").addEventListener("click", function () { download(S.getProducts(), "ביוטי-סיטונאות-כל-המוצרים.xlsx"); });
  $("#xlFile").addEventListener("change", function () { if (this.files[0]) readFile(this.files[0]); this.value = ""; });
  var drop = $("#xlDrop");
  ["dragover", "dragenter"].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add("over"); }); });
  ["dragleave", "drop"].forEach(function (ev) { drop.addEventListener(ev, function () { drop.classList.remove("over"); }); });
  drop.addEventListener("drop", function (e) { e.preventDefault(); var f = e.dataTransfer.files[0]; if (f) readFile(f); });
  $("#xlApply").addEventListener("click", apply);
})();

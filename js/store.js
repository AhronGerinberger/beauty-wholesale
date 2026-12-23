/* ביוטי – שכבת הנתונים.
   כרגע (מצב הדגמה) השינויים של המנהל נשמרים ב-localStorage של הדפדפן.
   כדי לעבור לגרסה חיה (שכל הלקוחות רואים את השינויים) מחליפים רק את הפונקציות בקובץ הזה
   בקריאות למסד נתונים (למשל Firebase), בלי לגעת בשאר האתר. */
(function () {
  var KEY_PRODUCTS = "bw_products_v2";
  var KEY_SETTINGS = "bw_settings_v2";
  var KEY_CART = "bw_cart_v1";

  function read(key) {
    try { var v = localStorage.getItem(key); return v ? JSON.parse(v) : null; } catch (e) { return null; }
  }
  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
  }
  function clone(x) { return JSON.parse(JSON.stringify(x)); }

  /* ---------- מצב שרת ----------
     כשהאתר רץ על שרת עם /api (Cloudflare Pages Functions) – הנתונים נשמרים במסד הנתונים בשרת ומשותפים לכל הגולשים.
     אם אין שרת (הרצה מקומית / GitHub Pages) – חוזרים אוטומטית לשמירה בדפדפן (מצב הדגמה). */
  var TOKEN_KEY = "bw_admin_token";
  var CUST_KEY = "bw_cust_token";
  function get(k) { try { return sessionStorage.getItem(k) || ""; } catch (e) { return ""; } }
  function token() { return get(TOKEN_KEY) || get(CUST_KEY); }
  function call(method, path, body, auth) {
    try {
      var x = new XMLHttpRequest();
      x.open(method, "/api" + path, false);          // סינכרוני בכוונה: שאר האתר מצפה לנתונים מיד
      x.setRequestHeader("Content-Type", "application/json");
      if (auth && token()) x.setRequestHeader("Authorization", "Bearer " + token());
      x.send(body === undefined ? null : JSON.stringify(body));
      var j = null; try { j = JSON.parse(x.responseText); } catch (e) {}
      if (auth && x.status === 401) { try { sessionStorage.removeItem(TOKEN_KEY); } catch (e) {} }
      return { ok: x.status >= 200 && x.status < 300 && !!j, status: x.status, json: j };
    } catch (e) { return { ok: false, status: 0, json: null }; }
  }
  var remote = null, srv = false, locked = false, me = null;
  (function () {
    if (!/^https?:$/.test(location.protocol)) return;
    var r = call("GET", "/data", undefined, true);
    if (r.ok && r.json && r.json.ok === true) { srv = true; locked = !!r.json.locked; me = r.json.customer || null; remote = { products: r.json.products, settings: r.json.settings || {} }; }
  })();
  /* תמונות שהועלו מהמחשב (data:) עוברות לשרת, ובמוצר נשמר רק קישור אליהן */
  function uploadImages(list) {
    for (var i = 0; i < list.length; i++) {
      var im = list[i].image;
      if (im && im.indexOf("data:") === 0) {
        var r = call("POST", "/image", { data: im }, true);
        if (!r.ok) return false;
        list[i].image = r.json.url;
      }
    }
    return true;
  }

  window.BeautyStore = {
    CATEGORIES: { makeup: "איפור", perfume: "בישום", skincare: "טיפוח" },

    server: srv,
    locked: locked,      // שרת, ואין התחברות תקפה – האתר נעול
    me: me,              // פרטי הלקוח המחובר

    getProducts: function () {
      var saved = srv ? clone(remote.products) : read(KEY_PRODUCTS);
      if (!Array.isArray(saved)) return clone(window.BEAUTY_DEFAULT_PRODUCTS || []);
      var alias = window.BEAUTY_TYPE_ALIASES || {};
      saved.forEach(function (p) { if (alias[p.type]) p.type = alias[p.type]; });
      return saved;
    },
    saveProducts: function (list) {
      if (!srv) return write(KEY_PRODUCTS, list);
      if (!uploadImages(list)) return false;
      var r = call("PUT", "/products", list, true);
      if (r.ok) remote.products = clone(list);
      return r.ok;
    },
    resetProducts: function () {
      if (srv) { var r = call("PUT", "/products", clone(window.BEAUTY_DEFAULT_PRODUCTS || []), true); if (r.ok) remote.products = null; return; }
      try { localStorage.removeItem(KEY_PRODUCTS); } catch (e) {}
    },

    getSettings: function () {
      var s = clone(window.BEAUTY_DEFAULT_SETTINGS || {});
      var saved = (srv ? remote.settings : read(KEY_SETTINGS)) || {};
      for (var k in saved) s[k] = saved[k];
      if (srv) delete s.adminPassword;
      return s;
    },
    saveSettings: function (s) {
      if (!srv) return write(KEY_SETTINGS, s);
      var r = call("PUT", "/settings", s, true);
      if (r.ok) remote.settings = clone(r.json.settings || s);
      return r.ok;
    },

    /* ---- שרת בלבד ---- */
    login: function (pw) {
      var r = call("POST", "/login", { password: pw });
      if (r.ok && r.json.token) { try { sessionStorage.setItem(TOKEN_KEY, r.json.token); } catch (e) {} return { ok: true }; }
      return { ok: false, status: r.status, error: r.json && r.json.error };
    },
    hasToken: function () { return !!get(TOKEN_KEY); },

    /* ---- לקוחות ---- */
    register: function (data) { var r = call("POST", "/register", data); return { ok: r.ok, error: r.json && r.json.error }; },
    customerLogin: function (username, password) {
      var r = call("POST", "/customer-login", { username: username, password: password });
      if (r.ok && r.json.token) { try { sessionStorage.setItem(CUST_KEY, r.json.token); sessionStorage.removeItem(TOKEN_KEY); } catch (e) {} return { ok: true }; }
      return { ok: false, error: r.json && r.json.error };
    },
    customerLogout: function () { try { sessionStorage.removeItem(CUST_KEY); } catch (e) {} },
    getCustomers: function () { var r = call("GET", "/customers", undefined, true); return r.ok ? r.json.customers : null; },
    updateCustomer: function (change) { return call("PATCH", "/customers", change, true).ok; },
    logout: function () { try { sessionStorage.removeItem(TOKEN_KEY); } catch (e) {} },
    changePassword: function (pw) { var r = call("PUT", "/password", { password: pw }, true); return r.ok; },
    getOrders: function () { var r = call("GET", "/orders", undefined, true); return r.ok ? r.json.orders : null; },
    setOrderStatus: function (id, status) { return call("PATCH", "/orders", { id: id, status: status }, true).ok; },
    /* שליחת הזמנה לשרת (נשמרת ונשלחת במייל לחנות). pdfBase64 – אופציונלי */
    sendOrder: function (order, pdfBase64) {
      return fetch("/api/order", { method: "POST", headers: { "Content-Type": "application/json", "Authorization": "Bearer " + token() }, body: JSON.stringify({ order: order, pdf: pdfBase64 || "" }) })
        .then(function (r) { return r.json().then(function (j) { return { ok: r.ok && j.ok, mailed: !!j.mailed }; }); })
        .catch(function () { return { ok: false, mailed: false }; });
    },

    getCart: function () { return read(KEY_CART) || []; },
    saveCart: function (c) { return write(KEY_CART, c); },

    /* תתי קטגוריות */
    /* הרשימה הקבועה מ-config.js, ועוד קבוצת "נוספים" עם תתי קטגוריות שהמנהל הוסיף למוצרים */
    groupsOf: function (cat) {
      var base = (window.BEAUTY_TAXONOMY || {})[cat] || [], known = {}, extra = [];
      base.forEach(function (g) { g.subs.forEach(function (t) { known[t] = 1; }); });
      this.getProducts().forEach(function (p) { if (p.category === cat && p.type && !known[p.type]) { known[p.type] = 1; extra.push(p.type); } });
      return extra.length ? base.concat([{ group: "נוספים", subs: extra }]) : base;
    },
    groupOf: function (cat, type) {
      var g = this.groupsOf(cat);
      for (var i = 0; i < g.length; i++) if (g[i].subs.indexOf(type) > -1) return g[i].group;
      return "";
    },

    KEYS: { products: KEY_PRODUCTS, settings: KEY_SETTINGS, cart: KEY_CART }
  };

  /* כלים משותפים */
  window.BeautyUtil = {
    money: function (n) {
      if (n === null || n === undefined || n === "" || isNaN(n)) return "";
      var v = Number(n);
      return "₪" + (v % 1 ? v.toFixed(2) : v.toLocaleString("he-IL"));
    },
    esc: function (s) {
      return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
      });
    },
    /* מחיר אפקטיבי למוצר לפי גודל נבחר */
    priceOf: function (p, sizeLabel) {
      var base = (p.salePrice !== null && p.salePrice !== undefined && p.salePrice !== "") ? Number(p.salePrice) :
                 (p.price !== null && p.price !== undefined && p.price !== "") ? Number(p.price) : null;
      if (sizeLabel && p.sizes) {
        for (var i = 0; i < p.sizes.length; i++) {
          var s = p.sizes[i];
          if (s.label === sizeLabel && s.price !== null && s.price !== undefined && s.price !== "") return Number(s.price);
        }
      }
      return base;
    },
    /* המחיר הנמוך ביותר להצגה בכרטיס */
    fromPrice: function (p) {
      var list = [];
      var b = BeautyUtil.priceOf(p, null);
      if (b !== null) list.push(b);
      (p.sizes || []).forEach(function (s) { if (s.price !== null && s.price !== undefined && s.price !== "") list.push(Number(s.price)); });
      if (!list.length) return null;
      return Math.min.apply(null, list);
    },
    /* מחיר סיטונאי לפי גודל (אם הוגדר לגודל), אחרת מחיר הסיטונאי של המוצר */
    wholesaleOf: function (p, sizeLabel) {
      function ok(v) { return v !== null && v !== undefined && v !== "" && !isNaN(v); }
      if (sizeLabel && p.sizes) for (var i = 0; i < p.sizes.length; i++) if (p.sizes[i].label === sizeLabel && ok(p.sizes[i].wprice)) return Number(p.sizes[i].wprice);
      return ok(p.wholesalePrice) ? Number(p.wholesalePrice) : null;
    },
    wholesaleFrom: function (p) {
      var list = [], b = BeautyUtil.wholesaleOf(p, null);
      if (b !== null) list.push(b);
      (p.sizes || []).forEach(function (s) { if (s.wprice !== null && s.wprice !== undefined && s.wprice !== "") list.push(Number(s.wprice)); });
      return list.length ? Math.min.apply(null, list) : null;
    },
    /* מק״ט של שילוב: מוצר עם גדלים וגם גוונים – מטבלת השילובים (variantSkus);
       עם גדלים בלבד / גוונים בלבד – של הגודל / הגוון; אחרת – של המוצר */
    skuKey: function (size, color) { return (size || "") + "|" + (color || ""); },
    skuOf: function (p, size, color) {
      var sizes = p.sizes || [], colors = p.colors || [];
      if (!size && sizes.length === 1) size = sizes[0].label;
      if (!color && colors.length === 1) color = colors[0].name;
      if (sizes.length && colors.length) return (p.variantSkus || {})[BeautyUtil.skuKey(size, color)] || p.sku || "";
      var x = sizes.length ? sizes.filter(function (v) { return v.label === size; })[0] : colors.filter(function (v) { return v.name === color; })[0];
      return (x && x.sku) || p.sku || "";
    },
    /* כל השילובים של המוצר, עם המק״ט של כל אחד */
    skuVariants: function (p) {
      var sizes = (p.sizes || []).length ? p.sizes.map(function (v) { return v.label; }) : [""];
      var colors = (p.colors || []).length ? p.colors.map(function (v) { return v.name; }) : [""];
      var out = [];
      sizes.forEach(function (z) { colors.forEach(function (k) { out.push({ size: z, color: k, sku: BeautyUtil.skuOf(p, z, k) }); }); });
      return out;
    },
    /* כל המק״טים של המוצר (לחיפוש) */
    skus: function (p) {
      var out = [];
      BeautyUtil.skuVariants(p).forEach(function (v) { if (v.sku && out.indexOf(v.sku) < 0) out.push(v.sku); });
      if (p.sku && out.indexOf(p.sku) < 0) out.push(p.sku);
      return out;
    },
    waNumber: function (local) {
      var d = String(local || "").replace(/\D/g, "");
      if (d.indexOf("972") === 0) return d;
      if (d.indexOf("0") === 0) d = d.slice(1);
      return "972" + d;
    }
  };
})();

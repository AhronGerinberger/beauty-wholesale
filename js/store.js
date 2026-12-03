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

  window.BeautyStore = {
    CATEGORIES: { makeup: "איפור", perfume: "בישום", skincare: "טיפוח" },

    getProducts: function () {
      var saved = read(KEY_PRODUCTS);
      if (!Array.isArray(saved)) return clone(window.BEAUTY_DEFAULT_PRODUCTS || []);
      var alias = window.BEAUTY_TYPE_ALIASES || {};
      saved.forEach(function (p) { if (alias[p.type]) p.type = alias[p.type]; });
      return saved;
    },
    saveProducts: function (list) { return write(KEY_PRODUCTS, list); },
    resetProducts: function () { try { localStorage.removeItem(KEY_PRODUCTS); } catch (e) {} },

    getSettings: function () {
      var s = clone(window.BEAUTY_DEFAULT_SETTINGS || {});
      var saved = read(KEY_SETTINGS) || {};
      for (var k in saved) s[k] = saved[k];
      return s;
    },
    saveSettings: function (s) { return write(KEY_SETTINGS, s); },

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
    waNumber: function (local) {
      var d = String(local || "").replace(/\D/g, "");
      if (d.indexOf("972") === 0) return d;
      if (d.indexOf("0") === 0) d = d.slice(1);
      return "972" + d;
    }
  };
})();

/* ביוטי – ממשק ניהול (מצב הדגמה) */
(function () {
  var S = BeautyStore, U = BeautyUtil, esc = U.esc;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var SESSION = "bw_admin_session";

  var products = S.getProducts(), settings = S.getSettings(), editing = null, editImage = "";

  function toast(msg) { var t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.remove("show"); }, 2200); }
  function num(v) { return v === "" || v === null || v === undefined ? null : Number(v); }
  function thumb(p) { return p.image ? '<img src="' + esc(p.image) + '" alt="">' : '<div class="ph"><b>' + esc(p.brand) + "</b></div>"; }

  /* ---------- login ---------- */
  function isIn() { if (S.server) { if (S.hasToken() && !S.locked) return true; S.logout(); return false; } try { return sessionStorage.getItem(SESSION) === "1"; } catch (e) { return false; } }
  function keepAdmin() { try { localStorage.setItem("bw_admin_until", String(Date.now() + 12 * 3600e3)); } catch (e) {} }
  function showDash() { keepAdmin(); renderState(); if (S.server) { var dn = $(".demo-note"); if (dn) dn.hidden = true; $("#tabOrders").hidden = false; $("#tabCustomers").hidden = false; renderCustomers(); var n = S.getOrders(); if (n) { var c = n.filter(function (x) { return x.status === "new"; }).length; $("#oCount").textContent = c ? "(" + c + ")" : ""; } } $("#login").hidden = true; $("#dash").hidden = false; renderList(); fillSettings(); }
  $("#loginForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var ok, msg = "סיסמה שגויה";
    if (S.server) { var r = S.login($("#pw").value); ok = r.ok; if (!ok && r.status !== 401 && r.error) msg = r.error; }
    else ok = $("#pw").value === String(settings.adminPassword);
    if (ok) {
      try { sessionStorage.setItem(SESSION, "1"); } catch (er) {}
      if (S.server) { location.reload(); return; }
      showDash();
    } else { $("#loginErr").textContent = msg; $("#loginErr").hidden = false; $("#pw").select(); }
  });
  $("#logout").addEventListener("click", function () { S.logout && S.logout(); try { sessionStorage.removeItem(SESSION); localStorage.removeItem("bw_admin_until"); } catch (e) {} location.reload(); });

  /* ---------- tabs ---------- */
  $(".a-tabs").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-view]"); if (!b) return;
    $$(".a-tabs button").forEach(function (x) { x.setAttribute("aria-selected", String(x === b)); });
    ["products", "settings", "orders", "customers"].forEach(function (v) { $("#view-" + v).hidden = b.dataset.view !== v; });
    if (b.dataset.view === "orders") renderOrders();
    if (b.dataset.view === "customers") renderCustomers();
  });

  /* ---------- orders (מצב שרת) ---------- */
  var STATUS = { "new": "חדשה", work: "בטיפול", done: "טופלה", cancel: "בוטלה" };
  function renderOrders() {
    var list = S.getOrders(), box = $("#oList");
    if (!list) { box.innerHTML = '<p class="muted">לא הצלחנו לטעון הזמנות. נסו להתחבר מחדש.</p>'; return; }
    var fresh = list.filter(function (x) { return x.status === "new"; }).length;
    $("#oCount").textContent = fresh ? "(" + fresh + ")" : "";
    box.innerHTML = list.map(function (x) {
      var o = x.order || {}, b = o.biz || {}, d = new Date(x.created).toLocaleString("he-IL", { dateStyle: "short", timeStyle: "short" });
      return '<details class="o-row ' + esc(x.status) + '"><summary><b>' + esc(o.no || x.id) + "</b><span>" + esc(b.business || "") + "</span><span>" + d + "</span><span>" + (o.units || 0) + " יח׳" +
        (o.sum ? " · " + U.money(o.sum) : "") + '</span><span class="pill st-' + esc(x.status) + '">' + (STATUS[x.status] || x.status) + "</span></summary>" +
        '<div class="o-body"><div class="o-biz">' + [["איש קשר", b.contact], ["טלפון", b.phone], ["מייל", b.email], ["ח.פ./ע.מ.", b.bizId], ["כתובת", b.address], ["הערות", b.notes]].filter(function (k) { return k[1]; })
          .map(function (k) { return "<div><b>" + k[0] + ":</b> " + esc(k[1]) + "</div>"; }).join("") + "</div>" +
        '<table class="o-items"><tbody>' + (o.items || []).map(function (it) { return "<tr><td>" + esc(it.brand) + " – " + esc(it.name) + (it.opt ? " <small>(" + esc(it.opt) + ")</small>" : "") + (it.sku ? ' <small>מק״ט <bdi>' + esc(it.sku) + "</bdi></small>" : "") + "</td><td>× " + it.qty + "</td><td>" + (it.unit !== null && it.unit !== undefined ? U.money(it.total) : "לפי הצעה") + "</td></tr>"; }).join("") + "</tbody></table>" +
        '<label class="o-st">סטטוס <select data-oid="' + esc(x.id) + '">' + Object.keys(STATUS).map(function (k) { return '<option value="' + k + '"' + (k === x.status ? " selected" : "") + ">" + STATUS[k] + "</option>"; }).join("") + "</select></label></div></details>";
    }).join("") || '<p class="muted">עדיין אין הזמנות.</p>';
  }
  $("#oList").addEventListener("change", function (e) {
    var s = e.target.closest("select[data-oid]"); if (!s) return;
    if (S.setOrderStatus(s.dataset.oid, s.value)) { toast("הסטטוס עודכן"); renderOrders(); } else toast("העדכון נכשל");
  });
  $("#oRefresh").addEventListener("click", renderOrders);

  /* ---------- customers (מצב שרת) ---------- */
  var CSTATUS = { pending: ["ממתין לאישור", "new"], approved: ["מאושר", "done"], blocked: ["חסום", "cancel"] };
  function renderCustomers() {
    var list = S.getCustomers(), box = $("#cList");
    if (!list) { box.innerHTML = '<p class="muted">לא הצלחנו לטעון לקוחות. נסו להתחבר מחדש.</p>'; return; }
    var wait = list.filter(function (c) { return c.status === "pending"; }).length;
    $("#cCount").textContent = wait ? "(" + wait + ")" : "";
    list.sort(function (a, b) { return (b.status === "pending") - (a.status === "pending") || b.created - a.created; });
    box.innerHTML = list.map(function (c) {
      var st = CSTATUS[c.status] || [c.status, ""];
      return '<details class="o-row' + (c.status === "pending" ? " new" : "") + '" data-cid="' + esc(c.id) + '"' + (c.status === "pending" ? " open" : "") + "><summary><b>" + esc(c.business) + "</b><span>" + esc(c.username) + "</span><span>" + esc(c.phone) + "</span><span>" +
        new Date(c.created).toLocaleDateString("he-IL") + '</span><span class="pill st-' + st[1] + '">' + st[0] + "</span></summary>" +
        '<div class="o-body"><div class="o-biz">' + [["שם משתמש", c.username], ["מייל", c.email], ["ח.פ./ע.מ.", c.bizId], ["כתובת", c.address]].filter(function (k) { return k[1]; })
          .map(function (k) { return "<div><b>" + k[0] + ":</b> " + esc(k[1]) + "</div>"; }).join("") + "</div>" +
        '<div class="c-btns">' + (c.status !== "approved" ? '<button type="button" class="btn btn-primary sm" data-act="approved">אישור</button>' : '<button type="button" class="btn btn-ghost sm" data-act="blocked">חסימה</button>') +
        '<button type="button" class="btn btn-ghost sm danger" data-act="remove">מחיקה</button>' +
        '<input type="text" class="c-pw" placeholder="סיסמה חדשה" autocomplete="off"><button type="button" class="btn btn-ghost sm" data-act="password">איפוס סיסמה</button></div></div></details>';
    }).join("") || '<p class="muted">עדיין אין לקוחות רשומים.</p>';
  }
  $("#cList").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-act]"); if (!b) return;
    var row = b.closest("[data-cid]"), act = b.dataset.act, change = { id: row.dataset.cid }, done = "✓ עודכן";
    if (act === "remove") { if (!confirm("למחוק את החשבון?")) return; change.remove = true; }
    else if (act === "password") {
      change.password = row.querySelector(".c-pw").value.trim();
      if (change.password.length < 6) { toast("הסיסמה צריכה להיות לפחות 6 תווים"); return; }
      done = "✓ הסיסמה הוחלפה – מסרו אותה ללקוח";
    } else change.status = act;
    if (!S.updateCustomer(change)) { toast("העדכון נכשל"); return; }
    toast(done); renderCustomers();
  });
  $("#cRefresh").addEventListener("click", renderCustomers);

  /* ---------- list ---------- */
  function renderList() {
    var q = $("#aSearch").value.trim().toLowerCase(), cat = $("#aCat").value;
    var list = products.filter(function (p) {
      return (!cat || p.category === cat) && (!q || (p.name + " " + (p.nameEn || "") + " " + p.brand + " " + U.skus(p).join(" ")).toLowerCase().indexOf(q) > -1);
    });
    var hid = products.filter(function (p) { return p.wholesaleHide; }).length;
    var out = products.filter(function (p) { return !p.inStock; }).length;
    var noW = products.filter(function (p) { return !p.wholesaleHide && U.wholesaleFrom(p) === null; }).length;
    $("#aStats").innerHTML = "<span>" + products.length + " מוצרים</span>" +
      ["makeup", "perfume", "skincare"].map(function (c) { return "<span>" + S.CATEGORIES[c] + ": " + products.filter(function (p) { return p.category === c; }).length + "</span>"; }).join("") +
      (noW ? '<span class="warn">' + noW + " בלי מחיר</span>" : "") + (out ? "<span>" + out + " אזלו</span>" : "") + (hid ? "<span>" + hid + " מוסתרים</span>" : "");
    $("#aList").innerHTML = list.map(function (p) {
      var pr = U.wholesaleFrom(p);
      return '<button class="a-row" data-edit="' + esc(p.id) + '"><div class="a-thumb">' + thumb(p) + '</div>' +
        '<div><div class="nm">' + esc(p.name) + '</div><div class="sub">' + esc(p.brand) + " · " + S.CATEGORIES[p.category] + (p.type ? " › " + esc(p.type) : "") +
        ((p.sizes || []).length ? " · " + p.sizes.length + " גדלים" : "") + ((p.colors || []).length ? " · " + p.colors.length + " גוונים" : "") + "</div></div>" +
        '<span class="pill' + (p.inStock ? "" : " out") + '">' + (p.inStock ? "במלאי" : "אזל") + "</span>" +
        '<span class="pr' + (pr === null ? " none" : "") + '">' + (pr === null ? "אין מחיר" : U.money(pr)) +
        (p.wholesaleHide ? '<small class="w">מוסתר מהאתר</small>' : p.wholesaleMin > 1 ? '<small class="w">מינימום ' + p.wholesaleMin + " יח׳</small>" : "") + "</span></button>";
    }).join("") || '<p class="muted">לא נמצאו מוצרים.</p>';
  }
  $("#aSearch").addEventListener("input", renderList);
  $("#aCat").addEventListener("change", renderList);
  $("#aList").addEventListener("click", function (e) { var b = e.target.closest("[data-edit]"); if (b) openEdit(b.dataset.edit); });
  $("#addProduct").addEventListener("click", function () { openEdit(null); });
  document.addEventListener("beauty:products-changed", function () { products = S.getProducts(); renderList(); });

  /* ---------- edit ---------- */
  function sizeRow(s) {
    return '<div class="r size"><input class="s-label" placeholder="למשל 50 מ&quot;ל" value="' + esc(s.label || "") + '" aria-label="גודל">' +
      '<input class="s-wprice" type="number" min="0" step="0.01" placeholder="סיטונאי ₪" value="' + (s.wprice === null || s.wprice === undefined ? "" : esc(s.wprice)) + '" aria-label="מחיר סיטונאי לגודל">' +
      '<input class="s-sku" dir="ltr" maxlength="60" placeholder="מק&quot;ט" value="' + esc(s.sku || "") + '" aria-label="מק&quot;ט לגודל">' +
      '<button type="button" class="x" aria-label="הסרת גודל">✕</button></div>';
  }
  function colorRow(c) {
    var hex = c.hex || "#DF4D77";
    return '<div class="r color"><input type="color" class="c-hex" value="' + esc(hex) + '" aria-label="צבע">' +
      '<input class="c-name" placeholder="שם הגוון" value="' + esc(c.name || "") + '" aria-label="שם הגוון">' +
      '<input class="hex c-hex-txt" dir="ltr" value="' + esc(hex) + '" aria-label="קוד צבע">' +
      '<input class="c-sku" dir="ltr" maxlength="60" placeholder="מק&quot;ט" value="' + esc(c.sku || "") + '" aria-label="מק&quot;ט לגוון">' +
      '<button type="button" class="x" aria-label="הסרת גוון">✕</button></div>';
  }
  /* טבלת מק״ט לשילובים. המפתח לפי השורה (ולא לפי השם), כדי ששינוי שם של גודל/גוון לא ימחק את מה שהוקלד */
  var rowSeq = 0, gridSkus = {};
  function rowId(r) { return r.dataset.uid || (r.dataset.uid = ++rowSeq); }
  function named(sel, input) { return $$(sel).filter(function (r) { return r.querySelector(input).value.trim(); }); }
  function renderSkuGrid() {
    var sizes = named("#sizeRows .r", ".s-label"), colors = named("#colorRows .r", ".c-name"), on = !!(sizes.length && colors.length);
    $("#skuGridBox").hidden = !on;
    $("#editForm").classList.toggle("combo", on);
    $("#skuGrid").innerHTML = !on ? "" : '<table class="sku-grid"><tr><th></th>' + colors.map(function (c) { return "<th>" + esc(c.querySelector(".c-name").value.trim()) + "</th>"; }).join("") + "</tr>" +
      sizes.map(function (z) {
        var zn = z.querySelector(".s-label").value.trim();
        return "<tr><th><bdi>" + esc(zn) + "</bdi></th>" + colors.map(function (c) {
          var k = rowId(z) + ":" + rowId(c);
          return '<td><input dir="ltr" maxlength="60" data-k="' + k + '" value="' + esc(gridSkus[k] || "") + '" aria-label="מק&quot;ט ' + esc(zn + " " + c.querySelector(".c-name").value.trim()) + '"></td>';
        }).join("") + "</tr>";
      }).join("") + "</table>";
  }
  function loadSkuGrid(p) {
    gridSkus = {};
    var map = p.variantSkus || {};
    $$("#sizeRows .r").forEach(function (z) {
      $$("#colorRows .r").forEach(function (c) {
        var v = map[U.skuKey(z.querySelector(".s-label").value.trim(), c.querySelector(".c-name").value.trim())];
        if (v) gridSkus[rowId(z) + ":" + rowId(c)] = v;
      });
    });
    renderSkuGrid();
  }
  function readSkuGrid() {
    var out = {};
    named("#sizeRows .r", ".s-label").forEach(function (z) {
      named("#colorRows .r", ".c-name").forEach(function (c) {
        var v = (gridSkus[rowId(z) + ":" + rowId(c)] || "").trim();
        if (v) out[U.skuKey(z.querySelector(".s-label").value.trim(), c.querySelector(".c-name").value.trim())] = v;
      });
    });
    return out;
  }
  $("#skuGrid").addEventListener("input", function (e) { gridSkus[e.target.dataset.k] = e.target.value; });
  ["#sizeRows", "#colorRows"].forEach(function (id) {
    $(id).addEventListener("change", function (e) { if (e.target.matches(".s-label, .c-name")) renderSkuGrid(); });
  });

  function setPreview() {
    $("#imgPrev").innerHTML = editImage ? '<img src="' + esc(editImage) + '" alt="">' : '<div class="ph"><div><b>אין תמונה</b></div></div>';
  }
  /* תת קטגוריה – רשימה לפי הקטגוריה שנבחרה (מתוך js/config.js) */
  function fillTypes(cat, current) {
    var sel = $("#editForm").elements.type, known = false;
    var html = S.groupsOf(cat).map(function (g) {
      return '<optgroup label="' + esc(g.group) + '">' + g.subs.map(function (t) {
        if (t === current) known = true;
        return '<option' + (t === current ? " selected" : "") + ">" + esc(t) + "</option>";
      }).join("") + "</optgroup>";
    }).join("");
    if (current && !known) html = '<option selected>' + esc(current) + "</option>" + html;
    sel.innerHTML = html + '<option value="__other">➕ אחר (תת קטגוריה חדשה)</option>';
    $("#editForm").elements.typeNew.value = "";
    showTypeNew();
  }
  function showTypeNew() { $("#typeNewWrap").hidden = $("#editForm").elements.type.value !== "__other"; }
  $("#editForm").elements.category.addEventListener("change", function () { fillTypes(this.value, ""); });
  $("#editForm").elements.type.addEventListener("change", function () { showTypeNew(); if (this.value === "__other") this.form.elements.typeNew.focus(); });

  function openEdit(id) {
    var f = $("#editForm");
    editing = id;
    var p = id ? products.filter(function (x) { return x.id === id; })[0] :
      { name: "", nameEn: "", sku: "", kind: "", pack: "", brand: "", category: $("#aCat").value || "makeup", type: "", image: "", desc: "", sizes: [], colors: [], inStock: true, featured: false };
    $("#editTitle").textContent = id ? "עריכת מוצר" : "מוצר חדש";
    ["name", "nameEn", "sku", "kind", "pack", "brand", "category", "desc"].forEach(function (k) { f.elements[k].value = p[k] || ""; });
    fillTypes(f.elements.category.value, p.type || "");
    f.elements.inStock.checked = !!p.inStock; f.elements.featured.checked = !!p.featured;
    f.elements.wholesalePrice.value = p.wholesalePrice == null ? "" : p.wholesalePrice;
    f.elements.wholesaleMin.value = p.wholesaleMin == null ? "" : p.wholesaleMin;
    f.elements.wholesaleHide.checked = !!p.wholesaleHide;
    editImage = p.image || ""; f.elements.image.value = editImage.indexOf("data:") === 0 ? "" : editImage; setPreview();
    $("#sizeRows").innerHTML = (p.sizes || []).map(sizeRow).join("");
    $("#colorRows").innerHTML = (p.colors || []).map(colorRow).join("");
    loadSkuGrid(p);
    $("#delProduct").hidden = !id;
    $("#brandList").innerHTML = Object.keys(products.reduce(function (a, x) { a[x.brand] = 1; return a; }, {})).map(function (b) { return '<option value="' + esc(b) + '">'; }).join("");
    $("#editModal").showModal();
  }
  $("#addSize").addEventListener("click", function () { $("#sizeRows").insertAdjacentHTML("beforeend", sizeRow({})); $("#sizeRows .r:last-child input").focus(); });
  $("#addColor").addEventListener("click", function () { $("#colorRows").insertAdjacentHTML("beforeend", colorRow({})); $("#colorRows .r:last-child .c-name").focus(); });
  $("#editModal").addEventListener("click", function (e) {
    if (e.target.closest(".x")) { e.target.closest(".r").remove(); renderSkuGrid(); }
    if (e.target.closest("[data-close]")) $("#editModal").close();
  });
  $("#colorRows").addEventListener("input", function (e) {
    var r = e.target.closest(".r"); if (!r) return;
    if (e.target.classList.contains("c-hex")) r.querySelector(".c-hex-txt").value = e.target.value;
    if (e.target.classList.contains("c-hex-txt") && /^#[0-9a-f]{6}$/i.test(e.target.value)) r.querySelector(".c-hex").value = e.target.value;
  });
  $("#editForm").elements.image.addEventListener("input", function () { editImage = this.value.trim(); setPreview(); });
  $("#imgFile").addEventListener("change", function () {
    var file = this.files[0]; if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var img = new Image();
      img.onload = function () {
        var max = 700, s = Math.min(1, max / Math.max(img.width, img.height));
        var c = document.createElement("canvas"); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        editImage = c.toDataURL("image/jpeg", .82); $("#editForm").elements.image.value = ""; setPreview();
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file); this.value = "";
  });
  $("#editForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var f = this;
    if (!f.elements.name.value.trim() || !f.elements.brand.value.trim()) { toast("נא למלא שם ומותג"); return; }
    var data = {
      name: f.elements.name.value.trim(), nameEn: f.elements.nameEn.value.trim(), sku: f.elements.sku.value.trim(), kind: f.elements.kind.value.trim(), pack: f.elements.pack.value.trim(), brand: f.elements.brand.value.trim(), category: f.elements.category.value,
      type: f.elements.type.value === "__other" ? (f.elements.typeNew.value.trim() || "אחר") : f.elements.type.value.trim(), desc: f.elements.desc.value.trim(), image: editImage,
      inStock: f.elements.inStock.checked, featured: f.elements.featured.checked,
      wholesalePrice: num(f.elements.wholesalePrice.value), wholesaleMin: num(f.elements.wholesaleMin.value), wholesaleHide: f.elements.wholesaleHide.checked,
      sizes: $$("#sizeRows .r").map(function (r) { return { label: r.querySelector(".s-label").value.trim(), wprice: num(r.querySelector(".s-wprice").value), sku: r.querySelector(".s-sku").value.trim() }; }).filter(function (s) { return s.label; }),
      colors: $$("#colorRows .r").map(function (r) { return { name: r.querySelector(".c-name").value.trim(), hex: r.querySelector(".c-hex").value, sku: r.querySelector(".c-sku").value.trim() }; }).filter(function (c) { return c.name; }),
      variantSkus: readSkuGrid()
    };
    if (editing) {
      products = products.map(function (p) { if (p.id !== editing) return p; for (var k in data) p[k] = data[k]; return p; });
    } else {
      data.id = "p-" + Date.now().toString(36); products.unshift(data);
    }
    if (!S.saveProducts(products)) { toast("השמירה נכשלה – ייתכן שהתמונה גדולה מדי"); products = S.getProducts(); return; }
    $("#editModal").close(); renderList(); toast("✓ נשמר – האתר עודכן");
  });
  $("#delProduct").addEventListener("click", function () {
    var p = products.filter(function (x) { return x.id === editing; })[0];
    if (!p || !confirm("למחוק את \"" + p.name + "\"?")) return;
    products = products.filter(function (x) { return x.id !== editing; }); S.saveProducts(products);
    $("#editModal").close(); renderList(); toast("המוצר נמחק");
  });

  /* ---------- site open / closed ---------- */
  function renderState() {
    var c = !!settings.siteClosed, box = $("#siteState");
    box.classList.toggle("closed", c);
    $("#siteStateTxt").textContent = c ? "האתר סגור כרגע לגולשים – רק את/ה רואה אותו כמנהל" : "האתר פתוח לגולשים";
    $("#siteToggle").textContent = c ? "פתיחת האתר לגולשים" : "סגירת האתר זמנית";
    $("#siteToggle").className = "btn sm " + (c ? "btn-primary" : "btn-ghost");
  }
  $("#siteToggle").addEventListener("click", function () {
    var closing = !settings.siteClosed;
    if (closing && !confirm("לסגור את האתר (הקמעונאי והסיטונאי) לגולשים? תוכל/י להמשיך לעבוד כמנהל ולפתוח אותו מחדש בלחיצה.")) return;
    settings = S.getSettings(); settings.siteClosed = closing;
    if (!S.saveSettings(settings)) { toast("השמירה נכשלה – נסו להתחבר מחדש"); settings.siteClosed = !closing; return; }
    renderState();
    toast(closing ? "האתר נסגר לגולשים" : "✓ האתר נפתח מחדש לגולשים");
  });

  /* ---------- settings ---------- */
  function fillSettings() {
    var f = $("#settingsForm"); ["whatsapp", "phoneDisplay", "adminPassword", "orderEmail", "wholesaleNote", "closedMessage", "vatRate"].forEach(function (k) { f.elements[k].value = settings[k] || ""; });
    if (S.server) {
      f.elements.adminPassword.value = ""; f.elements.adminPassword.required = false; f.elements.adminPassword.type = "password"; f.elements.adminPassword.autocomplete = "new-password";
      $("#pwLabel").textContent = "סיסמת מנהל חדשה (ריק = ללא שינוי, לפחות 6 תווים)";
    }
  }
  $("#settingsForm").addEventListener("submit", function (e) {
    e.preventDefault(); var f = this;
    var keys = ["whatsapp", "phoneDisplay", "orderEmail", "wholesaleNote", "closedMessage", "vatRate"];
    if (!S.server) keys.push("adminPassword");
    keys.forEach(function (k) { settings[k] = f.elements[k].value.trim(); });
    if (S.server) {
      var np = f.elements.adminPassword.value.trim();
      if (np) {
        if (np.length < 6) { toast("הסיסמה צריכה להיות לפחות 6 תווים"); return; }
        if (!S.changePassword(np)) { toast("החלפת הסיסמה נכשלה"); return; }
        f.elements.adminPassword.value = "";
      }
    }
    if (S.saveSettings(settings)) toast("✓ ההגדרות נשמרו"); else toast("השמירה נכשלה – נסו להתחבר מחדש");
  });
  $("#exportBtn").addEventListener("click", function () {
    var blob = new Blob([JSON.stringify(products, null, 2)], { type: "application/json" });
    var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "beauty-products.json"; a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  });
  $("#importFile").addEventListener("change", function () {
    var file = this.files[0]; if (!file) return; var input = this;
    file.text().then(function (txt) {
      var list = JSON.parse(txt);
      if (!Array.isArray(list)) throw new Error("bad");
      products = list; S.saveProducts(products); renderList(); toast("✓ יובאו " + list.length + " מוצרים");
    }).catch(function () { toast("הקובץ לא תקין"); }).then(function () { input.value = ""; });
  });
  $("#resetBtn").addEventListener("click", function () {
    if (!confirm("לאפס את כל המוצרים לברירת המחדל? שינויים שנעשו יימחקו.")) return;
    S.resetProducts(); products = S.getProducts(); renderList(); toast("אופס לברירת המחדל");
  });

  if (isIn()) showDash();
})();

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
  function isIn() { try { return sessionStorage.getItem(SESSION) === "1"; } catch (e) { return false; } }
  function keepAdmin() { try { localStorage.setItem("bw_admin_until", String(Date.now() + 12 * 3600e3)); } catch (e) {} }
  function showDash() { keepAdmin(); renderState(); $("#login").hidden = true; $("#dash").hidden = false; renderList(); fillSettings(); }
  $("#loginForm").addEventListener("submit", function (e) {
    e.preventDefault();
    if ($("#pw").value === String(settings.adminPassword)) {
      try { sessionStorage.setItem(SESSION, "1"); } catch (er) {}
      showDash();
    } else { $("#loginErr").hidden = false; $("#pw").select(); }
  });
  $("#logout").addEventListener("click", function () { try { sessionStorage.removeItem(SESSION); localStorage.removeItem("bw_admin_until"); } catch (e) {} location.reload(); });

  /* ---------- tabs ---------- */
  $(".a-tabs").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-view]"); if (!b) return;
    $$(".a-tabs button").forEach(function (x) { x.setAttribute("aria-selected", String(x === b)); });
    $("#view-products").hidden = b.dataset.view !== "products";
    $("#view-settings").hidden = b.dataset.view !== "settings";
  });

  /* ---------- list ---------- */
  function renderList() {
    var q = $("#aSearch").value.trim().toLowerCase(), cat = $("#aCat").value;
    var list = products.filter(function (p) {
      return (!cat || p.category === cat) && (!q || (p.name + " " + p.brand).toLowerCase().indexOf(q) > -1);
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
      '<button type="button" class="x" aria-label="הסרת גודל">✕</button></div>';
  }
  function colorRow(c) {
    var hex = c.hex || "#DF4D77";
    return '<div class="r color"><input type="color" class="c-hex" value="' + esc(hex) + '" aria-label="צבע">' +
      '<input class="c-name" placeholder="שם הגוון" value="' + esc(c.name || "") + '" aria-label="שם הגוון">' +
      '<input class="hex c-hex-txt" dir="ltr" value="' + esc(hex) + '" aria-label="קוד צבע">' +
      '<button type="button" class="x" aria-label="הסרת גוון">✕</button></div>';
  }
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
      { name: "", brand: "", category: $("#aCat").value || "makeup", type: "", image: "", desc: "", sizes: [], colors: [], inStock: true, featured: false };
    $("#editTitle").textContent = id ? "עריכת מוצר" : "מוצר חדש";
    ["name", "brand", "category", "desc"].forEach(function (k) { f.elements[k].value = p[k] || ""; });
    fillTypes(f.elements.category.value, p.type || "");
    f.elements.inStock.checked = !!p.inStock; f.elements.featured.checked = !!p.featured;
    f.elements.wholesalePrice.value = p.wholesalePrice == null ? "" : p.wholesalePrice;
    f.elements.wholesaleMin.value = p.wholesaleMin == null ? "" : p.wholesaleMin;
    f.elements.wholesaleHide.checked = !!p.wholesaleHide;
    editImage = p.image || ""; f.elements.image.value = editImage.indexOf("data:") === 0 ? "" : editImage; setPreview();
    $("#sizeRows").innerHTML = (p.sizes || []).map(sizeRow).join("");
    $("#colorRows").innerHTML = (p.colors || []).map(colorRow).join("");
    $("#delProduct").hidden = !id;
    $("#brandList").innerHTML = Object.keys(products.reduce(function (a, x) { a[x.brand] = 1; return a; }, {})).map(function (b) { return '<option value="' + esc(b) + '">'; }).join("");
    $("#editModal").showModal();
  }
  $("#addSize").addEventListener("click", function () { $("#sizeRows").insertAdjacentHTML("beforeend", sizeRow({})); $("#sizeRows .r:last-child input").focus(); });
  $("#addColor").addEventListener("click", function () { $("#colorRows").insertAdjacentHTML("beforeend", colorRow({})); $("#colorRows .r:last-child .c-name").focus(); });
  $("#editModal").addEventListener("click", function (e) {
    if (e.target.closest(".x")) e.target.closest(".r").remove();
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
      name: f.elements.name.value.trim(), brand: f.elements.brand.value.trim(), category: f.elements.category.value,
      type: f.elements.type.value === "__other" ? (f.elements.typeNew.value.trim() || "אחר") : f.elements.type.value.trim(), desc: f.elements.desc.value.trim(), image: editImage,
      inStock: f.elements.inStock.checked, featured: f.elements.featured.checked,
      wholesalePrice: num(f.elements.wholesalePrice.value), wholesaleMin: num(f.elements.wholesaleMin.value), wholesaleHide: f.elements.wholesaleHide.checked,
      sizes: $$("#sizeRows .r").map(function (r) { return { label: r.querySelector(".s-label").value.trim(), wprice: num(r.querySelector(".s-wprice").value) }; }).filter(function (s) { return s.label; }),
      colors: $$("#colorRows .r").map(function (r) { return { name: r.querySelector(".c-name").value.trim(), hex: r.querySelector(".c-hex").value }; }).filter(function (c) { return c.name; })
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
    settings = S.getSettings(); settings.siteClosed = closing; S.saveSettings(settings); renderState();
    toast(closing ? "האתר נסגר לגולשים" : "✓ האתר נפתח מחדש לגולשים");
  });

  /* ---------- settings ---------- */
  function fillSettings() { var f = $("#settingsForm"); ["whatsapp", "phoneDisplay", "adminPassword", "orderEmail", "wholesaleNote", "closedMessage"].forEach(function (k) { f.elements[k].value = settings[k] || ""; }); }
  $("#settingsForm").addEventListener("submit", function (e) {
    e.preventDefault(); var f = this;
    ["whatsapp", "phoneDisplay", "adminPassword", "orderEmail", "wholesaleNote", "closedMessage"].forEach(function (k) { settings[k] = f.elements[k].value.trim(); });
    S.saveSettings(settings); toast("✓ ההגדרות נשמרו");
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

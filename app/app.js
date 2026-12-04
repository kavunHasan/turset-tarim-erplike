// Türset Gübre takip uygulaması
// Veri: Supabase (ortak, çok cihaz) ya da config boşsa tarayıcı içi deneme modu.

const cfg = window.APP_CONFIG || {};
const ONLINE = Boolean(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && window.supabase);
const sb = ONLINE ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY) : null;

/* ---------------- Veri katmanı ---------------- */

const LS_KEY = "turset-demo-v1";
const local = {
  read() { try { return JSON.parse(localStorage.getItem(LS_KEY)) || { alimlar: [], satislar: [] }; } catch { return { alimlar: [], satislar: [] }; } },
  write(d) { localStorage.setItem(LS_KEY, JSON.stringify(d)); },
};

const store = {
  async list(table) {
    if (!ONLINE) return local.read()[table];
    const { data, error } = await sb.from(table).select("*").order("tarih", { ascending: false }).order("created_at", { ascending: false });
    if (error) throw error;
    return data;
  },
  async save(table, row) {
    if (!ONLINE) {
      const d = local.read();
      if (row.id) d[table] = d[table].map((r) => (r.id === row.id ? { ...r, ...row } : r));
      else d[table].push({ ...row, id: crypto.randomUUID(), created_at: new Date().toISOString() });
      local.write(d);
      return;
    }
    const { id, ...fields } = row;
    const q = id ? sb.from(table).update(fields).eq("id", id) : sb.from(table).insert(fields);
    const { error } = await q;
    if (error) throw error;
  },
  async remove(table, id) {
    if (!ONLINE) { const d = local.read(); d[table] = d[table].filter((r) => r.id !== id); local.write(d); return; }
    const { error } = await sb.from(table).delete().eq("id", id);
    if (error) throw error;
  },
};

/* ---------------- Biçim ve yardımcılar ---------------- */

const fmtTL = new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY", maximumFractionDigits: 0 });
const fmtTL2 = new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtNum = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 3 });
const fmtPct = new Intl.NumberFormat("tr-TR", { style: "percent", maximumFractionDigits: 1 });
const fmtDate = new Intl.DateTimeFormat("tr-TR", { day: "2-digit", month: "short", year: "numeric" });
const fmtMonth = new Intl.DateTimeFormat("tr-TR", { month: "long", year: "numeric" });

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// "1.250,50" / "1250.5" / "1 250" hepsini sayıya çevirir
function parseNum(v) {
  if (v == null) return 0;
  let s = String(v).trim().replace(/\s|₺|TL/gi, "");
  if (!s) return 0;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}
const showNum = (n) => (n ? String(n).replace(".", ",") : "");
const key = (s) => String(s || "").trim().toLocaleLowerCase("tr-TR");
const today = () => new Date().toISOString().slice(0, 10);
const monthOf = (d) => String(d).slice(0, 7);

/* ---------------- Hesaplamalar (Excel formüllerinin aynısı) ---------------- */

function calcAlim(r) {
  const mal = r.miktar_ton * r.alis_ton;
  const ek = (+r.nakliye || 0) + (+r.hammaliye || 0) + (+r.diger || 0);
  const toplam = mal + ek;
  const tonMaliyet = r.miktar_ton > 0 ? toplam / r.miktar_ton : 0;
  return { mal, ek, toplam, tonMaliyet, kgMaliyet: tonMaliyet / 1000 };
}

function calcSatis(r) {
  const satisToplam = r.miktar_ton * r.satis_ton;
  const malMaliyet = r.miktar_ton * r.alis_ton;
  const brut = satisToplam - malMaliyet;
  const net = brut - (+r.ek_gider || 0);
  return { satisToplam, malMaliyet, brut, net, netTon: r.miktar_ton ? net / r.miktar_ton : 0, marj: satisToplam ? net / satisToplam : 0 };
}

// Ürün bazında stok ve ağırlıklı ortalama depo maliyeti (tüm zamanlar)
function stokTablosu() {
  const m = new Map();
  const get = (urun) => {
    const k = key(urun);
    if (!m.has(k)) m.set(k, { urun: String(urun).trim(), giren: 0, maliyet: 0, satilan: 0, sonAlim: "" });
    return m.get(k);
  };
  for (const a of state.alimlar) {
    const s = get(a.urun);
    s.giren += +a.miktar_ton;
    s.maliyet += calcAlim(a).toplam;
    if (a.tarih > s.sonAlim) s.sonAlim = a.tarih;
  }
  for (const r of state.satislar) get(r.urun).satilan += +r.miktar_ton;
  return [...m.values()]
    .map((s) => ({ ...s, kalan: s.giren - s.satilan, ortMaliyet: s.giren ? s.maliyet / s.giren : 0 }))
    .sort((a, b) => b.kalan - a.kalan || a.urun.localeCompare(b.urun, "tr"));
}

/* ---------------- Durum ---------------- */

const state = { alimlar: [], satislar: [], view: "ozet", period: "all" };

async function loadAll() {
  try {
    const [alimlar, satislar] = await Promise.all([store.list("alimlar"), store.list("satislar")]);
    const num = (r, f) => f.forEach((k) => (r[k] = Number(r[k]) || 0));
    alimlar.forEach((r) => num(r, ["miktar_ton", "alis_ton", "nakliye", "hammaliye", "diger"]));
    satislar.forEach((r) => num(r, ["miktar_ton", "alis_ton", "satis_ton", "ek_gider"]));
    const byDate = (a, b) => (b.tarih || "").localeCompare(a.tarih || "") || (b.created_at || "").localeCompare(a.created_at || "");
    state.alimlar = alimlar.sort(byDate);
    state.satislar = satislar.sort(byDate);
    render();
  } catch (e) {
    toast("Veriler yüklenemedi: " + (e.message || e), true);
  }
}

/* ---------------- Görünüm ---------------- */

function render() {
  renderPeriods();
  renderDatalists();
  renderOzet();
  renderAlimlar();
  renderSatislar();
}

const inPeriod = (r) => state.period === "all" || monthOf(r.tarih) === state.period;

function renderPeriods() {
  const sel = $("#period");
  const months = [...new Set([...state.alimlar, ...state.satislar].map((r) => monthOf(r.tarih)))].sort().reverse();
  if (state.period !== "all" && !months.includes(state.period)) state.period = "all";
  sel.innerHTML = `<option value="all">Tüm zamanlar</option>` +
    months.map((m) => `<option value="${m}">${esc(fmtMonth.format(new Date(m + "-01T12:00")))}</option>`).join("");
  sel.value = state.period;
}

function renderDatalists() {
  const uniq = (arr) => [...new Map(arr.filter(Boolean).map((v) => [key(v), String(v).trim()])).values()].sort((a, b) => a.localeCompare(b, "tr"));
  const opts = (arr) => uniq(arr).map((v) => `<option value="${esc(v)}">`).join("");
  $("#dl-urun").innerHTML = opts([...state.alimlar, ...state.satislar].map((r) => r.urun));
  $("#dl-tedarikci").innerHTML = opts(state.alimlar.map((r) => r.tedarikci));
  $("#dl-musteri").innerHTML = opts(state.satislar.map((r) => r.musteri));
}

function renderOzet() {
  const sat = state.satislar.filter(inPeriod).map(calcSatis);
  const alim = state.alimlar.filter(inPeriod).map(calcAlim);
  const sum = (a, f) => a.reduce((t, x) => t + x[f], 0);
  const ciro = sum(sat, "satisToplam");
  const net = sum(sat, "net");
  const kpi = (label, value, cls = "") => `<div class="kpi ${cls}"><span>${label}</span><strong>${value}</strong></div>`;
  $("#kpis").innerHTML =
    kpi("Toplam satış", fmtTL.format(ciro)) +
    kpi("Mal maliyeti", fmtTL.format(sum(sat, "malMaliyet"))) +
    kpi("Brüt kâr", fmtTL.format(sum(sat, "brut")), sum(sat, "brut") < 0 ? "neg" : "") +
    kpi("Gider sonrası kâr", fmtTL.format(net), net < 0 ? "neg" : "pos") +
    kpi("Kâr marjı", ciro ? fmtPct.format(net / ciro) : "–") +
    kpi("Depoya giriş maliyeti", fmtTL.format(sum(alim, "toplam")));

  const rows = stokTablosu();
  $("#stok").innerHTML = rows.length
    ? `<table class="tbl"><thead><tr><th>Ürün</th><th class="r">Giren</th><th class="r">Satılan</th><th class="r">Kalan (ton)</th><th class="r">Ort. maliyet / ton</th></tr></thead><tbody>` +
      rows.map((s) => `<tr><td>${esc(s.urun)}</td><td class="r">${fmtNum.format(s.giren)}</td><td class="r">${fmtNum.format(s.satilan)}</td>
        <td class="r ${s.kalan < 0 ? "neg" : ""}"><strong>${fmtNum.format(s.kalan)}</strong></td><td class="r">${s.giren ? fmtTL2.format(s.ortMaliyet) : "–"}</td></tr>`).join("") +
      `</tbody></table>`
    : empty("Henüz kayıt yok. Sağ alttaki + ile ilk alımı ekleyin.");
}

function matches(r, q, fields) {
  if (!q) return true;
  const k = key(q);
  return fields.some((f) => key(r[f]).includes(k));
}

function renderAlimlar() {
  const q = $("#alim-search").value;
  const rows = state.alimlar.filter((r) => matches(r, q, ["urun", "tedarikci", "notlar"]));
  const c = rows.map(calcAlim);
  $("#alim-totals").innerHTML = rows.length
    ? `<span>${rows.length} kayıt</span><span>${fmtNum.format(rows.reduce((t, r) => t + r.miktar_ton, 0))} ton</span><span>${fmtTL.format(c.reduce((t, x) => t + x.toplam, 0))}</span>` : "";
  $("#alim-list").innerHTML = rows.length
    ? rows.map((r, i) => {
        const x = c[i];
        return `<button class="row" data-table="alimlar" data-id="${r.id}" type="button">
          <div class="row-main"><strong>${esc(r.urun)}</strong><span class="muted">${esc(r.tedarikci || "—")} · ${fmtDate.format(new Date(r.tarih + "T12:00"))}</span></div>
          <div class="row-side"><strong>${fmtTL.format(x.toplam)}</strong><span class="muted">${fmtNum.format(r.miktar_ton)} ton · ${fmtTL2.format(x.tonMaliyet)}/ton</span></div>
        </button>`;
      }).join("")
    : empty(q ? "Aramaya uyan kayıt yok." : "Henüz alım yok.");
}

function renderSatislar() {
  const q = $("#satis-search").value;
  const rows = state.satislar.filter((r) => matches(r, q, ["urun", "musteri", "notlar"]));
  const c = rows.map(calcSatis);
  $("#satis-totals").innerHTML = rows.length
    ? `<span>${rows.length} kayıt</span><span>${fmtTL.format(c.reduce((t, x) => t + x.satisToplam, 0))} satış</span><span>${fmtTL.format(c.reduce((t, x) => t + x.net, 0))} kâr</span>` : "";
  $("#satis-list").innerHTML = rows.length
    ? rows.map((r, i) => {
        const x = c[i];
        return `<button class="row" data-table="satislar" data-id="${r.id}" type="button">
          <div class="row-main"><strong>${esc(r.musteri || "—")}</strong><span class="muted">${esc(r.urun)} · ${fmtNum.format(r.miktar_ton)} ton · ${fmtDate.format(new Date(r.tarih + "T12:00"))}</span></div>
          <div class="row-side"><strong class="${x.net < 0 ? "neg" : "pos"}">${fmtTL.format(x.net)}</strong><span class="muted">${fmtTL.format(x.satisToplam)} · ${x.satisToplam ? fmtPct.format(x.marj) : "–"}</span></div>
        </button>`;
      }).join("")
    : empty(q ? "Aramaya uyan kayıt yok." : "Henüz satış yok.");
}

const empty = (t) => `<p class="empty">${t}</p>`;

/* ---------------- Formlar ---------------- */

const FORMS = {
  alimlar: { dialog: "#alim-dialog", form: "#alim-form", title: "#alim-title", del: "#alim-delete", nums: ["miktar_ton", "alis_ton", "nakliye", "hammaliye", "diger"], required: ["miktar_ton", "alis_ton"], label: "alım" },
  satislar: { dialog: "#satis-dialog", form: "#satis-form", title: "#satis-title", del: "#satis-delete", nums: ["miktar_ton", "alis_ton", "satis_ton", "ek_gider"], required: ["miktar_ton", "alis_ton", "satis_ton"], label: "satış" },
};
let editing = { table: null, id: null };

function openForm(table, row) {
  const f = FORMS[table];
  const form = $(f.form);
  form.reset();
  editing = { table, id: row?.id || null };
  $(f.title).textContent = row ? `${f.label[0].toLocaleUpperCase("tr-TR") + f.label.slice(1)} düzenle` : `Yeni ${f.label}`;
  $(f.del).hidden = !row;
  const src = row || { tarih: today() };
  for (const el of form.elements) {
    if (!el.name) continue;
    el.value = f.nums.includes(el.name) ? showNum(src[el.name]) : src[el.name] ?? "";
  }
  form.querySelectorAll(".invalid").forEach((el) => el.classList.remove("invalid"));
  if (table === "satislar") updateAlisHint(!row);
  updatePreview(table);
  $(f.dialog).showModal();
  if (!row) form.elements.urun.focus();
}

function readForm(table) {
  const f = FORMS[table];
  const form = $(f.form);
  const row = {};
  let ok = true;
  for (const el of form.elements) {
    if (!el.name) continue;
    if (f.nums.includes(el.name)) {
      const n = parseNum(el.value);
      const bad = Number.isNaN(n) || n < 0 || (f.required.includes(el.name) && (el.value.trim() === "" || (el.name === "miktar_ton" && n <= 0)));
      el.classList.toggle("invalid", bad);
      if (bad) ok = false;
      row[el.name] = Number.isNaN(n) ? 0 : n;
    } else row[el.name] = el.value.trim();
  }
  if (!row.urun) { form.elements.urun.classList.add("invalid"); ok = false; }
  return ok ? row : null;
}

function updatePreview(table) {
  const f = FORMS[table];
  const form = $(f.form);
  const v = (n) => parseNum(form.elements[n].value) || 0;
  if (table === "alimlar") {
    const x = calcAlim({ miktar_ton: v("miktar_ton"), alis_ton: v("alis_ton"), nakliye: v("nakliye"), hammaliye: v("hammaliye"), diger: v("diger") });
    $("#alim-preview").innerHTML = v("miktar_ton") > 0
      ? pv("Mal bedeli", fmtTL2.format(x.mal)) + pv("Ek gider", fmtTL2.format(x.ek)) + pv("Depoya maliyet", fmtTL2.format(x.toplam), true) +
        pv("Maliyet / ton", fmtTL2.format(x.tonMaliyet), true) + pv("Maliyet / kg", fmtTL2.format(x.kgMaliyet))
      : "";
  } else {
    const x = calcSatis({ miktar_ton: v("miktar_ton"), alis_ton: v("alis_ton"), satis_ton: v("satis_ton"), ek_gider: v("ek_gider") });
    $("#satis-preview").innerHTML = v("miktar_ton") > 0 && v("satis_ton") > 0
      ? pv("Satış toplamı", fmtTL2.format(x.satisToplam)) + pv("Mal maliyeti", fmtTL2.format(x.malMaliyet)) + pv("Brüt kâr", fmtTL2.format(x.brut)) +
        pv("Gider sonrası kâr", fmtTL2.format(x.net), true, x.net < 0) + pv("Net kâr / ton", fmtTL2.format(x.netTon)) + pv("Kâr marjı", fmtPct.format(x.marj), true, x.net < 0)
      : "";
  }
}
const pv = (l, v, strong, neg) => `<div class="pv ${strong ? "strong" : ""} ${neg ? "neg" : ""}"><span>${l}</span><b>${v}</b></div>`;

// Satışta ürün seçilince depo ortalama maliyetini ve kalan stoku göster / doldur
function updateAlisHint(fill) {
  const form = $("#satis-form");
  const s = stokTablosu().find((x) => key(x.urun) === key(form.elements.urun.value));
  const hint = $("#alis-hint");
  if (!s || !s.giren) { hint.textContent = form.elements.urun.value ? "Bu ürün için depo kaydı yok, maliyeti elle girin." : ""; return; }
  hint.innerHTML = `Depo ort.: ${fmtTL2.format(s.ortMaliyet)} · Stok: ${fmtNum.format(s.kalan)} ton`;
  if (fill) form.elements.alis_ton.value = showNum(Math.round(s.ortMaliyet * 100) / 100);
}

async function submitForm(table, ev) {
  ev.preventDefault();
  const row = readForm(table);
  if (!row) { toast("Kırmızı alanları kontrol edin.", true); return; }
  if (editing.id) row.id = editing.id;
  const btn = ev.submitter || $(FORMS[table].form).querySelector("[type=submit]");
  btn.disabled = true;
  try {
    await store.save(table, row);
    $(FORMS[table].dialog).close();
    toast("Kaydedildi");
    await loadAll();
  } catch (e) {
    toast("Kaydedilemedi: " + (e.message || e), true);
  } finally { btn.disabled = false; }
}

async function deleteCurrent(table) {
  if (!editing.id || !confirm("Bu kayıt silinsin mi? Geri alınamaz.")) return;
  try {
    await store.remove(table, editing.id);
    $(FORMS[table].dialog).close();
    toast("Silindi");
    await loadAll();
  } catch (e) { toast("Silinemedi: " + (e.message || e), true); }
}

/* ---------------- Excel'e aktarma ---------------- */

function exportExcel() {
  if (!window.XLSX) { toast("Excel kütüphanesi yüklenemedi, internet bağlantısını kontrol edin.", true); return; }
  const r2 = (n) => Math.round(n * 100) / 100;
  const alim = state.alimlar.slice().reverse().map((r) => { const x = calcAlim(r); return {
    "Tarih": r.tarih, "Tedarikçi / Firma": r.tedarikci, "Ürün adı": r.urun, "Miktar (ton)": r.miktar_ton, "Alış (TL/ton)": r.alis_ton,
    "Nakliye (TL)": r.nakliye, "Hammaliye (TL)": r.hammaliye, "Diğer gider (TL)": r.diger, "Mal bedeli (TL)": r2(x.mal), "Ek gider (TL)": r2(x.ek),
    "Depoya maliyet (TL)": r2(x.toplam), "Maliyet (TL/ton)": r2(x.tonMaliyet), "Maliyet (TL/kg)": r2(x.kgMaliyet), "Not": r.notlar }; });
  const sat = state.satislar.slice().reverse().map((r) => { const x = calcSatis(r); return {
    "Tarih": r.tarih, "Müşteri": r.musteri, "Ürün": r.urun, "Miktar (ton)": r.miktar_ton, "Alış (TL/ton)": r.alis_ton, "Satış (TL/ton)": r.satis_ton,
    "Satış toplamı": r2(x.satisToplam), "Mal maliyeti": r2(x.malMaliyet), "Ek gider (TL)": r.ek_gider, "Brüt kâr": r2(x.brut),
    "Gider sonrası kâr": r2(x.net), "Net kâr / ton": r2(x.netTon), "Kâr marjı (%)": r2(x.marj * 100), "Not": r.notlar }; });
  const stok = stokTablosu().map((s) => ({ "Ürün": s.urun, "Giren (ton)": s.giren, "Satılan (ton)": s.satilan, "Kalan (ton)": s.kalan, "Ort. maliyet (TL/ton)": r2(s.ortMaliyet) }));
  const wb = XLSX.utils.book_new();
  const add = (rows, name) => { const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{}]); ws["!cols"] = Object.keys(rows[0] || {}).map(() => ({ wch: 16 })); XLSX.utils.book_append_sheet(wb, ws, name); };
  add(alim, "Depo Maliyeti"); add(sat, "Kâr Takibi"); add(stok, "Stok");
  XLSX.writeFile(wb, `Turset_Gubre_${today()}.xlsx`);
}

/* ---------------- Genel ---------------- */

let toastTimer;
function toast(msg, err) {
  const t = $("#toast");
  t.textContent = msg; t.className = "toast" + (err ? " err" : ""); t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), err ? 5000 : 2200);
}

function setView(v) {
  state.view = v;
  document.querySelectorAll(".view").forEach((s) => (s.hidden = s.id !== "view-" + v));
  document.querySelectorAll(".tabbar button").forEach((b) => b.classList.toggle("active", b.dataset.view === v));
  window.scrollTo(0, 0);
}

function bind() {
  document.querySelectorAll(".tabbar button").forEach((b) => b.addEventListener("click", () => setView(b.dataset.view)));
  $("#fab").addEventListener("click", () => openForm(state.view === "satis" ? "satislar" : "alimlar"));
  $("#period").addEventListener("change", (e) => { state.period = e.target.value; renderOzet(); });
  $("#alim-search").addEventListener("input", renderAlimlar);
  $("#satis-search").addEventListener("input", renderSatislar);
  document.addEventListener("click", (e) => {
    const row = e.target.closest(".row[data-id]");
    if (row) openForm(row.dataset.table, state[row.dataset.table].find((r) => r.id === row.dataset.id));
    if (e.target.matches("[data-close]")) e.target.closest("dialog").close();
  });
  for (const table of Object.keys(FORMS)) {
    const form = $(FORMS[table].form);
    form.addEventListener("submit", (e) => submitForm(table, e));
    form.addEventListener("input", (e) => { e.target.classList.remove("invalid"); updatePreview(table); });
    $(FORMS[table].del).addEventListener("click", () => deleteCurrent(table));
  }
  // Ürün değişince, maliyet alanı boşsa ya da yeni kayıtsa depo maliyetini doldur
  $("#satis-form").elements.urun.addEventListener("change", () => { updateAlisHint(!editing.id || !$("#satis-form").elements.alis_ton.value); updatePreview("satislar"); });
  $("#export-btn").addEventListener("click", exportExcel);
  $("#logout-btn").addEventListener("click", async () => { await sb.auth.signOut(); location.reload(); });
  // Başka cihazdan girilenleri görmek için uygulamaya geri dönünce yenile
  document.addEventListener("visibilitychange", () => { if (!document.hidden && !$("#app").hidden) loadAll(); });
}

async function start() {
  bind();
  if (!ONLINE) {
    $("#mode-badge").hidden = false;
    $("#app").hidden = false;
    return loadAll();
  }
  $("#logout-btn").hidden = false;
  const { data } = await sb.auth.getSession();
  if (data.session) { $("#app").hidden = false; return loadAll(); }
  $("#login").hidden = false;
  $("#login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    $("#login-error").textContent = "";
    const { error } = await sb.auth.signInWithPassword({ email: fd.get("email"), password: fd.get("password") });
    if (error) { $("#login-error").textContent = "E-posta ya da şifre hatalı."; return; }
    $("#login").hidden = true; $("#app").hidden = false; loadAll();
  });
}

start();

// Türset Gübre takip uygulaması
// Veri: Supabase (ortak, çok cihaz) ya da config boşsa tarayıcı içi deneme modu.

const cfg = window.APP_CONFIG || {};
// ?demo ile açılırsa gerçek veriye dokunmadan, tarayıcı içi deneme modunda çalışır
const DEMO = new URLSearchParams(location.search).has("demo");
const ONLINE = Boolean(!DEMO && cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && window.supabase);
const sb = ONLINE ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY) : null;

/* ---------------- Veri katmanı ---------------- */

const LS_KEY = "turset-demo-v1";
const local = {
  read() {
    let d = {};
    try { d = JSON.parse(localStorage.getItem(LS_KEY)) || {}; } catch {}
    return { alimlar: [], satislar: [], proformalar: [], ayarlar: {}, ...d };
  },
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
  async getSettings() {
    if (!ONLINE) return local.read().ayarlar;
    const { data, error } = await sb.from("ayarlar").select("veri").eq("id", 1).maybeSingle();
    if (error) throw error;
    return data?.veri || {};
  },
  async saveSettings(veri) {
    if (!ONLINE) { const d = local.read(); d.ayarlar = veri; local.write(d); return; }
    const { error } = await sb.from("ayarlar").upsert({ id: 1, veri });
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

const state = { alimlar: [], satislar: [], proformalar: [], ayarlar: {}, proformaHata: "", view: "ozet", period: "all" };

async function loadProforma() {
  // Proforma tabloları ayrı kurulur; yoksa diğer ekranlar yine çalışsın
  try {
    const [pf, ay] = await Promise.all([store.list("proformalar"), store.getSettings()]);
    state.proformalar = pf.sort((a, b) => (b.no || "").localeCompare(a.no || "", "tr", { numeric: true }));
    state.ayarlar = ay;
    state.proformaHata = "";
  } catch (e) {
    state.proformaHata = "Proforma tabloları bulunamadı. Supabase'de supabase/002_proforma.sql dosyasını çalıştırın. (" + (e.message || e) + ")";
  }
}

async function loadAll() {
  try {
    const [alimlar, satislar] = await Promise.all([store.list("alimlar"), store.list("satislar"), loadProforma()]);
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
  renderProformalar();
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

/* ---------------- Proforma ---------------- */

const fmtMoney = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtDateNum = (d) => (d ? new Date(d + "T12:00").toLocaleDateString("tr-TR") : "");

// Tutarı Türkçe yazıya çevirir: 15200.5 -> "On beş bin iki yüz Türk Lirası elli kuruş"
function tutarYazi(tutar) {
  const birler = ["", "bir", "iki", "üç", "dört", "beş", "altı", "yedi", "sekiz", "dokuz"];
  const onlar = ["", "on", "yirmi", "otuz", "kırk", "elli", "altmış", "yetmiş", "seksen", "doksan"];
  const basamak = ["", "bin", "milyon", "milyar", "trilyon"];
  const uc = (n) => {
    const y = Math.floor(n / 100), o = Math.floor((n % 100) / 10), b = n % 10;
    return [y > 1 ? birler[y] : "", y ? "yüz" : "", onlar[o], birler[b]].filter(Boolean).join(" ");
  };
  const yaz = (n) => {
    if (n === 0) return "sıfır";
    const parts = [];
    for (let i = 0; n > 0; i++, n = Math.floor(n / 1000)) {
      const g = n % 1000;
      if (!g) continue;
      parts.unshift(i === 1 && g === 1 ? "bin" : [uc(g), basamak[i]].filter(Boolean).join(" "));
    }
    return parts.join(" ");
  };
  const kurusToplam = Math.round(Math.abs(tutar) * 100);
  const tl = Math.floor(kurusToplam / 100), kr = kurusToplam % 100;
  let s = yaz(tl) + " Türk Lirası" + (kr ? " " + yaz(kr) + " kuruş" : "");
  return s.charAt(0).toLocaleUpperCase("tr-TR") + s.slice(1);
}

function calcProforma(p) {
  const satirlar = (p.kalemler || []).map((k) => {
    const tutar = (+k.miktar || 0) * (+k.fiyat || 0);
    return { ...k, tutar, kdvTutar: tutar * ((+k.kdv || 0) / 100) };
  });
  const ara = satirlar.reduce((t, k) => t + k.tutar, 0);
  const kdv = satirlar.reduce((t, k) => t + k.kdvTutar, 0);
  const nakliye = +p.nakliye_diger || 0;
  return { satirlar, ara, kdv, nakliye, genel: ara + kdv + nakliye };
}

function nextProformaNo() {
  const yil = new Date().getFullYear();
  const prefix = `PF-${yil}-`;
  const max = state.proformalar
    .filter((p) => (p.no || "").startsWith(prefix))
    .reduce((m, p) => Math.max(m, parseInt(p.no.slice(prefix.length), 10) || 0), 0);
  return prefix + String(max + 1).padStart(4, "0");
}

function renderProformalar() {
  const box = $("#pf-list");
  if (state.proformaHata) { box.innerHTML = `<p class="empty error">${esc(state.proformaHata)}</p>`; return; }
  const q = $("#pf-search").value;
  const rows = state.proformalar.filter((r) => matches(r, q, ["alici_unvan", "no", "notlar"]));
  box.innerHTML = rows.length
    ? rows.map((r) => {
        const x = calcProforma(r);
        const urunler = (r.kalemler || []).map((k) => k.aciklama).filter(Boolean).join(", ");
        return `<button class="row" data-table="proformalar" data-id="${r.id}" type="button">
          <div class="row-main"><strong>${esc(r.alici_unvan || "—")}</strong><span class="muted">${esc(r.no)} · ${fmtDate.format(new Date(r.tarih + "T12:00"))}${urunler ? " · " + esc(urunler) : ""}</span></div>
          <div class="row-side"><strong>${fmtTL2.format(x.genel)}</strong><span class="muted">KDV dahil</span></div>
        </button>`;
      }).join("")
    : empty(q ? "Aramaya uyan proforma yok." : "Henüz proforma yok. + ile ilk proformayı oluşturun.");
}

let pfEditing = null;

function lineHtml(k = {}) {
  return `<div class="pf-line">
    <input class="l-aciklama" placeholder="Ürün / marka / açıklama" list="dl-urun" value="${esc(k.aciklama)}" autocomplete="off" />
    <input class="l-miktar" placeholder="Miktar" inputmode="decimal" value="${esc(showNum(k.miktar))}" />
    <input class="l-birim" placeholder="Birim" list="dl-birim" value="${esc(k.birim ?? "ton")}" autocomplete="off" />
    <input class="l-fiyat" placeholder="Birim fiyat" inputmode="decimal" value="${esc(showNum(k.fiyat))}" />
    <input class="l-kdv" placeholder="KDV %" inputmode="decimal" list="dl-kdv" value="${esc(k.kdv ?? "")}" />
    <span class="l-tutar"></span>
    <button type="button" class="l-sil" aria-label="Satırı sil">×</button>
  </div>`;
}

function readLines() {
  return [...document.querySelectorAll("#pf-lines .pf-line")].map((el) => ({
    aciklama: $(".l-aciklama", el).value.trim(),
    miktar: parseNum($(".l-miktar", el).value) || 0,
    birim: $(".l-birim", el).value.trim(),
    fiyat: parseNum($(".l-fiyat", el).value) || 0,
    kdv: parseNum($(".l-kdv", el).value) || 0,
  })).filter((k) => k.aciklama || k.miktar || k.fiyat);
}

function readProformaForm() {
  const form = $("#pf-form");
  const p = {};
  for (const el of form.elements) if (el.name) p[el.name] = el.value.trim();
  p.nakliye_diger = parseNum(p.nakliye_diger) || 0;
  p.gecerlilik = p.gecerlilik || null;
  p.kalemler = readLines();
  return p;
}

function updatePfTotals() {
  document.querySelectorAll("#pf-lines .pf-line").forEach((el) => {
    const t = (parseNum($(".l-miktar", el).value) || 0) * (parseNum($(".l-fiyat", el).value) || 0);
    $(".l-tutar", el).textContent = t ? fmtMoney.format(t) : "";
  });
  const x = calcProforma(readProformaForm());
  $("#pf-totals").innerHTML = pv("Ara toplam", fmtTL2.format(x.ara)) + pv("KDV toplamı", fmtTL2.format(x.kdv)) +
    pv("Nakliye / diğer", fmtTL2.format(x.nakliye)) + pv("Genel toplam", fmtTL2.format(x.genel), true);
}

function addLine(k) {
  const prev = [...document.querySelectorAll("#pf-lines .pf-line")].pop();
  const kdv = k?.kdv ?? (prev ? $(".l-kdv", prev).value : "20");
  $("#pf-lines").insertAdjacentHTML("beforeend", lineHtml({ ...k, kdv }));
}

function openProforma(p) {
  if (state.proformaHata) { toast(state.proformaHata, true); return; }
  const form = $("#pf-form");
  form.reset();
  pfEditing = p?.id || null;
  $("#pf-title").textContent = p ? `Proforma ${p.no}` : "Yeni proforma";
  $("#pf-delete").hidden = !p;
  const gec = new Date(); gec.setDate(gec.getDate() + 7);
  const src = p || { no: nextProformaNo(), tarih: today(), gecerlilik: gec.toISOString().slice(0, 10), nakliye_durum: "Hariç" };
  for (const el of form.elements) if (el.name) el.value = el.name === "nakliye_diger" ? showNum(src[el.name]) : src[el.name] ?? "";
  $("#pf-lines").innerHTML = "";
  (p?.kalemler?.length ? p.kalemler : [{}]).forEach((k) => addLine(k));
  $("#pf-alici-hint").textContent = "";
  // Önceki proforma ve satışlardaki müşteri adlarını öner
  const adlar = new Map();
  [...state.proformalar.map((r) => r.alici_unvan), ...state.satislar.map((r) => r.musteri)].filter(Boolean).forEach((a) => adlar.set(key(a), a.trim()));
  $("#dl-alici").innerHTML = [...adlar.values()].sort((a, b) => a.localeCompare(b, "tr")).map((a) => `<option value="${esc(a)}">`).join("");
  updatePfTotals();
  $("#pf-dialog").showModal();
  if (!p) form.elements.alici_unvan.focus();
}

async function saveProforma() {
  const p = readProformaForm();
  const form = $("#pf-form");
  let ok = true;
  for (const n of ["no", "tarih", "alici_unvan"]) {
    const bad = !p[n];
    form.elements[n].classList.toggle("invalid", bad);
    if (bad) ok = false;
  }
  if (!p.kalemler.length) { toast("En az bir ürün satırı girin.", true); return null; }
  if (!ok) { toast("Kırmızı alanları doldurun.", true); return null; }
  if (state.proformalar.some((r) => r.no === p.no && r.id !== pfEditing)) {
    form.elements.no.classList.add("invalid"); toast("Bu proforma numarası zaten kullanılmış.", true); return null;
  }
  if (pfEditing) p.id = pfEditing;
  try {
    await store.save("proformalar", p);
    await loadAll();
    const saved = pfEditing ? state.proformalar.find((r) => r.id === pfEditing) : state.proformalar.find((r) => r.no === p.no);
    $("#pf-dialog").close();
    toast("Proforma kaydedildi");
    return saved || p;
  } catch (e) { toast("Kaydedilemedi: " + (e.message || e), true); return null; }
}

function proformaHtml(p) {
  const f = state.ayarlar || {};
  const x = calcProforma(p);
  const v = (s) => (s ? esc(s) : `<span class="blank"></span>`);
  const satirlar = x.satirlar.slice();
  while (satirlar.length < 5) satirlar.push(null);
  const field = (label, val) => `<div class="f"><span>${label}</span><b>${v(val)}</b></div>`;
  return `<article class="pf-page">
    <header class="pf-head">
      <img src="logo.png" alt="Türset Gübre Tarım" />
      <div class="pf-head-title">
        <h1>PROFORMA FATURA</h1>
        <p>FİYAT TEKLİFİ · PROFORMA INVOICE</p>
      </div>
    </header>
    <div class="pf-gold"></div>

    <div class="pf-meta">
      <div><span>PROFORMA NO</span><b>${esc(p.no)}</b></div>
      <div><span>DÜZENLEME TARİHİ</span><b>${fmtDateNum(p.tarih)}</b></div>
      <div><span>GEÇERLİLİK TARİHİ</span><b>${p.gecerlilik ? fmtDateNum(p.gecerlilik) : "—"}</b></div>
      <div><span>PARA BİRİMİ</span><b>TRY / TL</b></div>
    </div>

    <h2 class="pf-sec"><i>01</i> FİRMA VE MÜŞTERİ BİLGİLERİ</h2>
    <div class="pf-cols">
      <div class="pf-card"><h3>SATICI</h3>
        ${field("Ticari unvan", f.unvan || "Türset Gübre Tarım")}${field("Adres", f.adres)}${field("Vergi dairesi / VKN", f.vergi)}${field("Telefon / e-posta", f.iletisim)}
      </div>
      <div class="pf-card"><h3>ALICI</h3>
        ${field("Adı / ticari unvanı", p.alici_unvan)}${field("Adres", p.alici_adres)}${field("Vergi dairesi / VKN-TCKN", p.alici_vergi)}${field("Telefon / ilgili kişi", p.alici_iletisim)}
      </div>
    </div>

    <h2 class="pf-sec"><i>02</i> ÜRÜN VE FİYAT DETAYLARI</h2>
    <table class="pf-tbl">
      <thead><tr><th>#</th><th>Ürün / marka / açıklama</th><th class="r">Miktar</th><th>Birim</th><th class="r">Birim fiyat (TL)</th><th class="r">KDV %</th><th class="r">Tutar (TL)</th></tr></thead>
      <tbody>${satirlar.map((k, i) => k
        ? `<tr><td>${i + 1}</td><td>${esc(k.aciklama)}</td><td class="r">${fmtNum.format(k.miktar)}</td><td>${esc(k.birim)}</td><td class="r">${fmtMoney.format(k.fiyat)}</td><td class="r">${fmtNum.format(k.kdv)}</td><td class="r">${fmtMoney.format(k.tutar)}</td></tr>`
        : `<tr class="empty-row"><td>${i + 1}</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>`).join("")}</tbody>
    </table>

    <div class="pf-sum">
      <div class="pf-words"><span>TUTAR YAZIYLA</span><p>Yalnız: ${esc(tutarYazi(x.genel))}</p></div>
      <div class="pf-totals">
        <div><span>Ara toplam</span><b>${fmtMoney.format(x.ara)} TL</b></div>
        <div><span>KDV toplamı</span><b>${fmtMoney.format(x.kdv)} TL</b></div>
        <div><span>Nakliye / diğer</span><b>${fmtMoney.format(x.nakliye)} TL</b></div>
        <div class="grand"><span>GENEL TOPLAM</span><b>${fmtMoney.format(x.genel)} TL</b></div>
      </div>
    </div>

    <h2 class="pf-sec"><i>03</i> TESLİMAT VE ÖDEME KOŞULLARI</h2>
    <div class="pf-cols">
      <div class="pf-card"><h3>TESLİMAT / SATIŞ</h3>
        ${field("Teslim yeri", p.teslim_yeri)}${field("Teslim tarihi", p.teslim_tarihi)}${field("Nakliye (dahil / hariç)", p.nakliye_durum)}${field("Ödeme şekli / vade", p.odeme)}
      </div>
      <div class="pf-card"><h3>BANKA / HAVALE BİLGİLERİ</h3>
        ${field("Banka / şube", f.banka)}${field("Hesap sahibi", f.hesap_sahibi)}${field("IBAN", f.iban)}${field("Açıklama", p.havale_aciklama || p.no)}
      </div>
    </div>

    <h2 class="pf-sec"><i>04</i> AÇIKLAMALAR VE ONAY</h2>
    <div class="pf-cols pf-sign">
      <div class="pf-card"><h3>ÖZEL ŞARTLAR / NOTLAR</h3><p class="notes">${p.notlar ? esc(p.notlar).replace(/\n/g, "<br>") : `<span class="blank"></span><span class="blank"></span>`}</p></div>
      <div class="pf-card stamp"><h3>KAŞE / İMZA</h3></div>
    </div>

    <footer class="pf-foot">
      <p>Bu belge teklif niteliğindedir; mali fatura, sevk irsaliyesi veya tahsilat makbuzu yerine geçmez.</p>
      <p class="brand">TÜRSET GÜBRE TARIM &nbsp;•&nbsp; www.türsettarim.com</p>
    </footer>
  </article>`;
}

function showPreview(p) {
  $("#print-root").innerHTML = proformaHtml(p);
  $("#pf-preview").hidden = false;
  document.body.classList.add("previewing");
  document.title = `${p.no} ${p.alici_unvan || ""}`.trim(); // PDF dosya adı olarak kullanılır
}
function closePreview() {
  $("#pf-preview").hidden = true;
  document.body.classList.remove("previewing");
  document.title = "Türset Gübre Takip";
}

function bindProforma() {
  $("#pf-search").addEventListener("input", renderProformalar);
  $("#pf-add-line").addEventListener("click", () => { addLine(); $("#pf-lines .pf-line:last-child .l-aciklama").focus(); });
  $("#pf-lines").addEventListener("click", (e) => {
    if (!e.target.matches(".l-sil")) return;
    e.target.closest(".pf-line").remove();
    if (!$("#pf-lines .pf-line")) addLine();
    updatePfTotals();
  });
  $("#pf-lines").addEventListener("change", (e) => {
    // Ürün seçilince fiyat boşsa son satış fiyatını öner
    if (!e.target.matches(".l-aciklama")) return;
    const line = e.target.closest(".pf-line");
    const son = state.satislar.find((s) => key(s.urun) === key(e.target.value));
    if (son && !$(".l-fiyat", line).value) { $(".l-fiyat", line).value = showNum(son.satis_ton); $(".l-birim", line).value = "ton"; updatePfTotals(); }
  });
  $("#pf-form").addEventListener("input", (e) => { e.target.classList.remove("invalid"); updatePfTotals(); });
  $("#pf-form").elements.alici_unvan.addEventListener("change", (e) => {
    // Daha önce proforma kesilen müşterinin bilgilerini doldur
    const form = $("#pf-form");
    const eski = state.proformalar.find((r) => key(r.alici_unvan) === key(e.target.value));
    if (!eski) return;
    let doldu = false;
    for (const n of ["alici_adres", "alici_vergi", "alici_iletisim", "teslim_yeri", "odeme"]) {
      if (!form.elements[n].value && eski[n]) { form.elements[n].value = eski[n]; doldu = true; }
    }
    $("#pf-alici-hint").textContent = doldu ? `Bilgiler ${eski.no} numaralı proformadan dolduruldu.` : "";
  });
  $("#pf-form").addEventListener("submit", (e) => { e.preventDefault(); saveProforma(); });
  $("#pf-print").addEventListener("click", async () => { const p = await saveProforma(); if (p) showPreview(p); });
  $("#pf-delete").addEventListener("click", async () => {
    if (!pfEditing || !confirm("Bu proforma silinsin mi? Geri alınamaz.")) return;
    try { await store.remove("proformalar", pfEditing); $("#pf-dialog").close(); toast("Silindi"); await loadAll(); }
    catch (e) { toast("Silinemedi: " + (e.message || e), true); }
  });
  $("#pf-preview-close").addEventListener("click", closePreview);
  $("#pf-preview-print").addEventListener("click", () => window.print());

  $("#firma-btn").addEventListener("click", () => {
    if (state.proformaHata) { toast(state.proformaHata, true); return; }
    const form = $("#firma-form");
    for (const el of form.elements) if (el.name) el.value = state.ayarlar[el.name] || "";
    $("#firma-dialog").showModal();
  });
  $("#firma-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const veri = {};
    for (const el of e.target.elements) if (el.name) veri[el.name] = el.value.trim();
    try { await store.saveSettings(veri); state.ayarlar = veri; $("#firma-dialog").close(); toast("Firma bilgileri kaydedildi"); }
    catch (err) { toast("Kaydedilemedi: " + (err.message || err), true); }
  });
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
  $("#fab").addEventListener("click", () => (state.view === "proforma" ? openProforma() : openForm(state.view === "satis" ? "satislar" : "alimlar")));
  bindProforma();
  $("#period").addEventListener("change", (e) => { state.period = e.target.value; renderOzet(); });
  $("#alim-search").addEventListener("input", renderAlimlar);
  $("#satis-search").addEventListener("input", renderSatislar);
  document.addEventListener("click", (e) => {
    const row = e.target.closest(".row[data-id]");
    if (row && row.dataset.table === "proformalar") openProforma(state.proformalar.find((r) => r.id === row.dataset.id));
    else if (row) openForm(row.dataset.table, state[row.dataset.table].find((r) => r.id === row.dataset.id));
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
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && !$("#app").hidden && !document.querySelector("dialog[open]") && $("#pf-preview").hidden) loadAll();
  });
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

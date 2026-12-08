// Biçimli Excel çıktısı: firmanın kendi Excel şablonlarının (Depo Maliyet Takibi, Kâr Takibi)
// renkleri, sütun genişlikleri ve formülleriyle birebir aynı düzende dosya üretir.
// Formüller canlıdır: dosya Excel'de açıldıktan sonra yeni satır eklenirse hesaplar çalışmaya devam eder.

const EXCELJS_URL = "https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js";

function loadExcelJS() {
  if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = EXCELJS_URL;
    s.onload = () => resolve(window.ExcelJS);
    s.onerror = () => reject(new Error("Excel kütüphanesi yüklenemedi, internet bağlantısını kontrol edin."));
    document.head.appendChild(s);
  });
}

const FONT = "Calibri";
const argb = (hex) => "FF" + hex;
const fill = (hex) => ({ type: "pattern", pattern: "solid", fgColor: { argb: argb(hex) } });
const thin = { style: "thin", color: { argb: argb("7B8794") } };
const box = { top: thin, left: thin, bottom: thin, right: thin };
const font = (hex, opts = {}) => ({ name: FONT, size: 11, color: { argb: argb(hex) }, ...opts });
const toDate = (s) => (s ? new Date(s + "T00:00:00Z") : null);
const r2 = (n) => Math.round(n * 100) / 100;

// Başlık, açıklama ve 4'lü toplam kutusu (her iki şablonda aynı yapı)
function header(ws, t) {
  ws.mergeCells("A1:M1");
  Object.assign(ws.getCell("A1"), { value: t.title, font: font("FFFFFF", { bold: true, size: 16 }), fill: fill(t.dark), alignment: { vertical: "middle", horizontal: t.titleAlign } });
  ws.getRow(1).height = 32;

  ws.mergeCells("A2:M2");
  Object.assign(ws.getCell("A2"), { value: t.intro, font: font(t.introColor, { italic: t.introItalic }), alignment: { vertical: "middle", wrapText: true } });
  if (t.introFill) ws.getCell("A2").fill = fill(t.introFill);
  ws.getRow(2).height = 25;

  const kutular = [["A", "C"], ["D", "F"], ["G", "I"], ["J", "M"]];
  kutular.forEach(([a, b], i) => {
    ws.mergeCells(`${a}4:${b}4`);
    ws.mergeCells(`${a}5:${b}5`);
    Object.assign(ws.getCell(`${a}4`), { value: t.kpi[i][0], font: font("FFFFFF", { bold: true }), fill: fill(t.mid), alignment: { horizontal: "center", vertical: "middle" } });
    Object.assign(ws.getCell(`${a}5`), { value: t.kpi[i][1], font: font(t.dark, { bold: true, size: 15 }), fill: fill(t.light), numFmt: t.kpiFmt, alignment: { horizontal: "center", vertical: "middle" } });
  });
  ws.getRow(4).height = 23;
  ws.getRow(5).height = 31;
}

function headRow(ws, rowNo, labels, dark, height) {
  const row = ws.getRow(rowNo);
  row.height = height;
  labels.forEach((l, i) => {
    Object.assign(row.getCell(i + 1), { value: l, font: font("FFFFFF", { bold: true }), fill: fill(dark), alignment: { horizontal: "center", vertical: "middle", wrapText: true } });
  });
}

function styleCell(c, kind, fmt, theme) {
  c.border = box;
  if (fmt) c.numFmt = fmt;
  if (kind === "in") { c.font = font(theme.inInk); c.fill = fill(theme.inBg); }
  else if (kind === "mid") { c.font = font(theme.midInk); c.fill = fill(theme.midBg); }
  else { c.font = font(theme.outInk); c.fill = fill(theme.outBg); }
}

function pageSetup(ws, ySplit) {
  ws.views = [{ state: "frozen", ySplit }];
  ws.pageSetup = { orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 } };
  ws.pageSetup.printTitlesRow = `${ySplit}:${ySplit}`;
}

/* ---------- Depo Maliyeti ---------- */
function depoSheet(wb, alimlar, calcAlim) {
  const T = { dark: "173B36", mid: "27675A", light: "E7F2E9", inInk: "174C86", inBg: "E8F2F8", outInk: "173B36", outBg: "E7F2E9" };
  const ws = wb.addWorksheet("Depo Maliyeti");
  [13, 24, 26, 13, 16, 15, 16, 16, 18, 16, 20, 19, 18].forEach((w, i) => (ws.getColumn(i + 1).width = w));
  const first = 10, last = Math.max(509, first + alimlar.length + 99);
  const sum = (col) => alimlar.reduce((t, r) => t + col(r), 0);
  header(ws, {
    title: "TÜRSET GÜBRE TARIM | DEPOYA GİRİŞ MALİYETİ", titleAlign: "center", dark: T.dark, mid: T.mid, light: T.light,
    intro: "Her ürün veya parti için ayrı satır açın. Mavi alanları doldurun; yeşil alanlar otomatik hesaplanır.", introColor: "475569", introItalic: true,
    kpiFmt: "#,##0.00",
    kpi: [
      ["Toplam gelen (ton)", { formula: `SUM(D${first}:D${last})`, result: sum((r) => r.miktar_ton) }],
      ["Toplam mal bedeli (TL)", { formula: `SUM(I${first}:I${last})`, result: r2(sum((r) => calcAlim(r).mal)) }],
      ["Toplam ek gider (TL)", { formula: `SUM(J${first}:J${last})`, result: r2(sum((r) => calcAlim(r).ek)) }],
      ["Toplam depoya giriş maliyeti (TL)", { formula: `SUM(K${first}:K${last})`, result: r2(sum((r) => calcAlim(r).toplam)) }],
    ],
  });
  ws.mergeCells("A7:M7"); ws.mergeCells("A8:M8");
  Object.assign(ws.getCell("A7"), { value: "Fiyat ve giderleri KDV hariç girin. Nakliye, hammaliye ve diğer giderler ilgili satırın tamamına ait TL tutarıdır.", font: font("475569"), alignment: { vertical: "middle", wrapText: true } });
  Object.assign(ws.getCell("A8"), { value: "Bir tırda birden fazla ürün varsa ortak giderleri ürünlere uygun şekilde paylaştırın. İndirilemeyen vergileri diğer gidere ekleyin.", font: font("475569"), alignment: { vertical: "middle", wrapText: true } });
  ws.getRow(7).height = 22; ws.getRow(8).height = 22;
  headRow(ws, 9, ["Tarih", "Tedarikçi / Firma", "Ürün adı", "Miktar (ton)", "Alış (TL/ton)", "Nakliye (TL)", "Hammaliye (TL)", "Diğer gider (TL)", "Mal bedeli (TL)", "Ek gider (TL)", "Depoya maliyet (TL)", "Maliyet (TL/ton)", "Maliyet (TL/kg)"], T.dark, 34);

  const rows = alimlar.slice().sort((a, b) => (a.tarih || "").localeCompare(b.tarih || "") || (a.created_at || "").localeCompare(b.created_at || ""));
  for (let n = first; n <= last; n++) {
    const r = rows[n - first];
    const x = r ? calcAlim(r) : null;
    const row = ws.getRow(n);
    row.height = 19;
    const g = `IF(OR(D${n}<=0,E${n}=""),"",`;
    const vals = r
      ? [toDate(r.tarih), r.tedarikci || null, r.urun, r.miktar_ton, r.alis_ton, r.nakliye || null, r.hammaliye || null, r.diger || null]
      : [null, null, null, null, null, null, null, null];
    vals.forEach((v, i) => (row.getCell(i + 1).value = v));
    const res = (v) => (x ? r2(v) : "");
    row.getCell(9).value = { formula: `${g}D${n}*E${n})`, result: res(x?.mal) };
    row.getCell(10).value = { formula: `${g}SUM(F${n}:H${n}))`, result: res(x?.ek) };
    row.getCell(11).value = { formula: `${g}I${n}+J${n})`, result: res(x?.toplam) };
    row.getCell(12).value = { formula: `${g}K${n}/D${n})`, result: res(x?.tonMaliyet) };
    row.getCell(13).value = { formula: `${g}L${n}/1000)`, result: x ? Math.round(x.kgMaliyet * 10000) / 10000 : "" };
    const fmts = ["dd.mm.yyyy", null, null, "#,##0.000", "#,##0.00", "#,##0.00", "#,##0.00", "#,##0.00", "#,##0.00", "#,##0.00", "#,##0.00", "#,##0.00", "#,##0.0000"];
    fmts.forEach((f, i) => styleCell(row.getCell(i + 1), i < 8 ? "in" : "out", f, T));
  }
  pageSetup(ws, 9);
  return { ws, first, last };
}

/* ---------- Kâr Takibi ---------- */
function karSheet(wb, satislar, calcSatis) {
  const T = { dark: "17483B", mid: "285C4D", light: "E8F2EE", inInk: "1858A1", inBg: "F0F6FE", midInk: "263B34", midBg: "F4F5F4", outInk: "17483B", outBg: "EDF5F0" };
  const ws = wb.addWorksheet("Kâr Takibi");
  [14, 24, 26, 14, 17, 17, 18, 18, 16, 18, 21, 18, 15].forEach((w, i) => (ws.getColumn(i + 1).width = w));
  const first = 9, last = Math.max(508, first + satislar.length + 99);
  const sum = (f) => r2(satislar.reduce((t, r) => t + calcSatis(r)[f], 0));
  header(ws, {
    title: "TÜRSET GÜBRE TARIM | SATIŞ VE KÂR TAKİBİ", titleAlign: undefined, dark: T.dark, mid: T.mid, light: T.light,
    intro: "Mavi alanlara satış bilgilerini gir. Ton fiyatlarını KDV hariç yaz; nakliye ve diğer satışa ait giderleri yalnızca bir kez gir.", introColor: T.dark, introFill: T.light,
    kpiFmt: '#,##0.00 "TL"',
    kpi: [
      ["TOPLAM SATIŞ (TL)", { formula: `SUM(G${first}:G${last})`, result: sum("satisToplam") }],
      ["MALİYET (TL)", { formula: `SUM(H${first}:H${last})`, result: sum("malMaliyet") }],
      ["BRÜT KÂR (TL)", { formula: `SUM(J${first}:J${last})`, result: sum("brut") }],
      ["GİDER SONRASI KÂR (TL)", { formula: `SUM(K${first}:K${last})`, result: sum("net") }],
    ],
  });
  ws.getRow(4).height = 22; ws.getRow(5).height = 32;
  ws.mergeCells("A7:M7");
  Object.assign(ws.getCell("A7"), { value: "Her satış için bir satır kullan. Gider sonrası kâr, yalnızca burada girilen giderleri düşer; vergi ve genel işletme giderleri ayrıca değerlendirilir.", font: font("53665E", { italic: true }), alignment: { vertical: "middle", wrapText: true } });
  ws.getRow(7).height = 24;
  headRow(ws, 8, ["Tarih", "Müşteri", "Ürün", "Miktar (ton)", "Alış (TL/ton)", "Satış (TL/ton)", "Satış toplamı", "Mal maliyeti", "Ek gider (TL)", "Brüt kâr", "Gider sonrası kâr", "Net kâr / ton", "Kâr marjı (%)"], T.dark, 30);

  const rows = satislar.slice().sort((a, b) => (a.tarih || "").localeCompare(b.tarih || "") || (a.created_at || "").localeCompare(b.created_at || ""));
  for (let n = first; n <= last; n++) {
    const r = rows[n - first];
    const x = r ? calcSatis(r) : null;
    const row = ws.getRow(n);
    row.height = 20;
    const vals = r ? [toDate(r.tarih), r.musteri || null, r.urun, r.miktar_ton, r.alis_ton, r.satis_ton] : [null, null, null, null, null, null];
    vals.forEach((v, i) => (row.getCell(i + 1).value = v));
    row.getCell(9).value = r ? r.ek_gider || null : null;
    const res = (v) => (x ? r2(v) : "");
    row.getCell(7).value = { formula: `IF(COUNT(D${n}:F${n})<3,"",D${n}*F${n})`, result: res(x?.satisToplam) };
    row.getCell(8).value = { formula: `IF(COUNT(D${n}:F${n})<3,"",D${n}*E${n})`, result: res(x?.malMaliyet) };
    row.getCell(10).value = { formula: `IF(COUNT(G${n}:H${n})<2,"",G${n}-H${n})`, result: res(x?.brut) };
    row.getCell(11).value = { formula: `IF(J${n}="","",J${n}-I${n})`, result: res(x?.net) };
    row.getCell(12).value = { formula: `IF(OR(K${n}="",D${n}=0),"",K${n}/D${n})`, result: res(x?.netTon) };
    row.getCell(13).value = { formula: `IF(OR(K${n}="",G${n}=0),"",K${n}/G${n})`, result: x ? Math.round(x.marj * 10000) / 10000 : "" };
    const kinds = ["in", "in", "in", "in", "in", "in", "mid", "mid", "in", "out", "out", "out", "out"];
    const fmts = ["dd.mm.yyyy", null, null, "0.000", "#,##0.00", "#,##0.00", "#,##0.00", "#,##0.00", "#,##0.00", "#,##0.00", "#,##0.00", "#,##0.00", "0.0%"];
    kinds.forEach((k, i) => styleCell(row.getCell(i + 1), k, fmts[i], T));
  }
  // Zarar eden satışlar kırmızı
  ws.addConditionalFormatting({
    ref: `K${first}:K${last}`,
    rules: [{ type: "cellIs", operator: "lessThan", formulae: ["0"], style: { font: { color: { argb: "FFB91C1C" }, bold: true } } }],
  });
  pageSetup(ws, 8);
  return { ws, first, last };
}

/* ---------- Stok Durumu (ürün bazında) + Hareketler ---------- */
const DURUM_TR = { var: "Stokta", az: "Azaldı", bitti: "Bitti", eksi: "Eksi stok" };

function stokSheet(wb, stok) {
  const T = { dark: "173B36", mid: "27675A", light: "E7F2E9", inInk: "173B36", inBg: "FFFFFF", outInk: "173B36", outBg: "E7F2E9" };
  const ws = wb.addWorksheet("Stok Durumu");
  [26, 12, 13, 13, 13, 11, 17, 18, 17, 18, 18, 13, 30].forEach((w, i) => (ws.getColumn(i + 1).width = w));
  const first = 9, last = Math.max(first, first + stok.length - 1);
  const stokta = stok.filter((s) => s.kalan > 0);
  header(ws, {
    title: "TÜRSET GÜBRE TARIM | STOK DURUMU", titleAlign: "center", dark: T.dark, mid: T.mid, light: T.light,
    intro: `Depoya girenlerden satılanlar düşülür. Ortalama maliyet nakliye, hammaliye ve diğer giderler dahildir. Hazırlanma: ${new Date().toLocaleDateString("tr-TR")}`,
    introColor: "475569", introItalic: true, kpiFmt: "#,##0.###",
    kpi: [
      ["Depodaki toplam (ton)", { formula: `SUMIF(E${first}:E${last},">0")`, result: r2(stokta.reduce((t, s) => t + s.kalan, 0)) }],
      ["Stok değeri (TL)", { formula: `SUM(H${first}:H${last})`, result: r2(stokta.reduce((t, s) => t + s.deger, 0)) }],
      ["Stoktaki ürün çeşidi", { formula: `COUNTIF(E${first}:E${last},">0")`, result: stokta.length }],
      ["Gider sonrası kâr (TL)", { formula: `SUM(K${first}:K${last})`, result: r2(stok.reduce((t, s) => t + s.net, 0)) }],
    ],
  });
  ws.getCell("D5").numFmt = "#,##0"; ws.getCell("J5").numFmt = "#,##0.00"; ws.getCell("G5").numFmt = "0";
  ws.getCell("A5").numFmt = "#,##0.###";
  ws.mergeCells("A7:M7");
  Object.assign(ws.getCell("A7"), { value: "Durum: Stokta · Azaldı (gelen malın %20'sinden azı kaldı) · Bitti · Eksi stok (satış alımdan fazla, kayıtları kontrol edin).", font: font("475569"), alignment: { vertical: "middle", wrapText: true } });
  ws.getRow(7).height = 22;
  headRow(ws, 8, ["Ürün", "Durum", "Giren (ton)", "Satılan (ton)", "Kalan (ton)", "Kalan %", "Ort. maliyet (TL/ton)", "Stok değeri (TL)", "Ort. satış (TL/ton)", "Satış toplamı (TL)", "Gider sonrası kâr (TL)", "Son alım", "Tedarikçiler"], T.dark, 34);
  stok.forEach((s, i) => {
    const n = first + i;
    const row = ws.getRow(n);
    row.height = 20;
    row.getCell(1).value = s.urun;
    row.getCell(2).value = DURUM_TR[s.durum];
    row.getCell(3).value = r2(s.giren);
    row.getCell(4).value = r2(s.satilan);
    row.getCell(5).value = { formula: `C${n}-D${n}`, result: s.kalan };
    row.getCell(6).value = { formula: `IF(C${n}=0,"",MAX(0,E${n})/C${n})`, result: s.giren ? Math.max(0, s.kalan) / s.giren : "" };
    row.getCell(7).value = s.giren ? r2(s.ortMaliyet) : null;
    row.getCell(8).value = { formula: `IF(OR(G${n}="",E${n}<=0),0,E${n}*G${n})`, result: r2(s.deger) };
    row.getCell(9).value = s.satilan ? r2(s.ortSatis) : null;
    row.getCell(10).value = r2(s.ciro);
    row.getCell(11).value = r2(s.net);
    row.getCell(12).value = toDate(s.sonAlim);
    row.getCell(13).value = [...s.tedarikciler].join(", ");
    const fmts = [null, null, "#,##0.000", "#,##0.000", "#,##0.000", "0%", "#,##0.00", "#,##0.00", "#,##0.00", "#,##0.00", "#,##0.00", "dd.mm.yyyy", null];
    fmts.forEach((f, j) => styleCell(row.getCell(j + 1), [0, 1, 2, 3, 6, 8, 9, 11, 12].includes(j) ? "in" : "out", f, T));
    row.getCell(5).font = font(T.dark, { bold: true });
    const renk = { var: ["E3F1E6", "1F7A3D"], az: ["FBEFD5", "8A5300"], bitti: ["ECEEEB", "6B726D"], eksi: ["FBE4E2", "B3261E"] }[s.durum];
    row.getCell(2).fill = fill(renk[0]); row.getCell(2).font = font(renk[1], { bold: true });
    row.getCell(2).alignment = { horizontal: "center" };
  });
  if (stok.length) {
    const red = { font: { color: { argb: "FFB91C1C" }, bold: true } };
    ws.addConditionalFormatting({ ref: `E${first}:E${last}`, rules: [{ type: "cellIs", operator: "lessThan", formulae: ["0"], style: red }] });
    ws.addConditionalFormatting({ ref: `K${first}:K${last}`, rules: [{ type: "cellIs", operator: "lessThan", formulae: ["0"], style: red }] });
    ws.addConditionalFormatting({ ref: `F${first}:F${last}`, rules: [{ type: "dataBar", minLength: 0, maxLength: 100, cfvo: [{ type: "num", value: 0 }, { type: "num", value: 1 }], color: { argb: "FF5FA37A" }, gradient: false }] });
  }
  ws.autoFilter = { from: { row: 8, column: 1 }, to: { row: 8, column: 13 } };
  pageSetup(ws, 8);
}

function hareketSheet(wb, alimlar, satislar, calcAlim, calcSatis) {
  const T = { dark: "17483B", mid: "285C4D", light: "E8F2EE", inInk: "263B34", inBg: "FFFFFF", outInk: "17483B", outBg: "EDF5F0" };
  const ws = wb.addWorksheet("Hareketler");
  [14, 24, 11, 26, 14, 18, 18, 14].forEach((w, i) => (ws.getColumn(i + 1).width = w));
  ws.mergeCells("A1:H1");
  Object.assign(ws.getCell("A1"), { value: "TÜRSET GÜBRE TARIM | STOK HAREKETLERİ", font: font("FFFFFF", { bold: true, size: 16 }), fill: fill(T.dark), alignment: { vertical: "middle", horizontal: "center" } });
  ws.getRow(1).height = 32;
  ws.mergeCells("A2:H2");
  Object.assign(ws.getCell("A2"), { value: "Ürüne göre gruplanmış tüm alım (+) ve satışlar (−). Bakiye, o tarihte depoda kalan miktardır.", font: font(T.dark), fill: fill(T.light), alignment: { vertical: "middle", wrapText: true } });
  ws.getRow(2).height = 25;
  headRow(ws, 4, ["Ürün", "Firma / müşteri", "İşlem", "", "Tarih", "Miktar (ton)", "Tutar (TL)", "Bakiye (ton)"], T.dark, 30);
  ws.getRow(4).getCell(4).value = "Not";
  const mv = [
    ...alimlar.map((a) => ({ urun: a.urun, kim: a.tedarikci, islem: "Alım", tarih: a.tarih, ton: +a.miktar_ton, tutar: calcAlim(a).toplam, not: a.notlar, ca: a.created_at })),
    ...satislar.map((a) => ({ urun: a.urun, kim: a.musteri, islem: "Satış", tarih: a.tarih, ton: -a.miktar_ton, tutar: calcSatis(a).satisToplam, not: a.notlar, ca: a.created_at })),
  ];
  const k = (v) => String(v || "").trim().toLocaleLowerCase("tr-TR");
  mv.sort((a, b) => k(a.urun).localeCompare(k(b.urun), "tr") || (a.tarih || "").localeCompare(b.tarih || "") || (a.ca || "").localeCompare(b.ca || ""));
  let n = 5, prev = null, bak = 0;
  for (const m of mv) {
    if (k(m.urun) !== prev) { prev = k(m.urun); bak = 0; }
    bak = Math.round((bak + m.ton) * 1000) / 1000;
    const row = ws.getRow(n++);
    row.height = 19;
    [m.urun, m.kim || null, m.islem, m.not || null, toDate(m.tarih), m.ton, r2(m.tutar), bak].forEach((v, i) => (row.getCell(i + 1).value = v));
    [null, null, null, null, "dd.mm.yyyy", "+#,##0.000;−#,##0.000", "#,##0.00", "#,##0.000"].forEach((f, i) => styleCell(row.getCell(i + 1), i === 7 ? "out" : "in", f, T));
    row.getCell(3).font = font(m.ton > 0 ? "1F7A3D" : "B3261E", { bold: true });
    row.getCell(6).font = font(m.ton > 0 ? "1F7A3D" : "B3261E");
  }
  ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: 8 } };
  pageSetup(ws, 4);
  ws.pageSetup.orientation = "portrait";
}

// tur: "alim" -> Depo Maliyeti, "satis" -> Kâr Takibi, "stok" -> Stok Durumu + Hareketler (ayrı dosyalar)
export async function excelIndir({ tur, kayitlar, calc, dosyaAdi, ek = {} }) {
  const ExcelJS = await loadExcelJS();
  const wb = new ExcelJS.Workbook();
  wb.creator = "Türset Gübre Takip";
  wb.created = new Date();
  wb.calcProperties = { fullCalcOnLoad: true };
  if (tur === "alim") depoSheet(wb, kayitlar, calc);
  else if (tur === "satis") karSheet(wb, kayitlar, calc);
  else { stokSheet(wb, kayitlar); hareketSheet(wb, ek.alimlar, ek.satislar, ek.calcAlim, ek.calcSatis); }
  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: dosyaAdi });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

// Sahibinden → Excel — yan panel mantığı (kendi Chrome'unuzda, kendi oturumunuzla çalışır)
const $ = id => document.getElementById(id);
// Excel'de her zaman başta duran sütunlar; geri kalanlar ilanda ne varsa (mülk tipine göre) eklenir
const BAS_SUTUNLAR = ["Ad Soyad", "Telefon", "Fiyat", "İl", "İlçe", "Mahalle", "İlan No", "İlan Tarihi", "Emlak Tipi"];
const SON_SUTUN = "İlan Linki";
// Panelde gösterilen kısa liste (Excel'e tüm alanlar yazılır)
const PANEL_SUTUNLAR = [
  ["Ad Soyad", r => r["Ad Soyad"]], ["Telefon", r => r["Telefon"]], ["Fiyat", r => r["Fiyat"]],
  ["İl", r => r["İl"]], ["İlçe", r => r["İlçe"]], ["Mahalle", r => r["Mahalle"]],
  ["Emlak Tipi", r => r["Emlak Tipi"]], ["m²", r => r["m² (Brüt)"] || r["m²"] || r["m² (Net)"]],
  ["Oda", r => r["Oda Sayısı"] || r["İmar Durumu"]], ["İlan No", r => r["İlan No"]], ["İlan Linki", r => r["İlan Linki"]],
];
// Aynı bilginin farklı mülk tiplerinde farklı yazılan adları
const ALAN_ESLE = { "Krediye Uygunluk": "Krediye Uygun", "Kat sayısı": "Kat Sayısı", "Bina yaşı": "Bina Yaşı" };
const ZORUNLU = ["Ad Soyad", "Telefon", "Fiyat", "İl", "İlçe", "İlan No"];   // boşsa kayda yazılır
const GENISLIK = { "Ad Soyad": 26, "Telefon": 26, "Fiyat": 16, "Mahalle": 22, "İlan Tarihi": 16, "Emlak Tipi": 20,
  "Isıtma": 20, "Mutfak": 18, "Otopark": 20, "Site Adı": 20, "Enerji Kimlik Belgesi": 20, "Tapu Durumu": 18,
  "İmar Durumu": 18, "Yapının Durumu": 18, "İlan Linki": 60 };
// Bilinen alanların Excel'deki sırası (listede olmayan yeni alanlar sona eklenir)
const ALAN_SIRASI = ["m² (Brüt)", "m² (Net)", "m²", "Açık Alan m²", "Arazi m²", "Oda Sayısı", "Salon Sayısı", "Bina Yaşı",
  "Kat Sayısı", "Bulunduğu Kat", "Isıtma", "Banyo Sayısı", "Mutfak", "Balkon", "Asansör", "Otopark", "Eşyalı",
  "Kullanım Durumu", "Site İçerisinde", "Site Adı", "Aidat (TL)", "Depozito (TL)", "Yapı Tipi", "Yapının Durumu", "Zemin Etüdü",
  "İmar Durumu", "m² Fiyatı", "Ada No", "Parsel No", "Pafta No", "Kaks (Emsal)", "Gabari", "Krediye Uygun",
  "Enerji Kimlik Belgesi", "Tapu Durumu", "Kimden", "Takas"];
function excelSutunlari(liste) {
  const var_ = new Set();
  liste.forEach(r => Object.keys(r).forEach(k => { if (!k.startsWith("_")) var_.add(k); }));
  const s = [...BAS_SUTUNLAR, ...ALAN_SIRASI.filter(k => var_.has(k))];
  var_.forEach(k => { if (!s.includes(k) && k !== SON_SUTUN) s.push(k); });
  return [...s, SON_SUTUN];
}

let satirlar = [];
let gorulen = new Set();
let calisiyor = false;
let durFlag = false;
let devamCoz = null, devamRed = null;

class Durdur extends Error {}
const uyu = ms => new Promise(r => setTimeout(r, ms));
const rast = (a, b) => a + Math.random() * (b - a);

// ------------------------------------------------------------ arayüz
function durum(m, renk = "#1a1a1a") { $("durum").textContent = m; $("durum").style.color = renk; }
function log(m) {
  const t = new Date().toLocaleTimeString("tr-TR");
  $("log").textContent += `[${t}] ${m}\n`;
  $("log").scrollTop = $("log").scrollHeight;
}
function satirEkle(s) {
  const tr = document.createElement("tr");
  PANEL_SUTUNLAR.forEach(([, al]) => { const td = document.createElement("td"); td.textContent = al(s) || ""; tr.appendChild(td); });
  tr.title = s["İlan Linki"];
  tr.ondblclick = () => chrome.tabs.create({ url: s["İlan Linki"], active: true });
  $("govde").appendChild(tr);
  tr.scrollIntoView({ block: "nearest" });
  $("sayac").textContent = `${satirlar.length} ilan`;
}
function kaydet() { chrome.storage.local.set({ satirlar }); bekleyenGoster(); }

// ------------------------------------------------------------ Emlak Analiz uygulamasına otomatik gönderim
// Uygulama bu bilgisayarda açıkken http://127.0.0.1:47321 adresinde bekler.
const UYGULAMA = "http://127.0.0.1:47321/api/eklenti";
let bag = { anahtar: "", oto: true };
let gonderimde = false, gonderZaman = null;
const temizSatir = r => { const o = {}; for (const [k, v] of Object.entries(r)) if (!k.startsWith("_")) o[k] = v; return o; };
function bekleyenGoster() {
  const n = satirlar.filter(r => !r._g).length;
  $("bagOzet").textContent = bag.anahtar ? (n ? `· ${n} ilan bekliyor` : "· hepsi gönderildi") : "· ayarlanmadı";
}
function bagIsik(renk, yazi) {
  $("bagIsik").textContent = { yesil: "🟢", kirmizi: "🔴", sari: "🟡", gri: "⚪" }[renk];
  $("bagDurum").textContent = yazi;
}
async function uygulamayaGonder(liste) {
  const r = await fetch(UYGULAMA, { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ anahtar: bag.anahtar, satirlar: liste }) });
  if (r.status === 401) throw new Error("ANAHTAR");
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}
async function senkronEt(elle) {
  if (gonderimde || !bag.anahtar || (!bag.oto && !elle)) return;
  const bekleyen = satirlar.filter(r => !r._g);
  if (!bekleyen.length) { if (elle) bagIsik("yesil", "Gönderilecek yeni ilan yok."); bekleyenGoster(); return; }
  gonderimde = true;
  try {
    for (let i = 0; i < bekleyen.length; i += 200) {
      const parca = bekleyen.slice(i, i + 200);
      await uygulamayaGonder(parca.map(temizSatir));
      parca.forEach(r => (r._g = 1));
    }
    kaydet();
    bagIsik("yesil", `Bağlı · ${bekleyen.length} ilan uygulamaya gönderildi (${new Date().toLocaleTimeString("tr-TR")})`);
  } catch (e) {
    if (e.message === "ANAHTAR") bagIsik("kirmizi", "Eşleştirme anahtarı yanlış. Emlak Analiz › Ayarlar'daki anahtarı kopyalayın.");
    else bagIsik("sari", "Emlak Analiz açık değil. İlanlar bekletiliyor; uygulama açılınca otomatik gönderilecek.");
  }
  gonderimde = false;
  bekleyenGoster();
}
function senkronPlanla() { clearTimeout(gonderZaman); gonderZaman = setTimeout(() => senkronEt(false), 1500); }
async function baglantiTest() {
  bag.anahtar = $("bagAnahtar").value.trim().toUpperCase();
  chrome.storage.local.set({ bag });
  if (!bag.anahtar) { bagIsik("gri", "Anahtar girilmedi."); bekleyenGoster(); return; }
  try {
    await uygulamayaGonder([]);
    bagIsik("yesil", "Bağlantı başarılı. Okunan ilanlar uygulamaya otomatik gönderilecek.");
    senkronEt(false);
  } catch (e) {
    if (e.message === "ANAHTAR") bagIsik("kirmizi", "Eşleştirme anahtarı yanlış.");
    else bagIsik("sari", "Emlak Analiz şu an açık değil. Uygulamayı açıp tekrar deneyin; bu arada ilanlar bekletilir.");
  }
  bekleyenGoster();
}
$("bagTest").onclick = baglantiTest;
$("bagAnahtar").onkeydown = e => { if (e.key === "Enter") baglantiTest(); };
$("bagOto").onchange = e => { bag.oto = e.target.checked; chrome.storage.local.set({ bag }); if (bag.oto) senkronEt(false); };
$("bagGonder").onclick = () => senkronEt(true);
setInterval(() => { if (satirlar.some(r => !r._g)) senkronEt(false); }, 20000);
function butonlar() {
  $("baslat").disabled = calisiyor;
  $("durdur").disabled = !calisiyor;
  $("temizle").disabled = calisiyor;
}

function basligiKur() {
  $("baslik").innerHTML = "";
  PANEL_SUTUNLAR.forEach(([ad]) => { const th = document.createElement("th"); th.textContent = ad; $("baslik").appendChild(th); });
}

async function yukle() {
  basligiKur();
  const s = await chrome.storage.local.get(["satirlar", "url", "min", "max", "maxSayfa", "bag"]);
  if (s.bag) bag = { ...bag, ...s.bag };
  $("bagAnahtar").value = bag.anahtar || "";
  $("bagOto").checked = bag.oto !== false;
  if (!bag.anahtar) $("baglanti").open = true;
  satirlar = s.satirlar || [];
  satirlar.forEach(r => { if (r.Link && !r["İlan Linki"]) { r["İlan Linki"] = r.Link; delete r.Link; }
    if (r["Mülk Tipi"] && !r["Emlak Tipi"]) { r["Emlak Tipi"] = r["Mülk Tipi"]; delete r["Mülk Tipi"]; } gorulen.add(r["İlan Linki"]); satirEkle(r); });
  if (s.url) $("url").value = s.url;
  if (s.min) $("min").value = s.min;
  if (s.max) $("max").value = s.max;
  if (s.maxSayfa) $("maxSayfa").value = s.maxSayfa;
  $("sayac").textContent = `${satirlar.length} ilan`;
}

function devamBekle(mesaj) {
  durum(mesaj, "#e65100");
  $("devam").disabled = false;
  $("devam").classList.add("aktif");
  return new Promise((coz, red) => { devamCoz = coz; devamRed = red; });
}
$("devam").onclick = () => {
  $("devam").disabled = true;
  $("devam").classList.remove("aktif");
  durum("Devam ediliyor...");
  if (devamCoz) { const c = devamCoz; devamCoz = devamRed = null; c(); }
};
$("durdur").onclick = () => {
  durFlag = true;
  durum("Durduruluyor...", "#c62828");
  if (devamRed) { const r = devamRed; devamCoz = devamRed = null; r(new Durdur()); }
};
$("indir").onclick = () => {
  if (!satirlar.length) { durum("Tabloda henüz veri yok."); return; }
  const sut = excelSutunlari(satirlar);
  const blob = xlsxOlustur(sut, satirlar, sut.map(c => GENISLIK[c] || 14));
  const a = document.createElement("a");
  const d = new Date(), p = n => String(n).padStart(2, "0");
  a.href = URL.createObjectURL(blob);
  a.download = `sahibinden_${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};
$("tani").onclick = async () => {
  const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!t || !(t.url || "").includes("/ilan/")) { durum("Önce bir ilan sayfasını açık sekme yapın, sonra tekrar basın.", "#e65100"); return; }
  try {
    const metin = await calistir(t.id, sayfaYapisi);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([metin], { type: "text/plain;charset=utf-8" }));
    a.download = "sahibinden_sayfa_yapisi.txt";
    a.click();
    durum("Sayfa yapısı indirildi. Bu .txt dosyasını Claude'a gönderin.", "#2e7d32");
  } catch (e) { durum("Sayfa okunamadı: " + e.message, "#c62828"); }
};
$("temizle").onclick = () => {
  if (calisiyor || !confirm("Tablodaki tüm veriler silinsin mi?")) return;
  satirlar = []; gorulen = new Set(); $("govde").innerHTML = ""; $("sayac").textContent = "0 ilan"; kaydet();
};

// ------------------------------------------------------------ bekleme
async function bekle(sn, etiket) {
  const bitis = Date.now() + sn * 1000;
  while (Date.now() < bitis) {
    if (durFlag) throw new Durdur();
    $("geri").textContent = `${etiket}: ${Math.ceil((bitis - Date.now()) / 1000)} sn`;
    await uyu(250);
  }
  $("geri").textContent = "";
}
function kontrol() { if (durFlag) throw new Durdur(); }

// ------------------------------------------------------------ sekme yardımcıları
async function calistir(tabId, func, args = []) {
  const [r] = await chrome.scripting.executeScript({ target: { tabId }, func, args });
  return r ? r.result : undefined;
}
async function yuklenmeyiBekle(tabId, ms = 45000) {
  const bitis = Date.now() + ms;
  while (Date.now() < bitis) {
    kontrol();
    const t = await chrome.tabs.get(tabId).catch(() => null);
    if (!t) return false;
    if (t.status === "complete") { await uyu(rast(500, 1300)); return true; }
    await uyu(400);
  }
  return false;
}

// --- sayfa içinde çalışan fonksiyonlar (kendi başlarına olmalılar)
function sayfaBilgisi() {
  return { baslik: document.title || "", metin: (document.body ? document.body.innerText : "").slice(0, 4000) };
}
function listeLinkleri() {
  let el = [...document.querySelectorAll("tr.searchResultsItem a.classifiedTitle, tr.searchResultsItem td.searchResultsTitleValue a")];
  if (!el.length) el = [...document.querySelectorAll("#searchResultsTable a[href*='/ilan/']")];
  const out = [];
  el.forEach(a => {
    if (!a.href || !a.href.includes("/ilan/")) return;
    const u = a.href.split("?")[0].split("#")[0];
    if (!out.includes(u)) out.push(u);
  });
  return out;
}
function ilanaKaydir(link) {
  const yol = new URL(link).pathname;
  const a = document.querySelector(`a[href*="${yol}"]`);
  if (a) a.scrollIntoView({ behavior: "smooth", block: "center" });
  return !!a;
}
async function insanGibiKaydir(adet) {
  const u = ms => new Promise(r => setTimeout(r, ms));
  for (let i = 0; i < adet; i++) {
    window.scrollBy({ top: 250 + Math.random() * 350, behavior: "smooth" });
    await u(600 + Math.random() * 1500);
  }
  if (Math.random() < 0.35) {
    window.scrollBy({ top: -(300 + Math.random() * 500), behavior: "smooth" });
    await u(500 + Math.random() * 900);
  }
  return true;
}
// İlan sayfasını okur (sahibinden'in güncel yapısına göre + yedek yöntemler).
async function detayOku() {
  const uyu = ms => new Promise(r => setTimeout(r, ms));
  const temiz = s => (s || "").replace(/\s+/g, " ").trim();
  const metin = e => (e ? temiz(e.innerText || e.textContent) : "");
  const q = s => document.querySelector(s);

  // Sahibinden bazı bilgileri (ad, telefon) düz yazı yerine CSS ::before/::after
  // içeriği veya data-content özelliği ile gösteriyor. Bu fonksiyon hepsini dener.
  const gorunen = el => {
    if (!el) return "";
    const t = metin(el);
    if (t) return t;
    for (const n of [el, ...el.querySelectorAll("*")]) {
      const dc = n.getAttribute && n.getAttribute("data-content");
      if (dc && temiz(dc)) return temiz(dc);
      for (const ps of ["::before", "::after"]) {
        const c = getComputedStyle(n, ps).content;
        if (c && c !== "none" && c !== "normal") {
          const v = temiz(c.replace(/^["']|["']$/g, "").replace(/\\(["'])/g, "$1"));
          if (v) return v;
        }
      }
    }
    return "";
  };
  const ilkGorunen = (...sec) => { for (const s of sec) { const v = gorunen(q(s)); if (v) return v; } return ""; };

  // --- ilan bilgileri (dl > dt/dd veya li > strong/span)
  const bilgiler = {};
  const dtler = document.querySelectorAll(".classifiedInfoList dt");
  (dtler.length ? dtler : document.querySelectorAll("dl dt")).forEach(dt => {
    const k = metin(dt).replace(/:$/, ""), dd = dt.nextElementSibling;
    if (k && dd && !(k in bilgiler)) bilgiler[k] = metin(dd);
  });
  document.querySelectorAll(".classifiedInfoList li").forEach(li => {
    const k = li.querySelector("strong"), v = li.querySelector("span");
    if (k && !(metin(k) in bilgiler)) bilgiler[metin(k).replace(/:$/, "")] = metin(v);
  });

  // --- fiyat
  const PARA = /\d{1,3}(?:[.,]\d{3})+(?:,\d+)?\s?(?:TL|USD|EUR|GBP|\$|€)|\d+\s?(?:TL|USD|EUR|GBP)/;
  let fiyat = "";
  const fiyatEl = q(".classifiedPriceValue, .classifiedInfo > h3, .classifiedInfo h3, .classified-price-wrapper");
  if (fiyatEl) { const m = metin(fiyatEl).match(PARA); fiyat = m ? m[0] : temiz((fiyatEl.innerText || "").split("\n")[0]); }
  if (!fiyat) { const v = q("#favoriteClassifiedPrice"); if (v) fiyat = temiz(v.value); }

  // --- konum
  let konum = [...document.querySelectorAll(".classifiedLocation a, .classifiedInfo h2 a")].map(metin).filter(Boolean);
  if (konum.length < 2) {
    for (const e of document.querySelectorAll(".classifiedLocation, .classifiedInfo h2, [class*='location']")) {
      const p = metin(e).split("/").map(temiz).filter(Boolean);
      if (p.length >= 2 && p.length <= 4 && p.every(x => x.length > 1 && x.length < 40)) { konum = p; break; }
    }
  }

  // --- ad soyad (sayfa başındaki kendi hesap adınız .name-surname OLMAMALI)
  const ad = ilkGorunen(".classifiedUserContent .username-info-area h5", ".username-info-area h5",
                        ".username-info-area", ".storeBox .storeInfo h5", ".storeInfo h5", ".storeInfo .store-name");

  // --- telefon(lar)
  const TEL = /(?:\+?90[\s-]?)?(?:0\s?)?\(?[2-5]\d{2}\)?[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}/;
  const telBul = () => {
    const out = [];
    document.querySelectorAll("#phoneInfoPart li, .userContactInfo li").forEach(li => {
      const v = gorunen(li.querySelector(".pretty-phone-part")) || gorunen(li.querySelector("span"));
      const m = v.match(TEL);
      if (m) {
        const etiket = metin(li.querySelector("strong"));
        out.push(etiket ? `${etiket}: ${temiz(m[0])}` : temiz(m[0]));
      }
    });
    if (!out.length) {
      document.querySelectorAll("a[href^='tel:']").forEach(a => out.push(temiz(a.getAttribute("href").slice(4))));
      document.querySelectorAll(".classifiedUserBox [data-content], .userContactInfo [data-content]").forEach(e => {
        const m = (e.getAttribute("data-content") || "").match(TEL);
        if (m) out.push(temiz(m[0]));
      });
    }
    return [...new Set(out)];
  };
  let tel = telBul();
  if (!tel.length) {
    const goster = [...document.querySelectorAll(".classifiedUserBox a, .classifiedUserBox button, .classifiedUserBox span[role='button']")]
      .find(b => /göster|numarayı gör/i.test(metin(b))
        && !(b.tagName === "A" && b.getAttribute("href") && !/^(#|javascript:)/i.test(b.getAttribute("href"))));
    if (goster) { goster.click(); await uyu(1500 + Math.random() * 1000); tel = telBul(); }
  }

  // --- mülk tipi
  let tip = bilgiler["Emlak Tipi"] || "";
  if (!tip) {
    const m = (document.title || "").match(/ - ([^-]+?) İlanları sahibinden/);
    if (m) tip = temiz(m[1]);
  }
  if (!tip) {
    const m = location.pathname.match(/\/ilan\/emlak-([a-z]+)-(satilik|kiralik|devren-satilik|devren-kiralik|gunluk-kiralik)-/);
    if (m) tip = { satilik: "Satılık", kiralik: "Kiralık", "devren-satilik": "Devren Satılık", "devren-kiralik": "Devren Kiralık", "gunluk-kiralik": "Günlük Kiralık" }[m[2]]
               + " " + ({ konut: "Konut", isyeri: "İşyeri", arsa: "Arsa", bina: "Bina" }[m[1]] || m[1]);
  }

  return {
    hazir: !!(fiyat || q(".classifiedDetailTitle, .classifiedInfoList")),
    "İlan No": bilgiler["İlan No"] || metin(q("#classifiedId")) || ((location.pathname.match(/-(\d{6,})(?:\/|$)/) || [])[1] || ""),
    "İlan Tarihi": bilgiler["İlan Tarihi"] || "",
    "Ad Soyad": ad,
    "Telefon": tel.join(" | "),
    "İl": konum[0] || "", "İlçe": konum[1] || "", "Mahalle": konum[2] || "",
    "Fiyat": fiyat,
    "Emlak Tipi": tip,
    bilgiler,
  };
}

// Sorun giderme: açık ilan sayfasının yapısını özetler
function sayfaYapisi() {
  const ozet = (el, n = 6000) => {
    if (!el) return "";
    const k = el.cloneNode(true);
    k.querySelectorAll("script, style, svg, img, noscript, iframe").forEach(x => x.remove());
    return k.outerHTML.replace(/\s+/g, " ").slice(0, n);
  };
  const bolum = (ad, icerik) => `\n===== ${ad} =====\n${icerik}\n`;
  let out = bolum("URL", location.href) + bolum("BAŞLIK", document.title);
  out += bolum("classifiedInfo", ozet(document.querySelector(".classifiedInfo, [class*='classifiedInfo']"), 12000));
  const emlakTipi = [...document.querySelectorAll("*")].find(e => e.children.length === 0 && /^Emlak Tipi/.test((e.textContent || "").trim()));
  out += bolum("Emlak Tipi çevresi", ozet(emlakTipi && emlakTipi.parentElement && emlakTipi.parentElement.parentElement, 3000));
  const dugme = [...document.querySelectorAll("a, button")].find(b => /mesaj gönder|soru sor|telefon/i.test(b.textContent || ""));
  let e = dugme; for (let i = 0; i < 4 && e && e.parentElement; i++) e = e.parentElement;
  out += bolum("Satıcı kutusu", ozet(e, 8000));
  out += bolum("Başlıklar", [...document.querySelectorAll("h1,h2,h3,h4,h5")].slice(0, 40)
    .map(h => `${h.tagName}.${h.className}: ${(h.innerText || "").replace(/\s+/g, " ").slice(0, 120)}`).join("\n"));
  out += bolum("Breadcrumb adayları", [...document.querySelectorAll("a[href]")].slice(0, 400)
    .map(a => a.getAttribute("href")).filter(h => /^\/(satilik|kiralik|emlak|kategori)/.test(h || "")).slice(0, 30).join("\n"));
  return out;
}
function sonrakiTikla() {
  const el = document.querySelector("a.prevNextBut[title='Sonraki'], a[title='Sonraki']");
  if (!el) return false;
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  setTimeout(() => el.click(), 700 + Math.random() * 800);
  return true;
}

const ENGEL = ["olağan dışı", "olagan disi", "robot olmadığ", "güvenlik doğrulama", "just a moment",
  "bir dakika lütfen", "bağlantınızın güvenli", "verify you are human", "access denied", "captcha"];
function engelMi(b) {
  if (!b) return false;
  const s = (b.baslik + " " + b.metin).toLowerCase();
  return ENGEL.some(e => s.includes(e));
}
async function engelKontrol(tabId) {
  for (let i = 0; i < 5; i++) {
    let b = null;
    try { b = await calistir(tabId, sayfaBilgisi); } catch (e) { return true; }
    if (!engelMi(b)) return true;
    await chrome.tabs.update(tabId, { active: true });
    await devamBekle("Doğrulama istendi. Sayfadaki doğrulamayı tamamlayın, sonra “Devam Et”e basın.");
    await yuklenmeyiBekle(tabId);
  }
  return false;
}

// ------------------------------------------------------------ ana akış
async function baslat() {
  const url = $("url").value.trim().replace(/^"|"$/g, "");
  if (!url.includes("sahibinden.com")) { durum("Geçerli bir sahibinden.com arama linki yapıştırın.", "#c62828"); return; }
  let mn = +$("min").value || 5, mx = +$("max").value || 12;
  if (mn > mx) [mn, mx] = [mx, mn];
  const maxSayfa = +$("maxSayfa").value || 50;
  chrome.storage.local.set({ url, min: mn, max: mx, maxSayfa });

  calisiyor = true; durFlag = false; butonlar();
  let listeId = null;
  try {
    // Açık sahibinden sekmesi varsa onu kullan, yoksa yeni sekme aç
    const [aktif] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (aktif && aktif.url && aktif.url.includes("sahibinden.com") && !aktif.url.includes("/ilan/")) {
      listeId = aktif.id;
      if (aktif.url !== url) await chrome.tabs.update(listeId, { url });
    } else {
      listeId = (await chrome.tabs.create({ url, active: true })).id;
    }
    await devamBekle("Açılan sekmede Cloudflare doğrulamasını ve sahibinden girişini yapın (zaten girişliyseniz gerek yok). Hazır olunca “Devam Et”e basın.");

    // Kullanıcı giriş için başka sayfaya gittiyse arama sayfasına geri dön
    let liste = await chrome.tabs.get(listeId).catch(() => null);
    if (!liste) liste = await chrome.tabs.create({ url, active: true });
    listeId = liste.id;
    if (!(liste.url || "").includes("sahibinden.com") || (liste.url || "").includes("/giris") || (liste.url || "").includes("secure.")) {
      await chrome.tabs.update(listeId, { url, active: true });
    } else {
      await chrome.tabs.update(listeId, { active: true });
    }

    for (let s = 1; s <= maxSayfa; s++) {
      kontrol();
      await yuklenmeyiBekle(listeId);
      await engelKontrol(listeId);
      const linkler = (await calistir(listeId, listeLinkleri) || []).filter(l => !gorulen.has(l));
      if (!linkler.length) { log(`Sayfa ${s}: yeni ilan yok, bitiriliyor.`); break; }
      await calistir(listeId, insanGibiKaydir, [Math.floor(rast(1, 3))]);

      // 1) ilanları yeni sekmelerde aç
      const listeSekme = await chrome.tabs.get(listeId);
      const sekmeler = [];
      for (let i = 0; i < linkler.length; i++) {
        kontrol();
        const link = linkler[i];
        gorulen.add(link);
        durum(`Sayfa ${s}: ilanlar yeni sekmelerde açılıyor (${i + 1}/${linkler.length})`);
        await calistir(listeId, ilanaKaydir, [link]).catch(() => {});
        await uyu(rast(400, 1200));
        const t = await chrome.tabs.create({ url: link, active: false, openerTabId: listeId, index: listeSekme.index + 1 + i });
        sekmeler.push({ link, id: t.id });
        if (i < linkler.length - 1) await bekle(rast(mn, mx), "Sonraki sekme");
      }

      // 2) sekmelere tek tek girip oku
      for (let j = 0; j < sekmeler.length; j++) {
        kontrol();
        const { link, id } = sekmeler[j];
        durum(`Sayfa ${s}: sekmeler okunuyor (${j + 1}/${sekmeler.length})`);
        try {
          await chrome.tabs.update(id, { active: true });
          await yuklenmeyiBekle(id);
          await engelKontrol(id);
          let d = await calistir(id, detayOku);
          for (let k = 0; k < 10 && d && !d.hazir; k++) { await uyu(1000); d = await calistir(id, detayOku); }
          if (!d || !d.hazir) throw new Error("ilan içeriği bulunamadı");
          await calistir(id, insanGibiKaydir, [Math.floor(rast(1, 4))]);
          const satir = {};
          for (const c of ["Ad Soyad", "Telefon", "Fiyat", "İl", "İlçe", "Mahalle"]) satir[c] = d[c] || "";
          for (const [k, v] of Object.entries(d.bilgiler || {})) satir[ALAN_ESLE[k] || k] = v;
          for (const c of ["İlan No", "İlan Tarihi", "Emlak Tipi"]) if (!satir[c]) satir[c] = d[c] || "";
          satir["İlan Linki"] = link;
          satirlar.push(satir);
          satirEkle(satir);
          senkronPlanla();
          const eksik = ZORUNLU.filter(c => !satir[c]);
          if (eksik.length) log(`Eksik alan (${eksik.join(", ")}): ${link}`);
          kaydet();
        } catch (e) {
          if (e instanceof Durdur) throw e;
          log(`Okunamadı: ${link} (${e.message})`);
        }
        if (j < sekmeler.length - 1) await bekle(rast(1.5, 4), "Sonraki sekmeye geçiliyor");
      }

      // 3) sekmeleri kapat, listeye dön
      await chrome.tabs.remove(sekmeler.map(x => x.id)).catch(() => {});
      await chrome.tabs.update(listeId, { active: true });
      log(`Sayfa ${s} tamamlandı (${satirlar.length} ilan).`);

      // 4) sonraki sayfa
      if (s === maxSayfa) break;
      await bekle(rast(mn, mx), "Sonraki sayfaya geçiliyor");
      const onceki = (await chrome.tabs.get(listeId)).url;
      if (!(await calistir(listeId, sonrakiTikla))) { log("Son sayfaya gelindi."); break; }
      for (let k = 0; k < 30; k++) {           // sayfa değişene kadar bekle
        await uyu(500);
        const t = await chrome.tabs.get(listeId);
        if (t.url !== onceki || t.status === "loading") break;
      }
    }
    durum("Tamamlandı. “Excel İndir” ile dosyayı alabilirsiniz.", "#2e7d32");
  } catch (e) {
    if (e instanceof Durdur) durum("Durduruldu. Toplanan veriler tabloda.", "#c62828");
    else { durum("Hata oluştu, ayrıntı aşağıda.", "#c62828"); log(e.stack || String(e)); }
  } finally {
    calisiyor = false; durFlag = false; butonlar();
    $("devam").disabled = true; $("devam").classList.remove("aktif");
    $("geri").textContent = "";
    kaydet();
  }
}

$("baslat").onclick = baslat;
yukle().then(() => { butonlar(); bekleyenGoster(); if (bag.anahtar) baglantiTest(); });

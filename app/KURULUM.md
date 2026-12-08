# Türset Gübre Takip: kurulum

Uygulama iki Excel'in yerini alır: **Alım** (depoya giriş maliyeti) ve **Satış** (kâr takibi).
Üstüne iki ek getirir: satışta maliyet depodan otomatik gelir ve **Stok** ekranında her ürünün kalan tonu, ortalama maliyeti, stok değeri ve alım/satış geçmişi görünür.
**Alım** ve **Satış** sayfalarındaki **Excel indir** düğmeleri, verileri firmanın eski Excel düzeninde ayrı ayrı iki dosya olarak indirir.

`config.js` boşken uygulama **deneme modunda** çalışır: veriler yalnızca o tarayıcıda durur.
Birden fazla cihazdan ortak kullanım için aşağıdaki iki adım gerekir. İkisi de ücretsizdir.

## 1. Veritabanı (Supabase, ~10 dk)

1. https://supabase.com adresinde hesap aç ve **New project** oluştur (bölge: Frankfurt / eu-central-1).
2. Soldan **SQL Editor > New query**: `supabase/schema.sql` dosyasının tamamını yapıştır, **Run**.
   Ardından yeni bir sorguda `supabase/002_proforma.sql` için de aynısını yap (proforma ekranı için).
3. **Authentication > Sign In / Providers**: "Allow new users to sign up" seçeneğini **kapat**. Böylece yalnızca senin eklediğin kişiler girebilir.
4. **Authentication > Users > Add user > Create new user**: her kullanıcı için e-posta ve şifre gir ("Auto confirm" işaretli olsun).
5. **Project Settings > API**: `Project URL` ve `anon public` anahtarını `config.js` içine yapıştır.
   (anon anahtarı gizli değildir; verileri koruyan, 2. adımdaki giriş zorunluluğudur.)

## 2. Yayına alma (Netlify, ~2 dk)

1. https://app.netlify.com/drop adresini aç.
2. Bu `app` klasörünü sayfaya sürükle. Birkaç saniyede `https://...netlify.app` adresi verilir.
3. Telefonda bu adresi aç, sonra tarayıcı menüsünden **Ana ekrana ekle**. Uygulama gibi açılır.

Güncelleme gerekirse klasörü aynı siteye yeniden sürüklemek yeterlidir.

## Proforma

**Proforma** sekmesinden teklif hazırlanır; **Kaydet ve yazdır** A4 çıktıyı açar, yazdır penceresinde
"PDF olarak kaydet" seçilerek WhatsApp/e-posta ile gönderilebilir. Satıcı ve banka bilgileri
**Firma bilgileri** düğmesinden bir kez girilir.

## Not

- Fiyatlar KDV hariç girilir; hesaplar Excel'deki formüllerle birebir aynıdır.
- Adrese `?demo` eklenirse (ör. `https://.../?demo`) gerçek veriye dokunmadan deneme modunda açılır.
- Supabase'in ücretsiz planında, proje 1 hafta hiç kullanılmazsa duraklatılır; panelden tek tıkla yeniden açılır. Düzenli kullanımda sorun olmaz.
- Yedek için ara ara iki sayfadaki **Excel indir** düğmesiyle dışa aktarın.

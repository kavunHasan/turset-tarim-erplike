-- Türset Gübre takip uygulaması: veritabanı şeması
-- Supabase panelinde: SQL Editor > New query > bu dosyanın tamamını yapıştır > Run

-- Depoya giriş (alım) kayıtları: eski "Depo Maliyet Takibi" Excel'i
create table if not exists public.alimlar (
  id          uuid primary key default gen_random_uuid(),
  tarih       date not null default current_date,
  tedarikci   text not null default '',
  urun        text not null,
  miktar_ton  numeric(14,3) not null check (miktar_ton > 0),
  alis_ton    numeric(14,2) not null check (alis_ton >= 0),   -- TL/ton, KDV hariç
  nakliye     numeric(14,2) not null default 0,               -- TL, satırın tamamı
  hammaliye   numeric(14,2) not null default 0,
  diger       numeric(14,2) not null default 0,
  notlar      text not null default '',
  created_at  timestamptz not null default now(),
  created_by  uuid default auth.uid()
);

-- Satış kayıtları: eski "Kâr Takibi" Excel'i
create table if not exists public.satislar (
  id          uuid primary key default gen_random_uuid(),
  tarih       date not null default current_date,
  musteri     text not null default '',
  urun        text not null,
  miktar_ton  numeric(14,3) not null check (miktar_ton > 0),
  alis_ton    numeric(14,2) not null check (alis_ton >= 0),   -- maliyet TL/ton (depodan otomatik gelir, değiştirilebilir)
  satis_ton   numeric(14,2) not null check (satis_ton >= 0),  -- TL/ton, KDV hariç
  ek_gider    numeric(14,2) not null default 0,               -- bu satışa ait nakliye vb.
  notlar      text not null default '',
  created_at  timestamptz not null default now(),
  created_by  uuid default auth.uid()
);

create index if not exists alimlar_tarih_idx  on public.alimlar (tarih desc);
create index if not exists satislar_tarih_idx on public.satislar (tarih desc);

-- Güvenlik: yalnızca giriş yapmış kullanıcılar okuyup yazabilir.
-- Kullanıcıları sen eklersin (Authentication > Users > Add user); herkes aynı ortak veriyi görür.
alter table public.alimlar  enable row level security;
alter table public.satislar enable row level security;

drop policy if exists "girisli kullanici - alimlar" on public.alimlar;
create policy "girisli kullanici - alimlar" on public.alimlar
  for all to authenticated using (true) with check (true);

drop policy if exists "girisli kullanici - satislar" on public.satislar;
create policy "girisli kullanici - satislar" on public.satislar
  for all to authenticated using (true) with check (true);

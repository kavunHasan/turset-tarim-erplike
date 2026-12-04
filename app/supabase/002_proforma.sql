-- Proforma fatura eklentisi
-- Supabase panelinde: SQL Editor > New query > bu dosyanın tamamını yapıştır > Run

-- Proformalar: kalemler JSON listesi olarak tutulur
create table if not exists public.proformalar (
  id              uuid primary key default gen_random_uuid(),
  no              text not null unique,               -- PF-2026-0001
  tarih           date not null default current_date, -- düzenleme tarihi
  gecerlilik      date,
  alici_unvan     text not null default '',
  alici_adres     text not null default '',
  alici_vergi     text not null default '',           -- vergi dairesi / VKN-TCKN
  alici_iletisim  text not null default '',           -- telefon / ilgili kişi
  kalemler        jsonb not null default '[]'::jsonb, -- [{aciklama, miktar, birim, fiyat, kdv}]
  nakliye_diger   numeric(14,2) not null default 0,
  teslim_yeri     text not null default '',
  teslim_tarihi   text not null default '',
  nakliye_durum   text not null default '',           -- dahil / hariç
  odeme           text not null default '',           -- ödeme şekli / vade
  havale_aciklama text not null default '',
  notlar          text not null default '',
  created_at      timestamptz not null default now(),
  created_by      uuid default auth.uid()
);
create index if not exists proformalar_tarih_idx on public.proformalar (tarih desc);

-- Firma (satıcı) ve banka bilgileri: tek satır
create table if not exists public.ayarlar (
  id    int primary key default 1 check (id = 1),
  veri  jsonb not null default '{}'::jsonb
);
insert into public.ayarlar (id, veri) values (1, '{}'::jsonb) on conflict (id) do nothing;

alter table public.proformalar enable row level security;
alter table public.ayarlar     enable row level security;

drop policy if exists "girisli kullanici - proformalar" on public.proformalar;
create policy "girisli kullanici - proformalar" on public.proformalar
  for all to authenticated using (true) with check (true);

drop policy if exists "girisli kullanici - ayarlar" on public.ayarlar;
create policy "girisli kullanici - ayarlar" on public.ayarlar
  for all to authenticated using (true) with check (true);

-- =====================================================================
--  SISTEM TIKET "YANG JADI KORBAN" · jalankan SELURUH file ini di
--  Supabase → SQL Editor → New query → Run
-- =====================================================================
create extension if not exists pgcrypto;

create table if not exists sessions(
  id text primary key, label text not null, day text not null, time text not null,
  capacity int not null default 350, price int not null default 10000,
  is_open boolean not null default true,
  requires_full text[] not null default '{}',   -- sesi ini baru bisa dibeli kalau sesi-sesi ini PENUH
  sort int not null default 0);

create table if not exists orders(
  id uuid primary key default gen_random_uuid(), code text unique not null,
  session_id text references sessions(id), name text not null, wa text not null,
  qty int not null check (qty between 1 and 20), amount int not null,
  status text not null default 'pending' check (status in ('pending','paid','rejected')),
  created_at timestamptz not null default now(), paid_at timestamptz);

create table if not exists tickets(
  id uuid primary key default gen_random_uuid(),
  order_id uuid references orders(id) on delete cascade,
  code text unique not null, used_at timestamptz);

alter table sessions enable row level security;
alter table orders   enable row level security;
alter table tickets  enable row level security;
drop policy if exists adm_s on sessions; drop policy if exists adm_o on orders; drop policy if exists adm_t on tickets;
create policy adm_s on sessions for all to authenticated using (true) with check (true);
create policy adm_o on orders   for all to authenticated using (true) with check (true);
create policy adm_t on tickets  for all to authenticated using (true) with check (true);

-- kursi terpakai = lunas + pesanan menunggu bayar yang usianya < 120 menit
create or replace function taken(sid text) returns int language sql stable as $$
  select coalesce(sum(qty),0)::int from orders where session_id=sid and
  (status='paid' or (status='pending' and created_at > now() - interval '120 minutes')) $$;

create or replace function get_sessions() returns json language sql stable security definer set search_path=public as $$
  select coalesce(json_agg(r order by sort),'[]'::json) from (
    select s.id,s.label,s.day,s.time,s.capacity,s.price,s.is_open,s.sort,taken(s.id) as taken,
      (s.is_open and not exists(select 1 from sessions q where q.id=any(s.requires_full) and taken(q.id)<q.capacity)) as bookable
    from sessions s) r $$;

create or replace function place_order(p_session text,p_name text,p_wa text,p_qty int) returns json
language plpgsql security definer set search_path=public as $$
declare s sessions; t int; amt int; v_code text; uc int; tries int:=0; oid uuid; i int;
begin
  if length(trim(p_name))<2 or length(regexp_replace(p_wa,'\D','','g'))<9 then raise exception 'Nama dan nomor WhatsApp wajib diisi'; end if;
  if p_qty<1 or p_qty>6 then raise exception 'Jumlah tiket 1 sampai 6 per pesanan'; end if;
  select * into s from sessions where id=p_session for update;
  if not found then raise exception 'Sesi tidak ditemukan'; end if;
  if not s.is_open then raise exception 'Sesi ini belum dibuka'; end if;
  if exists(select 1 from sessions q where q.id=any(s.requires_full) and taken(q.id)<q.capacity) then
    raise exception 'Sesi ini baru dibuka setelah sesi sebelumnya penuh'; end if;
  t:=taken(s.id);
  if t+p_qty>s.capacity then raise exception 'Sisa kursi tinggal %', s.capacity-t; end if;
  loop  -- kode unik 1-99 supaya nominal tiap pesanan beda dan mudah dicocokkan di mutasi QRIS
    uc:=1+floor(random()*99)::int; amt:=p_qty*s.price+uc;
    exit when not exists(select 1 from orders where amount=amt and status in ('pending','paid'));
    tries:=tries+1; if tries>50 then amt:=p_qty*s.price; exit; end if;
  end loop;
  v_code:='YJK-'||upper(substr(encode(gen_random_bytes(5),'hex'),1,8));
  insert into orders(code,session_id,name,wa,qty,amount)
    values(v_code,s.id,trim(p_name),regexp_replace(p_wa,'\D','','g'),p_qty,amt) returning id into oid;
  for i in 1..p_qty loop
    insert into tickets(order_id,code) values(oid,'T'||upper(substr(encode(gen_random_bytes(6),'hex'),1,10)));
  end loop;
  return json_build_object('code',v_code);
end $$;

create or replace function get_order(p_code text) returns json language plpgsql stable security definer set search_path=public as $$
declare o orders; s sessions;
begin
  select * into o from orders where code=upper(trim(p_code));
  if not found then return null; end if;
  select * into s from sessions where id=o.session_id;
  return json_build_object('code',o.code,'name',o.name,'qty',o.qty,'amount',o.amount,'created_at',o.created_at,
    'status',case when o.status='pending' and o.created_at < now()-interval '120 minutes' then 'expired' else o.status end,
    'session',json_build_object('label',s.label,'day',s.day,'time',s.time),
    'tickets',case when o.status='paid' then (select coalesce(json_agg(json_build_object('code',t.code,'used',t.used_at is not null) order by t.code),'[]'::json) from tickets t where t.order_id=o.id) else '[]'::json end);
end $$;

create or replace function confirm_order(p_id uuid) returns void language plpgsql security definer set search_path=public as $$
declare o orders; c int;
begin
  if auth.uid() is null then raise exception 'Harus login admin'; end if;
  select * into o from orders where id=p_id for update;
  if o.status='paid' then return; end if;
  select capacity into c from sessions where id=o.session_id;
  if (o.status='rejected' or o.created_at < now()-interval '120 minutes') and taken(o.session_id)+o.qty>c then
    raise exception 'Kursi sesi ini sudah penuh, tidak bisa dikonfirmasi'; end if;
  update orders set status='paid',paid_at=now() where id=p_id;
end $$;

create or replace function reject_order(p_id uuid) returns void language plpgsql security definer set search_path=public as $$
begin if auth.uid() is null then raise exception 'Harus login admin'; end if;
  update orders set status='rejected' where id=p_id and status<>'paid'; end $$;

create or replace function checkin(p_code text) returns json language plpgsql security definer set search_path=public as $$
declare t tickets; o orders; s sessions;
begin
  if auth.uid() is null then raise exception 'Harus login admin'; end if;
  select * into t from tickets where code=upper(trim(p_code));
  if not found then return json_build_object('ok',false,'msg','Tiket tidak dikenal'); end if;
  select * into o from orders where id=t.order_id; select * into s from sessions where id=o.session_id;
  if o.status<>'paid' then return json_build_object('ok',false,'msg','Tiket belum lunas','name',o.name); end if;
  if t.used_at is not null then return json_build_object('ok',false,'msg','SUDAH DIPAKAI '||to_char(t.used_at at time zone 'Asia/Jakarta','DD/MM HH24:MI'),'name',o.name,'session',s.label); end if;
  update tickets set used_at=now() where id=t.id;
  return json_build_object('ok',true,'msg','Silakan masuk','name',o.name,'session',s.label||' · '||s.time);
end $$;

grant execute on function get_sessions(), place_order(text,text,text,int), get_order(text) to anon, authenticated;
grant execute on function confirm_order(uuid), reject_order(uuid), checkin(text) to authenticated;

-- DATA SESI AWAL (kapasitas 350 per sesi; harga bisa diubah di halaman admin)
insert into sessions(id,label,day,time,capacity,price,is_open,requires_full,sort) values
 ('jum1','Jumat · Sesi I','Jumat, 8 Januari 2027','10.00 WIB',350,10000,true ,'{}',1),
 ('jum2','Jumat · Sesi II (Orang Tua/Wali)','Jumat, 8 Januari 2027','14.00 WIB',350,10000,false,'{}',2),
 ('sab1','Sabtu · Sesi I','Sabtu, 9 Januari 2027','10.00 WIB',350,10000,true ,'{}',3),
 ('sab2','Sabtu · Sesi II','Sabtu, 9 Januari 2027','14.00 WIB',350,10000,true ,'{}',4),
 ('min1','Minggu · Sesi I','Minggu, 10 Januari 2027','10.00 WIB',350,10000,true ,'{jum1,sab1,sab2}',5),
 ('min2','Minggu · Sesi II','Minggu, 10 Januari 2027','14.00 WIB',350,10000,true ,'{jum1,sab1,sab2,min1}',6)
on conflict (id) do nothing;

-- Jalankan SEKALI di Supabase -> SQL Editor -> New snippet -> Run
-- Fungsinya: tombol "Saya sudah bayar" di halaman pembeli menandai pesanan sebagai KLAIM BAYAR di panel admin.
alter table orders add column if not exists claimed_at timestamptz;

create or replace function claim_order(p_code text) returns void
language plpgsql security definer set search_path=public as $$
begin
  update orders set claimed_at = coalesce(claimed_at, now())
  where code = upper(trim(p_code)) and status = 'pending';
end $$;

grant execute on function claim_order(text) to anon, authenticated;

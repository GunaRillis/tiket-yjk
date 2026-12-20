# Sistem Tiket "Yang Jadi Korban"
Website tiket online: pilih sesi → bayar QRIS (nominal unik) → admin konfirmasi → tiket QR muncul & bisa dicetak → scan di pintu masuk.
Kapasitas 350/sesi. Sesi Minggu otomatis terbuka hanya setelah Jumat I, Sabtu I, dan Sabtu II penuh.

## File
index.html (pembeli) · ticket.html (bayar & tiket) · admin.html (panel admin + scanner) · config.js · supabase.sql · img/qris.png

## Pasang (sekali saja, ±20 menit, gratis)
1. **Database**: daftar di supabase.com → New project → buka *SQL Editor* → tempel seluruh isi `supabase.sql` → Run.
2. **Akun admin**: Supabase → *Authentication → Users → Add user* (email + sandi, centang auto-confirm). Lalu *Authentication → Providers → Email* matikan "Allow new users to sign up".
3. **Kunci**: Supabase → *Project Settings → API* → salin *Project URL* dan *anon public key* ke `config.js`.
4. **QRIS**: ganti file `img/qris.png` dengan foto QRIS (dan isi `QRIS_NAMA` di config.js).
5. **GitHub**: buat repo baru → upload semua isi folder ini → *Settings → Pages → Branch: main, folder /root → Save*. Alamat situs muncul di halaman itu.
6. Uji: pesan 1 tiket, buka `/admin.html`, konfirmasi, lihat tiket muncul.

## Pemakaian
- Admin: `/admin.html` → tab Pesanan (cocokkan nominal dengan mutasi QRIS → Konfirmasi), Sesi (buka/tutup, kapasitas, harga), Check-in (scan QR), Rekap (CSV).
- Harga awal Rp 10.000/tiket: ubah di tab Sesi.
- Tanpa isi `config.js` situs berjalan MODE DEMO (data di browser, kata sandi admin "demo").

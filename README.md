# Toko Online

React Router v8 di Cloudflare Workers, database Neon (PostgreSQL) lewat Hyperdrive.

## Mulai development

1. Buat project di Neon, region **Singapore**.
2. Salin connection string **direct** (matikan opsi connection pooling) ke
   `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE` di `.env`.
3. Jalankan:

```bash
bun install
bun run db:migrate
bun run dev
```

Buka http://localhost:5173/api/health. Hasilnya harus `{"database":"ok"}`.

Kalau `.env` belum ada, salin dari `.env.example` dan isi `BETTER_AUTH_SECRET`.

## Perintah

| Perintah | Fungsi |
|---|---|
| `bun run dev` | Server development di runtime Workers |
| `bun run typecheck` | Cek tipe TypeScript |
| `bun run test` | Jalankan Vitest |
| `bun run db:generate` | Buat file migrasi setelah skema berubah |
| `bun run db:migrate` | Terapkan migrasi ke database |
| `bun run db:studio` | Lihat isi database |
| `bun run auth:generate` | Perbarui `app/db/auth-schema.ts` setelah plugin auth berubah |
| `bunx shadcn add <nama>` | Tambah komponen UI |

## Struktur

- `app/db/`: skema dan koneksi database
- `app/lib/auth.server.ts`: konfigurasi login dan role
- `app/routes/`: halaman dan API; daftarkan di `app/routes.ts`
- `workers/app.ts`: pintu masuk Worker
- `cloudflare.config.ts`: binding database, gambar, queue, dan secret

## Sebelum deploy

1. Buat konfigurasi Hyperdrive **dengan cache mati**, lalu ganti
   `GANTI_DENGAN_ID_HYPERDRIVE` di `cloudflare.config.ts` dengan ID-nya.
2. Siapkan bucket R2 `toko-online-product-images` dan queue `toko-online-jobs`.
3. Isi secret `BETTER_AUTH_SECRET` (nilai baru, bukan dari `.env`) dan
   `BETTER_AUTH_URL` (alamat toko) di Worker.
4. Jalankan migrasi produksi dengan `DATABASE_URL` yang sesuai.
5. `bun run deploy`

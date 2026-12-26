# Toko Online

Toko online full-stack: React Router v8 (Framework Mode, SSR) di Cloudflare Workers, database Neon PostgreSQL lewat Hyperdrive. Setup awal dan langkah deploy ada di `README.md`.

## Stack

| Bagian | Teknologi |
|---|---|
| Package manager | Bun (`bun.lock`); jangan pakai npm, pnpm, atau yarn |
| Framework | React Router 8, React 19, Vite 8, TypeScript 5.9 strict |
| Runtime dan deploy | Cloudflare Workers lewat CLI `cf`, bukan `wrangler` |
| Database | PostgreSQL, Drizzle ORM 0.45, driver `pg` |
| Auth | Better Auth 1.7: email dan password, plugin `admin` |
| UI | Tailwind CSS 4, shadcn/ui gaya `base-nova` di atas Base UI, ikon Lucide |
| Test | Vitest 5 |

Zod 4 (validasi) dan TanStack Table 9 (tabel) sudah terpasang tetapi belum dipakai. Pakai keduanya sebelum menambah library sejenis.

## Perintah

```bash
bun run dev            # server development di runtime Workers, port 5173
bun run typecheck      # generate tipe Cloudflare dan route, lalu tsc
bun run test           # semua test
bun run test <path>    # satu file test
bun run build
bun run db:generate    # buat migrasi dari perubahan skema
bun run db:migrate     # terapkan migrasi
bun run auth:generate  # perbarui app/db/auth-schema.ts
bunx shadcn add <nama> # tambah komponen UI
```

Setelah mengubah kode, jalankan `bun run typecheck` dan `bun run test`. Belum ada linter atau formatter.

## Alur request

`workers/app.ts` membuat client database dan instance auth untuk setiap request, lalu menaruhnya di `RouterContextProvider`. Loader dan action mengambilnya dari context:

```ts
import { authContext, dbContext } from "~/lib/context.server";

export async function loader({ request, context }: Route.LoaderArgs) {
  const db = context.get(dbContext);
  const session = await context.get(authContext).api.getSession({ headers: request.headers });
}
```

- Jangan menyimpan `db` atau `auth` di variabel level modul. Workers tidak boleh memakai ulang koneksi antar request; pooling dikerjakan Hyperdrive.
- `workers/app.ts` belum meneruskan `env` ke context. Untuk memakai `PRODUCT_IMAGES` (R2) atau `JOBS` (queue) di route, tambahkan context baru di `app/lib/context.server.ts` dan isi di `workers/app.ts`.
- `JOBS` baru berupa binding pengirim; belum ada handler `queue` yang memproses pesannya.

## Route

- Setiap route harus didaftarkan di `app/routes.ts`. File baru di `app/routes/` tidak terbaca otomatis.
- Impor tipe dari `./+types/<nama-file>`. Kalau tipenya belum ada, jalankan `bun run typecheck`.
- Kode khusus server memakai akhiran `.server.ts` supaya tidak masuk bundle browser.
- Impor dari `app/` memakai alias `~/`.
- Sebelum memakai API React Router, baca `.agents/skills/react-router/SKILL.md` dan dokumentasi versi terpasang di `node_modules/react-router/docs/`.

## Database

- `app/db/schema.ts` adalah pintu masuk skema untuk Drizzle dan Better Auth. Tabel baru harus diekspor dari sana.
- `app/db/auth-schema.ts` adalah hasil generate; jangan diedit manual. Ubah plugin di `app/lib/auth.server.ts`, lalu jalankan `auth:generate`, `db:generate`, dan `db:migrate` berurutan.
- Jangan mengubah migrasi di `drizzle/` yang sudah diterapkan. Buat migrasi baru.
- `drizzle.config.ts` mendahulukan `DATABASE_URL` daripada URL lokal. Kalau variabel itu terisi, `db:migrate` dan `db:studio` mengenai database tersebut, yang bisa jadi produksi.
- Cache Hyperdrive harus mati supaya stok dan harga tidak basi.

## Auth

- `/api/auth/*` ditangani Better Auth. Di browser, pakai `authClient` dari `~/lib/auth-client`.
- Periksa sesi dan `role` di loader dan action. Menyembunyikan elemen UI bukan pengamanan.

## UI

- Teks antarmuka dan komentar kode memakai bahasa Indonesia (`<html lang="id">`). Halaman home, `app/welcome/`, dan teks `ErrorBoundary` masih bawaan template.
- Komponen shadcn di sini memakai Base UI, bukan Radix. Jangan menyalin contoh yang memakai `asChild` atau `@radix-ui/*`.
- Pakai token warna dari `app/app.css` (`bg-primary`, `text-muted-foreground`), bukan warna langsung seperti `bg-blue-500`.
- Tailwind 4 dikonfigurasi di `app/app.css`; tidak ada `tailwind.config`.

## Test

Letakkan test di `app/**/*.test.ts` atau `.test.tsx`. Vitest berjalan di Node, bukan runtime Workers, jadi binding Cloudflare tidak tersedia dan harus diganti tiruan.

## Cloudflare

- Binding dan secret dideklarasikan di `cloudflare.config.ts`; proyek ini tidak memakai `wrangler.toml` atau `wrangler.jsonc`. Tipe `Env` diturunkan dari file itu.
- Cari perintah dengan `bunx cf cli search "<tugas>"` dan dokumentasi dengan `bunx cf docs search "<pertanyaan>"`. Jangan memasukkan nama, domain, ID, atau token ke kueri.
- Jangan menjalankan `bun run deploy` atau migrasi produksi tanpa diminta.

## Jangan diedit atau di-commit

- `.env` berisi secret. Variabel baru ditambahkan ke `.env.example` tanpa nilai asli.
- `.react-router/` dan `.cloudflare/` adalah hasil generate. `.cloudflare/output` berisi hasil build.

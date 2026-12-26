// Stand-in for the RajaOngkir API, for development without a key:
//   bun run fake:rajaongkir [port]
// Then set in .env, with the same port:
//   RAJAONGKIR_API_KEY=fake
//   RAJAONGKIR_BASE_URL=http://127.0.0.1:54400/api/v1
//   RAJAONGKIR_ORIGIN_ID=1
import { createServer } from "node:http";
import { text } from "node:stream/consumers";

const port = Number(process.argv[2] ?? 54400);

const places = [
  [1, "GAMBIR", "GAMBIR", "JAKARTA PUSAT", "DKI JAKARTA", "10110"],
  [2, "KEMANG", "MAMPANG PRAPATAN", "JAKARTA SELATAN", "DKI JAKARTA", "12730"],
  [3, "DAGO", "COBLONG", "BANDUNG", "JAWA BARAT", "40135"],
  [4, "GUBENG", "GUBENG", "SURABAYA", "JAWA TIMUR", "60281"],
  [5, "ABEPURA", "ABEPURA", "JAYAPURA", "PAPUA", "99351"],
].map(([id, subdistrict, district, city, province, zip]) => ({
  id,
  label: `${subdistrict}, ${district}, ${city}, ${province}, ${zip}`,
  province_name: province,
  city_name: city,
  district_name: district,
  subdistrict_name: subdistrict,
  zip_code: zip,
}));

const services = [
  ["Jalur Nugraha Ekakurir (JNE)", "jne", "REG", "Layanan Reguler", 1, "2 day"],
  ["Jalur Nugraha Ekakurir (JNE)", "jne", "YES", "Yakin Esok Sampai", 2, "1 day"],
  ["J&T Express", "jnt", "EZ", "Reguler", 1.1, ""],
] as const;

type Answer = { code: number; body: unknown };

const answer = (data: unknown): Answer => ({
  code: 200,
  body: { meta: { message: "Success", code: 200, status: "success" }, data },
});
const fail = (message: string, code: number): Answer => ({
  code,
  body: { meta: { message, code, status: "error" }, data: null },
});

function handle(url: URL, form: URLSearchParams): Answer {
  if (url.pathname.endsWith("/destination/domestic-destination")) {
    const search = url.searchParams.get("search")?.toUpperCase() ?? "";
    const found = places.filter(({ label }) => label.includes(search));
    return found.length > 0
      ? answer(found)
      : fail("Domestic Destinations Data not found", 404);
  }

  if (url.pathname.endsWith("/calculate/domestic-cost")) {
    const destination = Number(form.get("destination"));
    const kilograms = Math.ceil(Number(form.get("weight")) / 1000);
    const couriers = form.get("courier")?.split(":") ?? [];
    const found = services.filter(([, code]) => couriers.includes(code));
    if (!kilograms || !places.some(({ id }) => id === destination)) {
      return fail("Missing Params", 400);
    }
    // Couriers do not serve this place, to try that case.
    if (destination === 5) {
      return fail("Calculate Domestic Shipping Cost not found", 400);
    }
    return answer(
      found.map(([name, code, service, description, factor, etd]) => ({
        name,
        code,
        service,
        description,
        cost: Math.round(10_000 * destination * kilograms * factor),
        etd,
      })),
    );
  }

  if (url.pathname.endsWith("/track/waybill")) {
    const waybill = url.searchParams.get("awb") ?? "";
    // Tracking numbers that contain a 0 do not exist yet; a 9 is delivered.
    if (waybill.includes("0")) return fail("Waybill not found", 404);
    const delivered = waybill.includes("9");
    return answer({
      delivered,
      summary: {
        courier_code: url.searchParams.get("courier"),
        waybill_number: waybill,
        status: delivered ? "DELIVERED" : "ON PROCESS",
      },
      manifest: [
        {
          manifest_code: "1",
          manifest_description: "Paket diterima di gudang asal",
          manifest_date: "2026-12-27",
          manifest_time: "09:30:00",
          city_name: "JAKARTA PUSAT",
        },
      ],
    });
  }
  return fail("Unknown path", 400);
}

createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", "http://localhost");
  const form = new URLSearchParams(await text(request));
  const { code, body } = request.headers.key
    ? handle(url, form)
    : fail("Invalid API key", 401);
  response.writeHead(code, { "Content-Type": "application/json" });
  response.end(JSON.stringify(body));
}).listen(port, "127.0.0.1", () => {
  console.log(`Fake RajaOngkir on http://127.0.0.1:${port}/api/v1`);
});

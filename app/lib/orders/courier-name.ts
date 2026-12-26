const names: Record<string, string> = {
  jne: "JNE",
  jnt: "J&T Express",
  sicepat: "SiCepat",
};

/** The name of a RajaOngkir courier code, e.g. "J&T Express" for "jnt". */
export function courierName(code: string): string {
  return names[code] ?? code.toUpperCase();
}

export type DokuConfig = {
  clientId: string;
  secretKey: string;
  baseUrl: string;
};

export type RajaOngkirConfig = {
  apiKey: string;
  baseUrl: string;
  /** ID of the subdistrict that parcels are sent from. */
  originId: number;
  /** Courier codes separated by colons, the format the API expects. */
  couriers: string;
};

export type Config = {
  /** Address of the store without a final slash. */
  storeUrl: string;
  /** Signs the cookie that holds the ID of a guest cart. */
  cookieSecret: string;
  /** Null while the keys are not set. */
  doku: DokuConfig | null;
  rajaOngkir: RajaOngkirConfig | null;
};

export function createConfig(env: Omit<Env, "HYPERDRIVE">): Config {
  const originId = Number(env.RAJAONGKIR_ORIGIN_ID);
  return {
    storeUrl: env.BETTER_AUTH_URL.replace(/\/+$/, ""),
    cookieSecret: env.BETTER_AUTH_SECRET,
    doku:
      env.DOKU_CLIENT_ID && env.DOKU_SECRET_KEY
        ? {
            clientId: env.DOKU_CLIENT_ID,
            secretKey: env.DOKU_SECRET_KEY,
            baseUrl: env.DOKU_BASE_URL,
          }
        : null,
    rajaOngkir:
      env.RAJAONGKIR_API_KEY && originId > 0
        ? {
            apiKey: env.RAJAONGKIR_API_KEY,
            baseUrl: env.RAJAONGKIR_BASE_URL,
            originId,
            couriers: env.RAJAONGKIR_COURIERS,
          }
        : null,
  };
}

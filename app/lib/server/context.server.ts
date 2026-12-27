import { createContext } from "react-router";
import type { Db } from "~/db/client.server";
import type { Auth } from "~/lib/auth/auth.server";
import type { Config } from "./config.server";

export type AdminUser = Auth["$Infer"]["Session"]["user"];

export const dbContext = createContext<Db>();
export const authContext = createContext<Auth>();
/** Settings and keys of outside services. */
export const configContext = createContext<Config>();
/** The PRODUCT_IMAGES R2 bucket. */
export const imagesContext = createContext<R2Bucket>();
/** Limits how many browser errors one address can report. */
export const browserErrorLimitContext = createContext<RateLimit>();
/** The signed-in admin. Only set below the `requireAdmin` middleware. */
export const adminContext = createContext<AdminUser>();

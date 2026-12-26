import { createContext } from "react-router";
import type { Db } from "~/db/client.server";
import type { Auth } from "./auth.server";

export type AdminUser = Auth["$Infer"]["Session"]["user"];

export const dbContext = createContext<Db>();
export const authContext = createContext<Auth>();
/** The PRODUCT_IMAGES R2 bucket. */
export const imagesContext = createContext<R2Bucket>();
/** The signed-in admin. Only set below the `requireAdmin` middleware. */
export const adminContext = createContext<AdminUser>();

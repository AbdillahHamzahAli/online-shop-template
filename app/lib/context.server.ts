import { createContext } from "react-router";
import type { Db } from "~/db/client.server";
import type { Auth } from "./auth.server";

export const dbContext = createContext<Db>();
export const authContext = createContext<Auth>();

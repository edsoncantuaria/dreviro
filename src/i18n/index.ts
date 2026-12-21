import { pt } from "./pt";
import { en } from "./en";
import { es } from "./es";

export type Lang = "pt" | "en" | "es";
export const dict = { pt, en, es };
export type Dict = typeof pt;

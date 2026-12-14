import { z } from "zod";
import { httpsLinkSchema } from "./publications.ts";

// Windows Explorer wraps "Copy as path" values in double quotes.
export function normalizeSource(value: string) {
  return value.replace(/^\s*"([a-z]:[\\/][^"]+)"\s*$/i, "$1");
}

export const diskPathSchema = z.string().trim().max(2048)
  .regex(/^[a-z]:[\\/][^\\/]+(?:[\\/][^\\/]+)*[\\/]?$/i)
  .refine((path) => !/[\p{Cc}<>:"|?*]/u.test(path.slice(3)) && !/[\\/]\.{1,2}(?:[\\/]|$)/.test(path));

export const materialSourceSchema = z.string().transform(normalizeSource).pipe(z.union([httpsLinkSchema, diskPathSchema]));

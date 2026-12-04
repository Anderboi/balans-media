import { httpsLinkSchema } from "./publications.ts";
import { z } from "zod";

const itemId = "[A-Za-z0-9_-]+";
const drivePath = new RegExp(`^/(?:file/(?:u/\\d+/)?d/${itemId}(?:/[^/]+)*|drive/(?:u/\\d+/)?folders/${itemId})/?$`);
const workspacePath = new RegExp(`^/(?:document|presentation|spreadsheets)/(?:u/\\d+/)?d/${itemId}(?:/[^/]+)*/?$`);

export const driveLinkSchema = httpsLinkSchema.pipe(z.string().refine((value) => {
  const url = new URL(value);
  if (url.port) return false;
  if (url.hostname === "drive.google.com") {
    return drivePath.test(url.pathname) ||
      (url.pathname === "/open" && new RegExp(`^${itemId}$`).test(url.searchParams.get("id") ?? ""));
  }
  return url.hostname === "docs.google.com" && workspacePath.test(url.pathname);
}));

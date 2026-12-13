import { z } from "zod";
import type { Platform, Format } from "./studio.ts";

export const zones: Record<string, string> = {
  "Europe/Kaliningrad": "Калининград",
  "Europe/Moscow": "Москва",
  "Europe/Samara": "Самара",
  "Asia/Yekaterinburg": "Екатеринбург",
  "Asia/Omsk": "Омск",
  "Asia/Novosibirsk": "Новосибирск",
  "Asia/Krasnoyarsk": "Красноярск",
  "Asia/Irkutsk": "Иркутск",
  "Asia/Yakutsk": "Якутск",
  "Asia/Vladivostok": "Владивосток",
  "Asia/Magadan": "Магадан",
  "Asia/Kamchatka": "Петропавловск-Камчатский",
  "Europe/Minsk": "Минск",
  "Asia/Almaty": "Алматы",
  "Asia/Tbilisi": "Тбилиси",
  "Asia/Dubai": "Дубай",
  "Europe/Istanbul": "Стамбул",
  "Asia/Bangkok": "Бангкок",
  "Europe/Berlin": "Берлин",
  "Europe/London": "Лондон",
  "America/New_York": "Нью-Йорк",
  "UTC": "UTC"
};
export function zoneLabel(zone: string) {
  return zone === "Europe/Moscow" ? "МСК" : zones[zone] ?? zone;
}

const channel = z.strictObject({
  enabled: z.boolean(), account: z.string().trim().max(80),
  hidden: z.array(z.enum(["article", "post", "carousel", "video"])).max(4),
});
export const settingsSchema = z.strictObject({
  zone: z.string().refine((value) => Object.hasOwn(zones, value)),
  channels: z.record(z.string().regex(/^[a-z][a-z0-9_]{0,47}$/), channel),
  categories: z.array(z.string().trim().min(1).max(40)).max(30)
    .refine((values) => new Set(values.map((v) => v.toLowerCase())).size === values.length),
});
export const backupSchema = z.strictObject({ version: z.literal(1), settings: settingsSchema });
export type Preferences = z.infer<typeof settingsSchema>;
export type Channel = z.infer<typeof channel>;
export const defaultChannel: Channel = { enabled: true, account: "", hidden: [] };
export const defaults: Preferences = { zone: "Europe/Moscow", channels: {}, categories: [] };

export function studioPlatforms(platforms: Platform[], settings: Preferences) {
  return platforms.map((platform) => ({ ...platform, channel: settings.channels[platform.key] }));
}

export function offered(platform: Platform, format: Format) {
  return !platform.channel || (platform.channel.enabled && !platform.channel.hidden.includes(format));
}

export function accountLabel(platform: Platform) {
  return platform.channel?.account ? platform.label + " · " + platform.channel.account : platform.label;
}

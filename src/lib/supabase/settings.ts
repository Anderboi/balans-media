import "server-only";
import { defaults, settingsSchema } from "../workspace-settings";
import type { createSupabase } from "./server";

type Client = NonNullable<Awaited<ReturnType<typeof createSupabase>>>;

export async function readSettings(client: Client, user: string) {
  const { data, error } = await client.from("workspaces").select("time_zone,preferences,preferences_revision")
    .eq("owner_id", user).maybeSingle();
  if (error) throw error;
  return data ? { settings: settingsSchema.parse({ ...data.preferences, zone: data.time_zone }), revision: data.preferences_revision as number }
    : { settings: defaults, revision: 0 };
}

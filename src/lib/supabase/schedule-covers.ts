import "server-only";
import { z } from "zod";
import type { CoverSource } from "@/components/schedule/schedule-cover";
import type { PublicationEntry } from "@/lib/publications";
import type { createSupabase } from "./server";

const localSource = z.object({ id: z.uuid(), relativePath: z.string().optional() });
const visualAsset = localSource.extend({ kind: z.enum(["video", "image", "audio"]) });

// Only fetch references, never whole documents, montage timelines or file data.
export async function readScheduleCovers(client: NonNullable<Awaited<ReturnType<typeof createSupabase>>>,
  workspace: string, entries: PublicationEntry[]) {
  const ids = [...new Set(entries.filter(({ material }) => ["video", "carousel"].includes(material.format))
    .map(({ item_id }) => item_id))];
  return readMaterialCovers(client, workspace, ids);
}

export async function readMaterialCovers(client: NonNullable<Awaited<ReturnType<typeof createSupabase>>>,
  workspace: string, ids: string[]) {
  const sources: Record<string, CoverSource> = {};
  for (let i = 0; i < ids.length; i += 80) {
    const { data, error } = await client.from("content_items")
      .select("id,format,local_video_path,slide:document->slides->0,output:video_montage->output->>path,assets:video_montage->project->assets")
      .eq("workspace_id", workspace).in("id", ids.slice(i, i + 80))
      .returns<{ id: string; format: string; slide: unknown; output: string | null; local_video_path: string | null; assets: unknown }[]>();
    if (error) continue;
    for (const row of data) {
      const video = row.format === "video";
      const media = video ? visualAsset.array().safeParse(row.assets).data?.find((asset) => asset.kind !== "audio")
        : localSource.safeParse(row.slide).data;
      const paths = video ? [row.output, row.local_video_path, media?.relativePath] : [media?.relativePath];
      sources[row.id] = { paths: paths.filter((path): path is string => Boolean(path)), localId: media?.id };
    }
  }
  return sources;
}

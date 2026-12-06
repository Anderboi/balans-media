import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Workspace } from "@/components/workspace";
import { MotionLab } from "@/components/studio/motion-lab";
import { createSupabase, getIdentity } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Motion Lab" };

export default async function MotionLabPage() {
  const client = await createSupabase("read");
  const user = client ? await getIdentity(client) : null;
  if (client && !user) redirect("/login");
  return <Workspace section="studio" pageTitle="Motion Lab"
    cloud={user ? { userId: user.id, ideas: [], failed: false } : undefined}>
    <MotionLab userId={user?.id ?? "local"} />
  </Workspace>;
}

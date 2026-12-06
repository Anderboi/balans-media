import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Workspace } from "@/components/workspace";
import { MotionLab } from "@/components/studio/motion-lab";
import { StudioNav } from "@/components/studio/studio-nav";
import { findWorkspace } from "@/lib/supabase/ideas";
import { readMotionApprovals } from "@/lib/supabase/video-templates";
import { createSupabase, getIdentity } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Motion Lab" };

export default async function MotionLabPage() {
  const client = await createSupabase("read");
  const user = client ? await getIdentity(client) : null;
  if (client && !user) redirect("/login");
  const workspace = client && user ? await findWorkspace(client, user.id) : null;
  const approvals = client && workspace ? await readMotionApprovals(client, workspace) : {};
  return <Workspace section="studio" pageTitle="Motion Lab"
    cloud={user ? { userId: user.id, ideas: [], failed: false } : undefined}>
    <StudioNav current="lab" />
    <MotionLab userId={user?.id ?? "local"} approvals={approvals} />
  </Workspace>;
}

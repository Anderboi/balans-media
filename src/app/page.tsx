import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { WorkspacePage } from "@/components/workspace-page";

export const metadata: Metadata = { title: "Сегодня" };

export default async function Page({ searchParams }: { searchParams: Promise<{ code?: string | string[] }> }) {
  const { code } = await searchParams;
  if (typeof code === "string" && code) {
    redirect(`/auth/callback?${new URLSearchParams({ code })}`);
  }
  return <WorkspacePage section="today" />;
}

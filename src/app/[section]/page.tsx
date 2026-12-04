import { notFound } from "next/navigation";
import { WorkspacePage } from "@/components/workspace-page";
import { otherSections, sections } from "@/lib/sections";

type Props = { params: Promise<{ section: string }>; searchParams: Promise<{ week?: string }> };

function getSection(value: string) {
  const section = otherSections.find((section) => section === value);
  if (!section) notFound();
  return section;
}

export async function generateMetadata({ params }: Props) {
  return { title: sections[getSection((await params).section)].label };
}

export default async function Page({ params, searchParams }: Props) {
  const section = getSection((await params).section);
  return <WorkspacePage section={section} week={section === "schedule" ? (await searchParams).week : undefined} />;
}

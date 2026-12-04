import { notFound } from "next/navigation";
import { WorkspacePage } from "@/components/workspace-page";
import { otherSections, sections } from "@/lib/sections";

type Props = { params: Promise<{ section: string }> };

function getSection(value: string) {
  const section = otherSections.find((section) => section === value);
  if (!section) notFound();
  return section;
}

export async function generateMetadata({ params }: Props) {
  return { title: sections[getSection((await params).section)].label };
}

export default async function Page({ params }: Props) {
  return <WorkspacePage section={getSection((await params).section)} />;
}

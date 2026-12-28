import { notFound } from "next/navigation";
import { WorkspacePage } from "@/components/workspace-page";
import { otherSections, sections } from "@/lib/sections";

type Props = { params: Promise<{ section: string }>; searchParams: Promise<{ layout?: string; tab?: string; edit?: string; week?: string; month?: string; slot?: string; platform?: string; format?: string }> };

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
  const query = await searchParams;
  const { edit, week, month, slot, platform, format } = query;
  return <WorkspacePage calendar={query.layout === "week"} ideaSettings={query.tab === "ideas"} archiveParams={section === "archive" ? query : undefined} editTemplateOnOpen={edit === "template"} section={section} week={week} month={month} slot={slot} platform={platform} format={format} />;
}

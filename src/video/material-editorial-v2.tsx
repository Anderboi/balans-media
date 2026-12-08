import { Video } from "@remotion/media";
import { AbsoluteFill, Easing, Img, Sequence, interpolate, useCurrentFrame } from "remotion";
import type { CSSProperties } from "react";
import { editorialTheme as theme, type FittedText } from "../lib/video/editorial-plan";
import { motionDesign as design } from "../lib/video/motion-design";
import type { EditScene } from "../lib/video/edit-plan";
import type { EditorialOutroCard, EditorialPlan } from "../lib/video/editorial-plan";
import { editorialBrandName, type EditorialBranding } from "../lib/video/model";
import type { VideoProps } from "./clay-story";
import { IntroScene, MaterialScene, Text } from "./material-editorial";
import { SafeZoneGuides } from "./safe-zone-guides";
import { VideoAudio } from "./video-audio";

const motion = { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) } as const;
const { heading, body, metadata } = design.fonts;
const mono = { fontFamily: metadata, fontSize: 28, lineHeight: "32px", letterSpacing: design.text.monoSpacing };
const number = (value: number) => String(value).padStart(2, "0");

function BoardScene({ scene, source }: { scene: EditScene; source?: string }) {
  const frame = useCurrentFrame();
  if (!source) return null;
  const scale = interpolate(frame, [0, Math.max(1, scene.duration - 1)], scene.scale ?? [1, 1], motion);
  const position = `${scene.focusX}% ${scene.focusY}%`;
  const style: CSSProperties = { width: "100%", height: "100%", objectFit: scene.fit, objectPosition: position };
  return <AbsoluteFill style={{ backgroundColor: theme.canvas, overflow: "hidden" }}>
    <div style={{ position: "absolute", inset: 0, transform: `scale(${scale})`, transformOrigin: position }}>
      {scene.kind === "video"
        ? <Video src={source} trimBefore={scene.trim} trimAfter={scene.trim + scene.duration}
          objectFit={scene.fit} muted volume={0} style={style} />
        : <Img src={source} style={style} />}
    </div>
  </AbsoluteFill>;
}

type CardItem = { scene: EditScene; fitted?: FittedText; name: string };

function cardGeometry(card: EditorialOutroCard, items: CardItem[]) {
  const count = items.length;
  const twoCards = card.total > 1;
  const long = items.some(({ name }) => name.length > 32);
  const twoColumns = !twoCards && (count >= 7 || (count >= 4 && count <= 6 && long));
  const imageHeight = twoCards ? (count <= 3 ? 600 : 400) : count <= 3 ? (long ? 560 : 760) : count <= 6 ? 560 : 480;
  const listTop = twoCards ? (count <= 3 ? 1110 : 900) : count <= 3 ? (long ? 1070 : 1260) : count <= 6 ? 1070 : 980;
  const baseRow = count <= 3 ? 56 : count <= 6 ? 48 : 62;
  return { twoColumns, imageHeight, listTop, baseRow };
}

function OutroBranding({ branding, fitted, twoCards }: {
  branding?: EditorialBranding; fitted?: FittedText; twoCards: boolean;
}) {
  const frame = useCurrentFrame();
  if (!branding) return null;
  const name = editorialBrandName(branding);
  if (!name) return null;
  const opacity = interpolate(frame, [32, 40], [0, 1], motion);
  const width = twoCards ? theme.width - design.outroV2.indicatorReserve : theme.width;
  const size = fitted?.size ?? design.outroV2.footerSize;
  const lineHeight = fitted?.lineHeight ?? design.outroV2.footerLine;
  return <>
    {branding.divider && <div style={{ position: "absolute", left: theme.margin, top: design.outroV2.footerLineY,
      width: theme.width, height: 1, background: theme.lines, opacity }} />}
    <div style={{ ...mono, position: "absolute", left: theme.margin, top: design.outroV2.footerY, width,
      fontSize: size, lineHeight: `${lineHeight}px`, color: theme.text,
      textAlign: branding.align, opacity, whiteSpace: "pre" }}>
      {fitted?.lines[0] ?? name}
    </div>
  </>;
}

function OutroBoard({ scene, source }: { scene?: EditScene; source?: string }) {
  if (!source) return null;
  const style: CSSProperties = { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", objectPosition: "50% 45%" };
  if (scene?.kind === "video") {
    return <Video src={source} trimBefore={scene.trim} trimAfter={scene.trim + 1} loop muted volume={0} objectFit="cover" style={style} />;
  }
  return <Img src={source} style={style} />;
}

function OutroCard({ card, items, source, board, layout, branding, direct }: {
  card: EditorialOutroCard; items: CardItem[]; source?: string; board?: EditScene;
  layout: Record<string, FittedText>; branding?: EditorialBranding; direct?: boolean;
}) {
  const frame = useCurrentFrame();
  const { twoColumns, imageHeight, listTop, baseRow } = cardGeometry(card, items);
  const imageOpacity = direct ? 1 : interpolate(frame, [4, 18], [0, 1], motion);
  const imageScale = direct ? 1 : interpolate(frame, [4, 18], [1, 1.02], motion);
  const columns = twoColumns ? 2 : 1;
  const columnWidth = twoColumns ? 412 : 864;
  const rows: CardItem[][] = [];
  for (let index = 0; index < items.length; index += columns) rows.push(items.slice(index, index + columns));
  let cursor = 0;
  const positioned = rows.map((row) => {
    const height = Math.max(baseRow + 12, ...row.map(({ fitted }) => fitted ? fitted.lineHeight * fitted.lines.length + 24 : baseRow + 12));
    const top = cursor;
    cursor += height;
    return { top, height, row };
  });
  return <>
    <Text text={layout["outro-v2-title"]} top={220} family={heading} accent linePadding={10} />
    <div style={{ position: "absolute", left: 108, top: 470, width: 864, height: imageHeight, opacity: imageOpacity,
      transform: `scale(${imageScale})`, transformOrigin: "50% 45%" }}>
      <OutroBoard scene={board} source={source} />
    </div>
    <div style={{ position: "absolute", left: 108, top: listTop, width: 864 }}>
      {positioned.map(({ top, height, row }) => row.map(({ scene: item, fitted, name }, column) => {
        const globalIndex = card.startIndex + items.findIndex(({ scene: entry }) => entry.id === item.id);
        const start = 20 + (globalIndex - card.startIndex) * 4;
        const reveal = interpolate(frame, [start, start + 8], [0, 1], motion);
        const lift = interpolate(frame, [start, start + 8], [12, 0], motion);
        return <div key={item.id} style={{ position: "absolute", left: column * (columnWidth + 40), top,
          width: columnWidth, height, opacity: reveal, transform: `translateY(${lift}px)`,
          display: "flex", alignItems: "center", gap: 12 }}>
          <span style={{ ...mono, flex: "0 0 auto", color: theme.muted }}>{number(globalIndex + 1)}</span>
          <span style={{ minWidth: 0, fontFamily: body, fontSize: fitted?.size ?? 40,
            lineHeight: `${fitted?.lineHeight ?? 44}px`, color: theme.text }}>
            {(fitted?.lines ?? [name]).map((line, index) => <span key={index} style={{ display: "block" }}>{line}</span>)}
          </span>
        </div>;
      }))}
    </div>
    <OutroBranding branding={branding} fitted={layout["outro-v2-brand"]} twoCards={card.total > 1} />
    {card.total > 1 && <div style={{ ...mono, position: "absolute", right: theme.margin, top: design.outroV2.footerY,
      fontSize: design.outroV2.indicatorSize, color: theme.muted,
      opacity: interpolate(frame, [32, 40], [0, 1], motion) }}>{number(card.index + 1)} / {number(card.total)}</div>}
  </>;
}

export function MaterialEditorialV2({ plan, urls, safeZone }: VideoProps) {
  const editorial: EditorialPlan | undefined = plan.editorial;
  const layout = editorial?.layout ?? {};
  const cards = editorial?.outroCards ?? [];
  const cardIds = new Set(cards.map(({ id }) => id));
  const board = plan.scenes.find(({ id }) => id === "editorial-board");
  const itemScenes = plan.scenes.filter(({ id }) => id !== "editorial-intro" && id !== "editorial-board" && !cardIds.has(id));
  const itemsById = new Map(itemScenes.map((scene) => [scene.id, scene]));
  const source = board?.assetId ? urls[board.assetId] : undefined;
  return <AbsoluteFill style={{ backgroundColor: theme.canvas, color: theme.text }}>
    {plan.scenes.map((scene) => {
      const sceneSource = scene.assetId ? urls[scene.assetId] : undefined;
      const card = cards.find(({ id }) => id === scene.id);
      return <Sequence key={scene.id} name={scene.label} from={scene.from} durationInFrames={scene.duration}>
        {scene.id === "editorial-intro" ? <IntroScene scene={scene} source={sceneSource} layout={layout} count={itemScenes.length} />
          : scene.id === "editorial-board" ? <BoardScene scene={scene} source={sceneSource} />
            : card ? <OutroCard card={card} source={source} board={board} layout={layout} branding={editorial?.branding}
              direct={scene.revealFrames === 0}
              items={card.itemIds.flatMap((id) => {
                const item = itemsById.get(id);
                return item ? [{ scene: item, name: item.title, fitted: layout[`outro-v2-index-${item.id}`] }] : [];
              })} />
              : <MaterialScene scene={scene} source={sceneSource} layout={layout} count={itemScenes.length}
                index={Math.max(0, itemScenes.findIndex(({ id }) => id === scene.id))} />}
      </Sequence>;
    })}
    <SafeZoneGuides mode={safeZone} />
    <VideoAudio plan={plan} urls={urls} />
  </AbsoluteFill>;
}

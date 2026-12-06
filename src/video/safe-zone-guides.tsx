import { AbsoluteFill } from "remotion";
import { editorialTheme as theme } from "../lib/video/editorial-plan";
import {
  balansSafeGrid, isPlatformSafeZone, platformCoveredBoxes, platformSafeZones, safeZonePoints,
  type SafeZoneMode,
} from "../lib/video/safe-zones";

const mono = "IBM Plex Mono, monospace";
const labelStyle = { fontFamily: mono, letterSpacing: "0.04em" } as const;

function Legend({ title, subtitle }: { title: string; subtitle: string }) {
  return <g>
    <rect x={24} y={24} width={1032} height={92} rx={4} fill={theme.canvas} fillOpacity={0.9} />
    <text x={44} y={58} {...labelStyle} fontSize={26} fontWeight={600} fill={theme.text}>{title}</text>
    <text x={44} y={92} {...labelStyle} fontSize={20} fill={theme.muted}>{subtitle}</text>
  </g>;
}

function BalansGuide() {
  return <>
    <g fill="none" stroke={theme.muted} strokeWidth={2} strokeDasharray="10 8" opacity={0.82}>
      <line x1={balansSafeGrid.margin} y1={0} x2={balansSafeGrid.margin} y2={balansSafeGrid.height} />
      <line x1={balansSafeGrid.width - balansSafeGrid.margin} y1={0}
        x2={balansSafeGrid.width - balansSafeGrid.margin} y2={balansSafeGrid.height} />
      <line x1={balansSafeGrid.margin} y1={balansSafeGrid.finalBottom}
        x2={balansSafeGrid.width - balansSafeGrid.margin} y2={balansSafeGrid.finalBottom} />
    </g>
    <rect x={balansSafeGrid.margin} y={balansSafeGrid.textTop}
      width={balansSafeGrid.width - balansSafeGrid.margin * 2}
      height={balansSafeGrid.textBottom - balansSafeGrid.textTop}
      fill="none" stroke={theme.accent} strokeWidth={4} strokeDasharray="16 10" />
    <text x={balansSafeGrid.width - balansSafeGrid.margin + 12} y={balansSafeGrid.finalBottom - 10}
      {...labelStyle} fontSize={16} fill={theme.accent}>финал 1560</text>
    <Legend title="Balans Grid" subtitle="поля 108 · текст 250–1350 · финал 1560" />
  </>;
}

function PlatformGuide({ mode }: { mode: "instagram" | "tiktok" }) {
  const platform = platformSafeZones[mode];
  return <>
    <g fill={theme.accent} fillOpacity={0.13}>
      {platformCoveredBoxes(mode).map((box) => <rect key={`${box.left}-${box.top}-${box.width}-${box.height}`} {...box} />)}
    </g>
    <polygon points={safeZonePoints(platform.safe)} fill="none" stroke={theme.muted}
      strokeWidth={3} strokeDasharray="12 10" />
    <rect {...platform.buttons} fill={theme.accent} fillOpacity={0.2}
      stroke={theme.accent} strokeWidth={2} strokeDasharray="8 8" />
    <text x={platform.buttons.left + 16} y={platform.buttons.top + 32}
      {...labelStyle} fontSize={18} fill={theme.text}>кнопки</text>
    <Legend title={`${platform.title} · ориентировочно`} subtitle={platform.legend} />
  </>;
}

export function SafeZoneGuides({ mode }: { mode?: SafeZoneMode }) {
  if (!mode || mode === "off") return null;
  return <AbsoluteFill style={{ pointerEvents: "none", zIndex: 10 }}>
    <svg viewBox={`0 0 ${balansSafeGrid.width} ${balansSafeGrid.height}`} width="100%" height="100%"
      preserveAspectRatio="none">
      {mode === "balans" ? <BalansGuide />
        : isPlatformSafeZone(mode) ? <PlatformGuide mode={mode} /> : null}
    </svg>
  </AbsoluteFill>;
}

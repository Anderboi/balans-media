---
name: 21-11-design-system
description: Apply the 21·11 Architectural Organic brand and UI system to applications, websites, documents, commercial proposals, presentations, social graphics, photography and motion. Use when creating or reviewing any 21·11 or former Balans product or brand deliverable.
---
# 21·11 design system

Read BRAND.md for identity, visuals and media; DESIGN_SYSTEM.md for UI and implementation. Use tokens.json, globals.css and motion.css as the token sources. This skill is designed to accompany these files in a project or agent skill folder; installation depends on the host.

## Non-negotiable decisions

- Brand = 21·11 / Architectural Organic; Editorial is primary composition. Strict for brand, Balanced for apps. Don't revive obsolete Balans colors or styles unless explicitly requested.
- Onest for all main typography, Montserrat only identity, **JetBrains Mono** for limited technical roles. Never default to IBM Plex Mono. Onest tabular numerals for normal tables.
- Use exact color tokens. Primary monochrome, Signal exceptional. Soft semantic statuses, Outlined input, two densities. Do not recolor a status with brand orange.
- 21:11 image ratio; space split 65.625/34.375, recursive where useful; angle 27.65° from horizontal. Never cross text with the diagonal. Do not force content or charts into the ratio.
- Patterns: Section, Modular, Composition, Tessellation, Recursive. Original Index retained. Frame, Spatial, Rhythm, Shift, Layers excluded.
- UI: Metric Card, Measure Progress, Stage Sequence, Editorial Card, Architectural Empty State. Lucide 1.75 on 24-unit base. Brand diagrams separate; use the four original SVGs in `diagrams/` (D01–D04), preserve their native geometry, strokes and colors, display on Chalk. See BRAND.md for suggested service mapping. No new diagram variants or dark inversions without approval. If original assets unavailable, flag the blocker rather than invent replacements.
- Photography: F01–F05 Architectural Editorial, Natural default, Atmospheric and Monochrome alternatives. Preserve real objects faithfully. Label AI concepts; never present generated imagery as real completed work.
- Motion: Recursive Split, Section Reveal, Editorial Reveal, Modular Assembly, Measure. CSS motion tokens, reduced motion. Logo Construction / Recursive Reveal only using original SVG.
- Approved media: Editorial, Editorial Project, Double Perspective, Material Statement, Material as Architecture, Editorial Portrait, Technical Research. T01–T05 motion. Double Perspective 1080×1920, two 21:11 frames, side padding 60 or 84 px, gap 24 px, zero radius. Verify platform safe zones independently.
- CP cover A Editorial; technical docs A4 white, compact pt typography; presentation S01 Editorial Signature; website W01 Architectural Journal. No diagonal through text.

## Workflow

1. Identify product, medium, user goal, format and actual content. Use correct design family. Don't invent project facts, prices, client data or product specs.
2. Choose existing tokens and approved pattern/template first. Do not introduce new design choices merely for variety. Brand visual expression is welcome on editorial surfaces; professional data areas stay calm and efficient.
3. For code, inspect project conventions and existing components before changing files. Keep logic outside shared UI; reuse primitives; accessibility and responsive behavior are required. Use actual current source code; don't assume old package versions.
4. For print, use true mm and pt, not screenshot proportions. Ensure page breaks, table headers, and real-size legibility. For video, calculate actual frame positions and safe zones.
5. Verify output against these rules: typography roles, palette/contrast, alignment, geometry, status semantics, content integrity, mobile/print behavior and accessibility. Report unverified aspects. Distinguish design mockups from implemented/tested code.

## Deliverable policy

Prefer usable output: token/code diff, SVG assets, templates or finished document when requested. Include limitations, decisions not explicitly approved, and any missing inputs. Don't present provisional assets as approved. User's later explicit decisions override this baseline. Keep revisions versioned.

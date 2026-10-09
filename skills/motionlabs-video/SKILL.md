---
name: motionlabs-video
description: Create motion design videos (launch videos, teasers, product demos, Reels/Stories, kinetic typography, animated brand pieces) as MP4 with the Motionlabs engine. Use whenever the user asks to make, animate, edit or render a video or motion graphic, or mentions Motionlabs or a .motion project folder.
---

# Motionlabs video

Motionlabs renders a `project.json` (scenes → layers → keyframes) to MP4. You write the project, look at rendered
frames, fix, then export. The same folder opens in the visual editor for humans.

## Tools

- **MCP available** (tools named `motionlabs` / `project_create`, `render_stills`…): use them.
- **Otherwise use the CLI**: `npx motionlabs <command>` (`init`, `assets`, `validate`, `info`, `stills`, `render`, `schema`, `guide`).
  If `npx motionlabs` is not found, the package is not installed in this project — tell the user to run
  `npm i -D <path-or-git-url-of-motionlabs>` and `npx motionlabs setup`.

**Before your first video in a session, read the guide's core in full**: MCP `motion_guide` or `npx motionlabs guide`.
It has the mandatory workflow, the quality rules, the essential format, recipes by scene type and the QA checklist,
plus an index of per-topic references (text, effects/light, 3D, HTML, vector, audio, catalog, every lint rule…):
open one by name with `motion_guide { "ref": "<name>" }` or `npx motionlabs guide <name>` when the task needs it.

## Workflow

1. Gather brand inputs: colors (hex), fonts (files), logo/product images, format (9:16, 16:9, 1:1, 4:5), duration, exact copy.
   If the user has a Figma/brand file, extract colors, fonts and assets from it first.
2. Write a short storyboard (scenes, seconds, exact text, motion per scene) and share it in one message before building.
3. Create the project inside the user's repo (default `videos/<slug>.motion`) and import assets. Keep the returned asset ids.
4. Build the whole project (TypeScript SDK `motionlabs/sdk` if you can run code, otherwise JSON) and write it.
   Validation errors come back with exact paths — fix those paths only.
5. **QA**: render stills every 0.25–0.5 s and LOOK at the image. Check the guide's checklist (legibility, contrast,
   nothing cut, letters upright, transitions with matching colors, enough reading time). Fix and repeat.
6. Render the MP4. Report: file path, storyboard summary, substitutions (e.g. fallback fonts), and anything to validate.

## Rules that prevent most mistakes

- Keyframe `time` is relative to the **layer** start; layer `start` is relative to the **scene** start.
- Layers are back-to-front: the first one is behind. Scene background = full-frame rect as the first layer.
- Transitions = a cover layer at the end of scene A + scene B starting with the same background color.
- Text animator offsets (`x`, `y`) are in **line heights**, not pixels.
- Imported fonts: use the `fontFamily` + `fontWeight` returned by the import.
- Never invent asset ids; never reference files outside the project's `assets/`.

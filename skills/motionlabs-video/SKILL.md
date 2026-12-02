---
name: motionlabs-video
description: Create motion design videos (launch videos, ads, teasers, product demos, Reels/Stories, kinetic typography, animated brand pieces) as MP4 with the Motionlabs engine, using a director → builder → visual-critic loop. Use whenever the user asks to make, animate, edit or render a video or motion graphic, or mentions Motionlabs or a .motion project folder.
---

# Motionlabs video

Motionlabs renders a `project.json` (scenes → layers → keyframes) to MP4, deterministically. The same folder opens in
the visual editor for humans (`npx motionlabs studio`).

## Tools

- **MCP available** (server `motionlabs`: `motion_guide`, `project_review`, `render_stills`, `render_video`,
  `audio_generate`…): use them. **Otherwise the CLI**: `npx motionlabs <command>` (`help` lists them).
  If `npx motionlabs` is not found, the package is not installed here — tell the user to run
  `npm i -D <path-or-git-url-of-motionlabs>` and `npx motionlabs setup`.
- **Guide**: the core (`motion_guide` / `npx motionlabs guide`) is read in full before the first video of a session;
  per-topic references by name (`motion_guide { "ref": "<name>" }` / `npx motionlabs guide <name>`).

## The loop (new videos)

Quality comes from three different jobs. Blind reviews showed the engine guarantees the floor, but the score
(7 vs 8.5+) is decided by direction and by looking at real frames — so each job has its own specialist subagent,
installed by `npx motionlabs setup` in `.claude/agents/`:

| step | subagent | output |
|---|---|---|
| 1. Concept | `motionlabs-diretor` | `STORYLINES.md` (3 story lines, one bold, one chosen) → `CONCEITO.md` — the chosen idea, Hook → Proof → Turn → Call structure, key cut, scene table with exact copy, palette, type, product, music, CTA, risks → `SPEC.md` — every adjective as a number, a change every 1–2 s, a living BANNED list |
| 2. Build | `motionlabs-montador` | the project (SDK script), lint `ready`, a stills sheet, `GAPS.md` (what fell short, honestly) |
| 3. Critique | `motionlabs-critico` | `CRITICA.md` — P0 (blocks) / P1 (improves) / P2 (polish) with timestamps and a concrete fill for every still/sparse stretch, the "Medido vs. olhado" table, verdict APROVADO (zero P0) / CORRIGIR |
| 4. Fix | `motionlabs-montador` (with CRITICA.md) | fixes every P0, then the P1 that fit (P2 only with a round to spare), lint `ready` again |
| 5. Render | `motionlabs-montador` | the MP4 |

Models: director and critic run on Opus (taste and judgment decide the score); the builder runs on Sonnet (it is
~60 % of the tokens and follows a written contract). The `model:` line in each agent file sets this; change it there.

How to run it:

1. **Briefing**: collect format (9:16, 16:9, 1:1, 4:5), duration, exact copy, brand inputs (hex colors, font files,
   logo/product images, a brand kit or Figma). Ask only what is missing and blocking; otherwise decide sensibly.
2. Call **`motionlabs-diretor`** with the full briefing and the project folder (default `videos/<slug>.motion`).
   Show the user the 3 story lines (`STORYLINES.md`, the recommended one first, one of them bold) and the summary it
   returns; if the user picks another or wants changes, send that back to the director.
3. Call **`motionlabs-montador`** with the folder ("build from CONCEITO.md").
4. **Blind pass, then the critic.** A subagent cannot open another, so you (the orchestrator) do the blind pass: render
   `<project>/.motionlabs/critica/geral.png` (`stills <dir> <out.png> --every 0.25`, or MCP `render_stills` with `every: 0.25` and
   `out: ".motionlabs/critica/geral.png"`) and `cortes.png` (`stills --cuts`, or `render_stills` with `cuts: true` and `out`), call
   **`motionlabs-critico`** with `MODO CEGO` and only those two paths (it reads just the images and answers what it
   sees per second, writing nothing). Then call the critic normally with the folder, the briefing and those notes: they
   enter its "Medido vs. olhado" table as "olhado (cego)".
5. If the verdict is **CORRIGIR** (any P0 left), call the builder again ("fix CRITICA.md round N"), then repeat step 4
   (blind pass included).
   **At most 3 critique rounds**; if still not approved, render anyway and tell the user the open items.
6. When **APROVADO** (or after round 3), have the builder render the MP4. Report to the user: file path, the concept in
   one line, the critic's final verdict (P0/P1/P2 left), open items, substitutions (fallback fonts, etc.).

Small edits to an existing video (change a text, a color, a duration) don't need the loop: edit, `review` until
`ready`, look at the frames around the change, render.

**No subagents available** (other hosts, or not installed)? Do the three jobs yourself in this order, and keep them
separate: write CONCEITO.md first; build; then, looking only at rendered frames, write CRITICA.md in P0/P1/P2 (measure with `project_review`/`layer_measure` first) with the rubric from
`.claude/agents/motionlabs-critico.md` (or the guide's "O que derrubou a nota" table) and be as harsh as a paying client.

## Rules that prevent most mistakes

- Keyframe `time` is relative to the **layer** start; layer `start` is relative to the **scene** start.
- Layers are back-to-front: the first one is behind. Scene background = full-frame rect as the first layer.
- Transition covers stay on top (`coversOnTop`), are born from an element that leaves or a free spot — never on top of
  text that stays — and use the palette's colors.
- Text animator offsets (`x`, `y`) are in **line heights**, not pixels. Titles over 8 characters reveal by word.
- Parenting does not pass opacity to children (fade the children or use a comp).
- Imported fonts: use the `fontFamily` + `fontWeight` returned by the import. Never invent asset ids; never reference
  files outside the project's `assets/`.
- The automatic critic's number stops at 8.0 by design: `ready` (0 warnings, no strong signal) is the gate, not the score.

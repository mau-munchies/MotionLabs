// The grid of the Studio surface in numbers (spec §3). The same values live in styles.css as tokens (--left-w, --right-w,
// --rail-w, --surface-px, --panel-gap): the CSS draws the columns, this file only answers "does the stage still fit?" so the
// left column can fold itself into the rail before the stage gets squeezed.

export const HDR_H = 44;
export const SURFACE_PX = 22;
export const SURFACE_PT = 14;
export const PANEL_GAP = 14;
export const RAIL_W = 44;
/** the stage never gets narrower than this: the left column folds first */
export const STAGE_MIN = 200;
/** at or below this width the phone layout takes over (one panel at a time): nothing folds there */
export const MOBILE_MAX = 760;

/** the stage card (spec §3, plan D3): the frame fits between the tool dock (top) and the player bar (foot) that float over it */
export const STAGE_TOP_INSET = 44;
export const STAGE_BOTTOM_INSET = 76;
/** below this stage width the pointing tools move into "Mais ferramentas" */
export const STAGE_NARROW = 560;
/**
 * below this stage (card) width the dock, the crumb and the zoom chip no longer fit in one row even with the crumb ellipsized to its
 * scene name: the crumb and the zoom chip drop to a row under the dock. Above it the mock's single row holds (the crumb takes what the
 * centred dock leaves on its side).
 */
export const STAGE_CROWDED = 790;
/** the extra top room (px) that second row takes from the frame */
export const STAGE_ROW_EXTRA = 38;
/** below this stage content width (the container query, card − 28) the crumb drops "W × H · fps" first, before it has to ellipsize the names */
export const CRUMB_META_MIN = 960;

const clamp = (lo: number, v: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** `--left-w`: clamp(280px, 34vw, 400px) */
export const leftWidth = (W: number) => clamp(280, 0.34 * W, 400);
/** `--right-w`: clamp(264px, 20vw, 320px) */
export const rightWidth = (W: number) => clamp(264, 0.2 * W, 320);

/** what is left for the stage in a window `W` wide: two side margins, two gaps, the left column (or its rail) and the Inspector */
export const stageWidth = (W: number, folded: boolean) => W - 2 * SURFACE_PX - 2 * PANEL_GAP - (folded ? RAIL_W : leftWidth(W)) - rightWidth(W);

/** the left column folds by itself when the stage would be narrower than STAGE_MIN (never on a phone) */
export const shouldAutoFold = (W: number) => W > MOBILE_MAX && stageWidth(W, false) < STAGE_MIN;

// ---------- the timeline's height (spec §3) ----------
/** the timeline never gets shorter than this */
export const TL_MIN = 160;
/**
 * what the window keeps above the timeline: header + top margin + the stage (never under STAGE_MIN tall) + the gap under it + the gap
 * between the surface and the window foot. The ceiling of the timeline is the window height minus this.
 */
export const TL_KEEP_ABOVE = HDR_H + SURFACE_PT + STAGE_MIN + PANEL_GAP + PANEL_GAP;
/** a press of ↑ / ↓ on the resizer */
export const TL_STEP = 16;

/** the height of a timeline nobody resized: 40 % of the window under the header (the tl-h formula of the mock), at least TL_MIN */
export const defaultTimelineHeight = (H: number) => Math.max(TL_MIN, Math.round((H - 84) * 0.4) - 41);
/** a height the user chose, kept between TL_MIN and what leaves the stage its minimum */
export const clampTimelineHeight = (h: number, H: number) => Math.round(Math.max(TL_MIN, Math.min(h, H - TL_KEEP_ABOVE)));

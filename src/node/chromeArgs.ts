/**
 * Chromium flags for every browser that renders frames (engine, exporter, regress). All render canvases are CPU
 * canvases already (willReadFrequently — tests/unit/cpu-canvas.test.ts); this is the safety net: a GPU-accelerated 2D
 * canvas anywhere on the page changed how large glyphs rasterize on the export canvas, by ±1 between runs.
 */
export const RENDER_CHROME_ARGS = ['--disable-accelerated-2d-canvas'];

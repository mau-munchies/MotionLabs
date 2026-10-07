/**
 * Time parameters of the CLI and MCP in the flexible notation (src/model/timeSpec.ts): 2.4 / "2.4s" / "f72" / "b12" /
 * "bar3" / "b12+f3" — resolved with the project's fps and beat grid (settings.beat). The error names the option.
 */
import { parseTime, type TimeBase, type TimeSpec } from '../model/timeSpec';
import type { Project } from '../model/schema';

export function timeBase(project: Pick<Project, 'settings'>): TimeBase {
  const b = project.settings.beat;
  return { fps: project.settings.fps, ...(b ? { bpm: b.bpm, offset: b.offset, beatsPerBar: b.beatsPerBar } : {}) };
}

/** one time (undefined stays undefined); `name` goes in the error, e.g. "--at" or "at" */
export function timeArg(spec: TimeSpec | undefined | null, project: Pick<Project, 'settings'>, name: string): number | undefined {
  if (spec === undefined || spec === null || spec === '') return undefined;
  try {
    return parseTime(typeof spec === 'string' ? spec.trim() : spec, timeBase(project));
  } catch (e) {
    throw new Error(`${name}: ${(e as Error).message}`);
  }
}

/** a list: an array, or a comma-separated string ("0,b4,f90") */
export function timesArg(spec: TimeSpec[] | string | undefined | null, project: Pick<Project, 'settings'>, name: string): number[] | undefined {
  if (spec === undefined || spec === null || spec === '') return undefined;
  const list = Array.isArray(spec) ? spec : String(spec).split(',');
  return list.map((s, i) => timeArg(typeof s === 'string' ? s.trim() : s, project, `${name}[${i}]`)!);
}

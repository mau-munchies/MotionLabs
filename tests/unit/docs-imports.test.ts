// The docs import what the package really exports: every name in `import { … } from 'motionlabs/node' | 'motionlabs/sdk'`
// across the guide (core and references), INTEGRATION and README exists in that entry point.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import * as nodeApi from '../../src/node';
import * as sdkApi from '../../src/sdk';

const files = ['docs/AGENT_GUIDE.md', 'docs/INTEGRATION.md', 'README.md', ...fs.readdirSync('docs/guide').map((f) => `docs/guide/${f}`)];

describe('docs: imports match the package', () => {
  it('every imported name exists in motionlabs/node or motionlabs/sdk', () => {
    let count = 0;
    for (const f of files) {
      const text = fs.readFileSync(path.resolve(f), 'utf8');
      for (const m of text.matchAll(/import\s*\{([^}]+)\}\s*from\s*'motionlabs\/(node|sdk)'/g)) {
        const api = (m[2] === 'node' ? nodeApi : sdkApi) as Record<string, unknown>;
        for (const raw of m[1].split(',')) {
          const name = raw.trim().split(/\s+as\s+/)[0].trim();
          if (!name || name.startsWith('type ')) continue;
          count++;
          expect(api[name], `${f}: ${name} from motionlabs/${m[2]}`).toBeDefined();
        }
      }
    }
    expect(count).toBeGreaterThan(20);
  });

  it('motionlabs/node re-exports the whole SDK (the docs tell scripts to import everything from it)', () => {
    for (const k of Object.keys(sdkApi)) expect((nodeApi as Record<string, unknown>)[k], k).toBe((sdkApi as Record<string, unknown>)[k]);
  });
});

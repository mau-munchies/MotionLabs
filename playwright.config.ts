import { defineConfig } from '@playwright/test';
import os from 'node:os';
import path from 'node:path';

// each agent running e2e in parallel sets its own E2E_PORT
const PORT = Number(process.env.E2E_PORT ?? 5191);
export const E2E_PROJECTS_DIR = path.join(os.tmpdir(), 'motionlabs-e2e-projects');

export default defineConfig({
  testDir: 'tests/e2e',
  // a cold Vite start (dependency pre-bundling + transforming the editor) can take minutes on a busy machine
  timeout: 300_000,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    // uses the installed Chrome; run `npx playwright install chromium` to use the bundled one instead
    channel: process.env.PW_CHANNEL ?? 'chrome',
    viewport: { width: 1600, height: 950 },
  },
  projects: [
    { name: 'editor', testIgnore: '**/ui-kit.spec.ts' },
    { name: 'ui-kit', testMatch: '**/ui-kit.spec.ts', use: { baseURL: `http://127.0.0.1:${PORT + 1}` } },
  ],
  webServer: [{
    command: 'npx tsx server/index.ts',
    url: `http://127.0.0.1:${PORT}/api/config`,
    reuseExistingServer: false,
    timeout: 180_000, // several agents share this machine: a cold tsx + vite start can take a while
    env: {
      PORT: String(PORT),
      // no HMR: other sessions editing files would reload the page mid-test
      MOTION_NO_HMR: '1',
      // the built editor (cached by source hash): a cold Vite dev start took minutes here
      MOTION_PREBUILT: '1',
      MOTION_PROJECTS_DIR: E2E_PROJECTS_DIR,
      MOTION_EXPORTS_DIR: path.join(os.tmpdir(), 'motionlabs-e2e-exports'),
    },
  }, {
    command: 'npx tsx server/index.ts',
    url: `http://127.0.0.1:${PORT + 1}/api/config`,
    reuseExistingServer: false, timeout: 180_000,
    env: { PORT: String(PORT + 1), MOTION_NO_HMR: '1', MOTION_PREBUILT: '', MOTION_PROJECTS_DIR: E2E_PROJECTS_DIR },
  }],
});

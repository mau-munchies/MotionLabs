import path from 'node:path';

export const PACKAGE_ROOT = path.resolve(import.meta.dirname, '..');
export const guidePath = () => path.join(PACKAGE_ROOT, 'docs', 'AGENT_GUIDE.md');

import { createServer } from 'node:http';
import { createApp } from './app';
import { projectsDir, exportsDir } from './files';
import { ffmpegAvailable } from './exporter';

const PORT = Number(process.env.PORT ?? 5173);
const HOST = '127.0.0.1';

// a failing request or export must never take the editor down
process.on('unhandledRejection', (e) => console.error('unhandled rejection:', e));
process.on('uncaughtException', (e) => console.error('uncaught exception:', e));

const httpServer = createServer();
// clients (the editor, tests, agents polling a job) reuse idle sockets: closing them after Node's default 5 s races
// with a request in flight and shows up as ECONNRESET under load
httpServer.keepAliveTimeout = 65_000;
httpServer.headersTimeout = 66_000;
// MOTION_PREBUILT=1 serves the built editor (tests on a busy machine; no dev transforms, no HMR)
const prebuilt = process.env.MOTION_PREBUILT ? await (await import('../src/node/renderBundle')).renderBundle() : null;
const { app } = await createApp({ baseUrl: () => `http://${HOST}:${PORT}`, httpServer, hmr: !process.env.MOTION_NO_HMR, prebuilt });
httpServer.on('request', app);
httpServer.listen(PORT, HOST, () => {
  const ff = ffmpegAvailable();
  console.log(`\n  Motionlabs editor → http://localhost:${PORT}\n`);
  console.log(`  Projetos: ${projectsDir()}`);
  console.log(`  Exports:  ${exportsDir()}`);
  console.log(`  ffmpeg:   ${ff.ok ? ff.version : 'NÃO ENCONTRADO (export desativado até instalar)'}\n`);
});

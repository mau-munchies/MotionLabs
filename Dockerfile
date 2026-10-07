# Motionlabs headless: MCP over HTTP (agents on other machines), CLI, render with Chromium + ffmpeg.
#   docker build -t motionlabs .
#   docker run -p 7420:7420 -e MOTIONLABS_TOKEN=<segredo> -v "$PWD/videos:/work" motionlabs
# Agents connect to http://<host>:7420/mcp with "Authorization: Bearer <segredo>"; everything they create stays
# in /work (the mounted folder). Renders download from GET /files/<path inside /work>.
FROM node:22-bookworm-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg ca-certificates fonts-noto-color-emoji \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json ./
# --ignore-scripts: `prepare` builds the precompiled CLI, which needs the sources — built right after they are copied
RUN npm ci --no-audit --no-fund --ignore-scripts \
 && npx playwright install --with-deps chromium

COPY . .
RUN node scripts/build-cli.mjs

ENV MOTIONLABS_ROOT=/work
VOLUME ["/work"]
EXPOSE 7420

CMD ["node", "bin/motionlabs.mjs", "mcp", "--http", "--host", "0.0.0.0", "--port", "7420", "--root", "/work"]

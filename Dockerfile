# HuntYourTrack — the application image (site + API on port 3000)
#
# This is THE image. There used to be two: `Dockerfile` at the root, an nginx image serving
# frontend/ alone on port 80, and `Dockerfile.app`, the real stack. Every platform that
# auto-detects ./Dockerfile therefore built the one with no API in it: the catalogue rendered from
# the shipped JSON, every account flow 404ed, and the pages made that look deliberate (they fall
# back to a static preview rather than showing an error). The name a build system finds by default
# is now the right artefact, and there is nothing left to pick wrongly.
#
#   docker build -t huntyourtrack/app:2.0.0 .
#   docker compose up -d --build
#
# One process serves both the site and the API: backend/server.js mounts /api/v1 and serves
# frontend/ itself, so there is no second web server and no proxy to configure.
#
# The container runs the full stack and says so: scripts/docker/docker-entrypoint.sh refuses to start
# unless DATABASE_MODE=full, because this image exists to serve the database, not the shipped
# dataset. `npm run start:lite` on a checkout is the way to run the dataset-only demo.

# ---- stage 1: production dependencies only ----------------------------------
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
# npm ci installs exactly what package-lock.json pins; devDependencies (playwright)
# are left out of the runtime image
RUN npm ci --omit=dev --no-audit --no-fund

# An install that cannot load the two drivers is an image that builds, starts and dies on its first
# query. That happened: /app/node_modules/mysql2 came out holding only node_modules/iconv-lite and no
# package.json of its own, on a build that hit ECONNRESET and ETIMEDOUT against the registry, and npm
# still exited 0. The layer therefore proves both drivers resolve, here, where a failure is a failed
# build instead of a container that comes up healthy and then cannot reach its database.
RUN node -e "require('mysql2/promise'); require('mongodb'); const fs = require('fs'); for (const p of ['mysql2', 'mongodb']) { const f = 'node_modules/' + p + '/package.json'; if (!fs.existsSync(f)) throw new Error(p + ' is installed without its own package.json: the install is partial'); } console.log('[deps] mysql2 and mongodb load from this install');"

# ---- stage 2: runtime --------------------------------------------------------
FROM node:22-alpine AS runtime

ENV NODE_ENV=production \
    PORT=3000 \
    HOST=0.0.0.0

# run as an unprivileged user, never as root
RUN addgroup -S hyt && adduser -S -G hyt -h /app hyt

WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY package.json package-lock.json ./
COPY backend ./backend
COPY database ./database
COPY scripts ./scripts
COPY frontend ./frontend

# the lite data layer writes its state file here; the folder must be writable by hyt
RUN mkdir -p /app/.data && chown -R hyt:hyt /app/.data /app

USER hyt

EXPOSE 3000

# the same health route the app exposes; a container that cannot answer is not up
HEALTHCHECK --interval=30s --timeout=5s --start-period=45s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["/app/scripts/docker/docker-entrypoint.sh"]
CMD ["node", "backend/server.js"]

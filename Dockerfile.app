# HuntYourTrack — the application image (site + API on port 3000)
#
# One process serves both: backend/server.js serves /api/v1/* and the frontend/
# folder, so there is no second web server to run and no proxy to configure.
#
#   docker build -f Dockerfile.app -t huntyourtrack/app:2.0.0 .
#   docker run --env-file .env -p 3000:3000 huntyourtrack/app:2.0.0
#
# The other two Dockerfiles in this repository are kept as they were:
#   Dockerfile          the original nginx image for frontend/ alone
#   backend/Dockerfile  the original single-stage API image
# Neither is used by docker-compose.yml.

# ---- stage 1: production dependencies only ----------------------------------
FROM node:20-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
# npm ci installs exactly what package-lock.json pins; devDependencies (playwright)
# are left out of the runtime image
RUN npm ci --omit=dev --no-audit --no-fund

# ---- stage 2: runtime --------------------------------------------------------
FROM node:20-alpine AS runtime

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

ENTRYPOINT ["/app/scripts/docker-entrypoint.sh"]
CMD ["node", "backend/server.js"]

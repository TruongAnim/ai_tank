# ====================================================================================
# The AI Tank arena as one image.
#
#   docker compose up -d --build
#
# Three stages, so what ships carries neither the build toolchain nor the dev
# dependencies:
#
#   frontend   builds the Vue app into web/frontend/dist
#   deps       installs the backend's production dependencies
#   runtime    the repo, those two results, node and python3
#
# The runtime needs the WHOLE repo, not just web/backend. The judge spawns
# Server/Server.js, an uploaded bot finds PyWS and NodeWS through the
# AI_TANK_SDK variable pointing here, and the guide page zips
# Bots/C++/C++Template on request.
# ====================================================================================

# ------------------------------------------------------------------- frontend
FROM node:24-bookworm-slim AS frontend
WORKDIR /build

# Manifests first. This layer is then reused by every build that does not
# change the dependency list, which is almost all of them.
COPY web/frontend/package.json web/frontend/package-lock.json ./
RUN npm ci

COPY web/frontend/ ./
RUN npm run build

# ----------------------------------------------------------------------- deps
FROM node:24-bookworm-slim AS deps
WORKDIR /build

COPY web/backend/package.json web/backend/package-lock.json ./
RUN npm ci --omit=dev

# -------------------------------------------------------------------- runtime
FROM node:24-bookworm-slim AS runtime

# python3 runs the Python bots. The standard library is enough - PyWS imports
# nothing outside it - so there is no pip step. curl is for the health check.
#
# procps is only there for ps. The slim image has none, and without it the
# first thing you want during a stuck match - what is actually running in here -
# is unanswerable. It costs about a megabyte.
RUN apt-get update \
	&& apt-get install -y --no-install-recommends python3 curl procps \
	&& rm -rf /var/lib/apt/lists/*

# Everything runs unprivileged, the same way docs/DEPLOYMENT.md sets up a
# botrunner user on a VPS. The base image already owns uid 1000 with its "node"
# user; rename it rather than adding a second one, so the uid stays 1000 - that
# is what a bind-mounted ./data is owned by on a Linux host.
RUN usermod --login botrunner --home /home/botrunner --move-home node \
	&& groupmod --new-name botrunner node

WORKDIR /app

# The game itself, and everything a running match reaches for.
COPY --chown=botrunner:botrunner Server/   ./Server/
COPY --chown=botrunner:botrunner Bots/     ./Bots/
COPY --chown=botrunner:botrunner NodeWS/   ./NodeWS/
COPY --chown=botrunner:botrunner lib/      ./lib/
COPY --chown=botrunner:botrunner Observer/ ./Observer/
COPY --chown=botrunner:botrunner docs/     ./docs/
COPY --chown=botrunner:botrunner scripts/  ./scripts/
COPY --chown=botrunner:botrunner README.md ./

COPY --chown=botrunner:botrunner web/backend/ ./web/backend/
COPY --from=deps     --chown=botrunner:botrunner /build/node_modules ./web/backend/node_modules
COPY --from=frontend --chown=botrunner:botrunner /build/dist         ./web/frontend/dist

# Created here so the container still starts when nothing is mounted over it.
RUN mkdir -p /app/data/bots /app/data/replays \
	&& chown -R botrunner:botrunner /app/data

USER botrunner
WORKDIR /app/web/backend

ENV NODE_ENV=production \
	PORT=8080 \
	RELAY_PORT=8081 \
	BOT_DIR=/app/data/bots \
	REPLAY_DIR=/app/data/replays

EXPOSE 8080 8081

# Not proof that a match can run, but proof the process is up and its store
# answered. Compose uses it to hold cloudflared back until the site is ready.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
	CMD curl -fsS http://127.0.0.1:8080/api/health || exit 1

CMD ["node", "src/index.js"]

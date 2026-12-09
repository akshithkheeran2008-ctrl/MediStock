# MediStock backend image. Build context MUST be the repo root (the backend
# imports the shared engine/data under src/):
#   docker build -f backend/Dockerfile -t medistock-backend .
# No npm install: the backend uses only Node built-ins (node:http,
# node:sqlite, node:crypto). package.json is copied for "type": "module".
FROM node:24-alpine

ENV NODE_ENV=production \
    PORT=8787 \
    DB_PATH=/data/medistock.sqlite

WORKDIR /app
COPY package.json ./
COPY backend ./backend
COPY src/data ./src/data
COPY src/services ./src/services
COPY src/constants ./src/constants
COPY src/security ./src/security
COPY src/utils ./src/utils

# SQLite database lives on a mounted volume at /data (see render.yaml disk).
RUN mkdir -p /data && chown node:node /data
VOLUME ["/data"]

USER node
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -qO- "http://127.0.0.1:${PORT:-8787}/api/health" || exit 1
CMD ["node", "backend/server.js"]

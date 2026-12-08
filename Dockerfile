FROM node:20-alpine

# better-sqlite3 ships prebuilt binaries for alpine; add build tools as fallback
RUN apk add --no-cache python3 make g++ || true

WORKDIR /app
COPY server/package.json server/package-lock.json ./server/
RUN cd server && npm ci --omit=dev

COPY server/src ./server/src
COPY client ./client

ENV NODE_ENV=production \
    PORT=3307 \
    MINGO_DATA_DIR=/app/data \
    MINGO_MAP_COUNT=1500

VOLUME ["/app/data"]
EXPOSE 3307

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3307/health | grep -q '"ok":true' || exit 1

CMD ["node", "server/src/index.js"]

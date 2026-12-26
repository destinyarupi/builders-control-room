FROM node:22-alpine
# pg_dump and pg_restore for optional nightly backups.
RUN apk add --no-cache postgresql17-client
ENV NODE_ENV=production DATA_DIR=/data
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY settings.json ./
COPY src ./src
COPY public ./public
COPY migrations ./migrations
COPY scripts ./scripts
RUN mkdir -p /data && chown node:node /data
VOLUME /data
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=10s --start-period=15s CMD wget -qO /dev/null http://127.0.0.1:3000/health
CMD ["node", "src/server.js"]

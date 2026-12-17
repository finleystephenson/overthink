# Overthought & Co., walk-in server. Build: docker build -t overthought . (see deploy/README.md)
FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production
# Dependencies first, so code changes do not reinstall them.
COPY package.json pnpm-lock.yaml ./
RUN corepack enable && pnpm install --prod --frozen-lockfile
COPY . .
# Build the company's five years of history and the shop site once, into the image.
RUN node bin/ensure-world.mjs
USER node
EXPOSE 8787
# The host (Railway, or Caddy in deploy/compose.yml) is the only thing that reaches this port, and it handles HTTPS.
# MAX_SANDBOXES follows memory: about 320 MB for the first desk and 145 MB for each one after (measured on a Mac).
CMD ["sh", "-c", "exec node infrastructure/server/main.mjs --host 0.0.0.0 --port ${PORT:-8787} --hosted --walk-in-only --walk-in-per-hour ${DESKS_PER_HOUR:-30} --trust-proxy --plugins events,audience --max-sandboxes ${MAX_SANDBOXES:-20} --idle-minutes ${IDLE_MINUTES:-20} --max-age-hours 4"]

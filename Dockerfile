# Construit l'application, puis le serveur qui la livre et tient les données.
FROM node:26-slim AS construction
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run typecheck && npm test && npm run build && npm prune --omit=dev

FROM node:26-slim
ENV NODE_ENV=production PORT=8080 ROBERT_SITE=/app/dist/web
WORKDIR /app
COPY --from=construction /src/package.json ./
COPY --from=construction /src/node_modules ./node_modules
COPY --from=construction /src/core ./core
COPY --from=construction /src/server ./server
COPY --from=construction /src/dist/web ./dist/web
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s CMD ["node", "-e", "fetch('http://127.0.0.1:' + process.env.PORT + '/v1/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "server/main.ts"]

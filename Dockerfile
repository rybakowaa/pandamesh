FROM node:22-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/package.json
COPY apps/api/package.json apps/api/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY packages/contracts/package.json packages/contracts/package.json
RUN npm ci
COPY tsconfig.base.json ./
COPY apps/api apps/api
COPY apps/web apps/web
COPY packages/shared packages/shared
COPY marketplace marketplace
COPY docs/PandaMesh-crypto-simulation-v2-ru.pdf docs/PandaMesh-crypto-simulation-v2-ru.pdf
COPY scripts/start-production.mjs scripts/start-production.mjs
ENV NEXT_PUBLIC_API_URL=/api
RUN npm run build -w @pandamesh/shared && npm run build -w @pandamesh/api && npm run build -w @pandamesh/web

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=8080 DATABASE_PATH=/data/pandamesh
COPY --from=build /app /app
EXPOSE 8080
CMD ["node", "scripts/start-production.mjs"]

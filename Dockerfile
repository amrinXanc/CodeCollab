FROM node:22-bookworm-slim AS base
WORKDIR /app
COPY package*.json ./
COPY prisma ./prisma
RUN npm ci --no-fund --no-audit
COPY execute.mjs quick.mjs wasm.mjs languages.mjs shared.mjs ./

FROM base AS build
COPY . .
RUN npm run build

FROM base AS executor
COPY executor.mjs executor-client.mjs ./
RUN mkdir /ipc && chown node:node /ipc
USER node
CMD ["node","executor.mjs"]

FROM base AS worker
COPY worker.mjs executor-client.mjs ./
COPY infra/worker-health.mjs ./infra/
USER node
CMD ["node","worker.mjs"]

FROM base AS api
COPY server.mjs security.mjs accounts.mjs account-links.mjs projects.mjs snapshot.mjs rooms.mjs database.mjs runner.mjs grading.mjs seed.mjs ./
COPY --from=build /app/dist ./dist
RUN mkdir .data && chown node:node .data
ENV HOST=0.0.0.0 PORT=3001
EXPOSE 3001
USER node
CMD ["node","server.mjs"]

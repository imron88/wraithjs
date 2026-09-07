FROM node:22-alpine AS base

WORKDIR /app

COPY package*.json ./
COPY tsconfig.base.json ./
COPY packages/ ./packages/
COPY apps/worker/ ./apps/worker/
COPY wraithjs.config.yaml ./

RUN npm ci
RUN npm run generate --workspace=@wraithjs/db
RUN npm run build --workspace=@wraithjs/shared
RUN npm run build --workspace=@wraithjs/rules
RUN npm run build --workspace=@wraithjs/db
RUN npm run build --workspace=@wraithjs/worker

CMD ["node", "apps/worker/dist/index.js"]

FROM node:22-alpine AS base

WORKDIR /app

COPY package*.json ./
COPY tsconfig.base.json ./
COPY packages/ ./packages/
COPY apps/web/ ./apps/web/
COPY wraithjs.config.yaml ./

RUN npm ci
RUN npm run generate --workspace=@wraithjs/db
RUN npm run build --workspace=@wraithjs/shared
RUN npm run build --workspace=@wraithjs/rules
RUN npm run build --workspace=@wraithjs/db
RUN npm run build --workspace=@wraithjs/web

EXPOSE 3000

ENV PORT=3000
ENV NODE_ENV=production

CMD ["npm", "run", "start", "--workspace=@wraithjs/web"]

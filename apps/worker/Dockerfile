FROM node:22-bookworm-slim AS base

# Install system dependencies for Chromium / Playwright headless crawling
RUN apt-get update && apt-get install -y --no-install-recommends \
    chromium \
    libnss3 \
    libatk1.0-0 \
    libatk-bridge2.0-0 \
    libcups2 \
    libdrm2 \
    libxcomposite1 \
    libxdamage1 \
    libxrandr2 \
    libgbm1 \
    libpango-1.0-0 \
    libasound2 \
    ca-certificates \
    fonts-liberation \
    openssl \
    && rm -rf /var/lib/apt/lists/*

ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
ENV PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium

WORKDIR /app

COPY package*.json ./
COPY tsconfig.base.json ./
COPY packages/ ./packages/
COPY apps/worker/ ./apps/worker/
COPY wraithjs.config.yaml ./
COPY docker-entrypoint.sh ./

RUN chmod +x docker-entrypoint.sh
RUN npm ci
RUN npx prisma generate --schema=packages/db/prisma/schema.prisma
RUN npm run build --workspace=@wraithjs/shared
RUN npm run build --workspace=@wraithjs/rules
RUN npm run build --workspace=@wraithjs/worker

ENTRYPOINT ["./docker-entrypoint.sh"]
CMD ["node", "apps/worker/dist/index.js"]

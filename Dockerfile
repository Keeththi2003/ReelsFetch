FROM node:22-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json ./
COPY scripts ./scripts
RUN npm ci --omit=dev

COPY src ./src
COPY index.js ./

ENV NODE_ENV=production
USER node
EXPOSE 4000
CMD ["node", "index.js"]

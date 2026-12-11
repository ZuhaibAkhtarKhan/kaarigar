# Single container: Node serves the API, real-time socket and the built React app.
FROM node:26-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci
COPY . .
RUN npm run build

FROM node:26-slim
# ffmpeg makes an H.264 copy of each job video so it plays on every phone (server/src/services/playable.ts).
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production PORT=8080 DATA_DIR=/data
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci --omit=dev -w server && npm cache clean --force
COPY server server
# Made-up sample cards, for `node server/src/scripts/check-gemini.ts` on the server.
COPY samples samples
COPY --from=build /app/client/dist client/dist
VOLUME /data
EXPOSE 8080
CMD ["node", "server/src/index.ts"]

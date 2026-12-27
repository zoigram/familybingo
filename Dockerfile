# Todo lo que ejecuta algo va en esta etapa, para crear la imagen ARM sin emular.
FROM --platform=$BUILDPLATFORM node:22-alpine AS dependencias
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
RUN mkdir /data

FROM node:22-alpine
ENV NODE_ENV=production DATA_DIR=/data
WORKDIR /app
COPY --from=dependencias /app/node_modules node_modules
COPY --from=dependencias --chown=node:node /data /data
COPY package.json ./
COPY server server
COPY public public
USER node
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:3000/salud || exit 1
CMD ["node", "server/index.js"]

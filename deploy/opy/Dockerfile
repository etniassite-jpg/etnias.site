# Casa Opy (prÃ©via Node) para a VPS. Build a partir da raiz do repositÃ³rio:
#   docker compose -f deploy/opy/compose.yaml build
# Antes do build, gere as pÃ¡ginas: docker run --rm -v "$PWD":/app -w /app php:8.2-cli php scripts/export-opy-preview.php
# VersÃ£o fixada pelo digest (S-18); para atualizar: docker pull node:22-alpine e trocar o sha256 apÃ³s testar.
FROM node:22-alpine@sha256:0e1754758c2df4cfa3e68d59e2e1b7374bb7fd9ea6328eaaacf15cc934af8202
WORKDIR /app
COPY preview/package.json preview/package-lock.json preview/
RUN cd preview && npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY preview/server preview/server
COPY preview/i18n preview/i18n
COPY preview/middleware.js preview/public-posts.json preview/
COPY preview/dist/public preview/dist/public
COPY scripts/opy-preview-server.mjs scripts/opy-import-legacy.mjs scripts/
# U-03: ffmpeg para trocar vÃ­deos novos por uma versÃ£o leve (720p) em segundo plano. Sem ele o app funciona igual, sÃ³ sem a otimizaÃ§Ã£o.
RUN apk add --no-cache ffmpeg
RUN mkdir -p /data && chown node:node /data
USER node
# UTAC 042.2.2 (P-1): o commit fica gravado NA IMAGEM e é ele que o /api/health mostra.
# O publicar.sh passa --build-arg GIT_COMMIT=<commit>. Um build sem o arg deixa GIT_COMMIT definido e VAZIO:
# o health fica null (honesto), em vez de anunciar o commit de outro build. Fica no fim para não invalidar a cache do npm ci.
ARG GIT_COMMIT=""
ENV GIT_COMMIT=$GIT_COMMIT
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8101 OPY_LOCAL_DATA_DIR=/data
EXPOSE 8101
HEALTHCHECK --interval=30s --timeout=5s CMD wget -q -O /dev/null http://127.0.0.1:8101/api/health || exit 1
CMD ["node", "scripts/opy-preview-server.mjs"]

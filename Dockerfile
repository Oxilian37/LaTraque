# Serveur La Traque, prêt pour Coolify.
FROM node:22-alpine AS build
WORKDIR /app
COPY server/package*.json server/
# --include=dev : Coolify peut imposer NODE_ENV=production pendant la construction.
RUN cd server && npm ci --include=dev --no-audit --no-fund
COPY shared shared
COPY server server
RUN cd server && npm run build && npm prune --omit=dev --no-audit --no-fund

FROM node:22-alpine
# curl sert aux contrôles de santé de Coolify, su-exec à quitter root.
RUN apk add --no-cache curl su-exec
ENV NODE_ENV=production \
    PORT=8787 \
    DATA_DIR=/data \
    TRUST_PROXY=1
WORKDIR /app
COPY --from=build /app/server/node_modules node_modules
COPY --from=build /app/server/dist dist
COPY --from=build /app/server/package.json .
COPY docker/entrypoint.sh /usr/local/bin/traque-entrypoint
COPY docker/healthcheck.sh /usr/local/bin/traque-health
RUN chmod 755 /usr/local/bin/traque-entrypoint /usr/local/bin/traque-health \
    && mkdir -p /data && chown node:node /data
# Pas de VOLUME anonyme ici : le volume persistant est déclaré dans docker-compose.yaml.
EXPOSE 8787
HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 CMD ["traque-health"]
STOPSIGNAL SIGTERM
ENTRYPOINT ["traque-entrypoint"]
CMD ["node", "dist/index.js"]

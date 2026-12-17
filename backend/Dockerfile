FROM node:24.22.3-alpine@sha256:116b800c3754b440ee0aa3ed2f20f5bf3d99a554bfd9adeea09ea8017f6e85f5 AS dependencies
WORKDIR /app/backend
ARG ALPINE_MIRROR=https://dl-cdn.alpinelinux.org/alpine
RUN sed -i "s#https://dl-cdn.alpinelinux.org/alpine#${ALPINE_MIRROR%/}#g" /etc/apk/repositories \
    && apk --timeout 60 add --no-cache poppler-utils
COPY backend/package*.json ./
COPY backend/vendor ./vendor
ARG NPM_REGISTRY=https://registry.npmjs.org
RUN npm ci --omit=dev --registry="${NPM_REGISTRY}"

FROM node:24.22.3-alpine@sha256:116b800c3754b440ee0aa3ed2f20f5bf3d99a554bfd9adeea09ea8017f6e85f5
WORKDIR /app/backend
ARG ALPINE_MIRROR=https://dl-cdn.alpinelinux.org/alpine
RUN sed -i "s#https://dl-cdn.alpinelinux.org/alpine#${ALPINE_MIRROR%/}#g" /etc/apk/repositories \
    && apk --timeout 60 update \
    && apk --timeout 60 upgrade \
    && apk --timeout 60 add 'libcrypto3>=3.5.9-r2' 'libssl3>=3.5.9-r2' poppler poppler-data font-noto-cjk \
    && rm -rf /var/cache/apk/* \
    && rm -rf /usr/local/lib/node_modules /opt/yarn-* \
    && rm -f /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/yarn /usr/local/bin/yarnpkg
COPY --from=dependencies /app/backend/node_modules ./node_modules
# These three tools use Poppler's Splash renderer; pdftocairo and its Cairo/X11 dependencies are unused.
COPY --from=dependencies /usr/bin/pdfinfo /usr/bin/pdftotext /usr/bin/pdftoppm /usr/bin/
COPY backend/package*.json ./
COPY backend/src ./src
COPY shared /app/shared
COPY LICENSE /app/LICENSE
COPY THIRD_PARTY_NOTICES.md /app/licenses/THIRD_PARTY_NOTICES.md
COPY third_party/sharp-libvips-1.3.4-NOTICES.txt /app/licenses/sharp-libvips-NOTICES.txt
COPY backend/scripts ./scripts
RUN mkdir -p /app/data /app/backups && chown node:node /app/data /app/backups
USER node
ENV HOST=0.0.0.0 PORT=3001 DATABASE_PATH=/app/data/shopmate.sqlite
ARG VCS_REF=local
ENV VCS_REF=$VCS_REF
LABEL org.opencontainers.image.source="https://github.com/WangJinyangX/ShopMate-AI" \
      org.opencontainers.image.revision=$VCS_REF
HEALTHCHECK --interval=15s --timeout=3s --start-period=15s --retries=3 CMD node -e "fetch('http://127.0.0.1:3001/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
EXPOSE 3001
CMD ["node", "--import", "tsx", "src/index.ts"]

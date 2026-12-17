FROM node:24.22.3-alpine@sha256:116b800c3754b440ee0aa3ed2f20f5bf3d99a554bfd9adeea09ea8017f6e85f5 AS build
WORKDIR /app/frontend
COPY frontend/package*.json ./
ARG NPM_REGISTRY=https://registry.npmjs.org
RUN npm ci --registry="${NPM_REGISTRY}"
COPY frontend/ ./
COPY shared/ /app/shared/
RUN npm run build

FROM nginx:1.30.9-alpine-slim@sha256:2192246648c6f5e77d39051cc572201eca0eb006a4bad0347eeab4768415b682
ARG ALPINE_MIRROR=https://dl-cdn.alpinelinux.org/alpine
# The official image supplies its own nginx package and config at this version.
RUN sed -i "s#https://dl-cdn.alpinelinux.org/alpine#${ALPINE_MIRROR%/}#g" /etc/apk/repositories \
    && apk --timeout 60 update \
    && apk --timeout 60 upgrade --ignore nginx \
    && apk --timeout 60 add 'libcrypto3>=3.5.9-r2' 'libssl3>=3.5.9-r2' \
    && rm -rf /var/cache/apk/*
ARG VCS_REF=local
LABEL org.opencontainers.image.source="https://github.com/WangJinyangX/ShopMate-AI" \
      org.opencontainers.image.revision=$VCS_REF
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
RUN nginx -t
COPY --from=build /app/frontend/dist /usr/share/nginx/html
COPY LICENSE /usr/share/nginx/html/licenses/shopmate.txt
COPY THIRD_PARTY_NOTICES.md /usr/share/nginx/html/licenses/THIRD_PARTY_NOTICES.md
HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 CMD wget -q -O /dev/null http://127.0.0.1/api/health || exit 1
EXPOSE 80

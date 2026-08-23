# syntax=docker/dockerfile:1.7

ARG NODE_IMAGE=node:22.18.0-bookworm-slim
ARG NGINX_IMAGE=nginx:1.28.0-alpine

FROM ${NODE_IMAGE} AS build

ARG DEBIAN_MIRROR=deb.debian.org
ARG NPM_CONFIG_REGISTRY=https://registry.npmjs.org

ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
ENV NPM_CONFIG_REGISTRY=$NPM_CONFIG_REGISTRY
WORKDIR /app

RUN sed -i "s#deb.debian.org#$DEBIAN_MIRROR#g; s#security.debian.org#$DEBIAN_MIRROR#g" /etc/apt/sources.list.d/debian.sources \
    && apt-get update \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*

RUN corepack enable

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/shared-types/package.json packages/shared-types/package.json

RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile

COPY apps ./apps
COPY packages ./packages
COPY prisma ./prisma

RUN pnpm db:generate && pnpm build

FROM ${NODE_IMAGE} AS api

ARG DEBIAN_MIRROR=deb.debian.org

ENV NODE_ENV=production
ENV API_HOST=0.0.0.0
ENV API_PORT=8080
WORKDIR /app

RUN sed -i "s#deb.debian.org#$DEBIAN_MIRROR#g; s#security.debian.org#$DEBIAN_MIRROR#g" /etc/apt/sources.list.d/debian.sources \
    && apt-get update \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*

COPY --from=build --chown=node:node /app /app
COPY --chown=node:node deploy/api-entrypoint.sh /usr/local/bin/api-entrypoint
COPY --chown=node:node deploy/migration-entrypoint.sh /usr/local/bin/migration-entrypoint
RUN chmod 0555 /usr/local/bin/api-entrypoint /usr/local/bin/migration-entrypoint

USER node
EXPOSE 8080
ENTRYPOINT ["api-entrypoint"]

FROM ${NGINX_IMAGE} AS web

COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html

EXPOSE 80
HEALTHCHECK --interval=15s --timeout=3s --retries=5 \
  CMD wget -qO- http://127.0.0.1/healthz >/dev/null || exit 1

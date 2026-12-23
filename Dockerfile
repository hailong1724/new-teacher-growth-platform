# Build from the output of scripts/prepare-postgres-release.mjs, never the ignored local deploy snapshot.
FROM node:22.24.0-bookworm@sha256:a9d1a8d55c021ed343f07bf360b214da01a663c00e1ea1ab925e64b296611a31 AS dependencies
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org/

FROM dependencies AS prisma-client
COPY prisma/postgresql/schema.prisma ./prisma/postgresql/schema.prisma
RUN node node_modules/@prisma/engines/scripts/postinstall.js \
    && test -n "$(find node_modules/@prisma/engines -type f -name 'schema-engine-*' -print -quit)" \
    && node node_modules/prisma/build/index.js generate --schema prisma/postgresql/schema.prisma

FROM prisma-client AS migrator
COPY --chown=node:node prisma/postgresql/migrations ./prisma/postgresql/migrations
USER node
ENTRYPOINT ["node", "node_modules/prisma/build/index.js", "migrate", "deploy", "--schema", "prisma/postgresql/schema.prisma"]

FROM prisma-client AS build
COPY next.config.ts tsconfig.json postcss.config.mjs next-env.d.ts ./
COPY public ./public
COPY src ./src
ENV KT_RELEASE_STANDALONE=1
RUN npm run build

FROM node:22.24.0-bookworm@sha256:a9d1a8d55c021ed343f07bf360b214da01a663c00e1ea1ab925e64b296611a31 AS app
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1 \
    SSO_ENABLED=false ENABLE_DEMO_ACCOUNTS=false STORAGE_PROVIDER=local STORAGE_LOCAL_DIR=/var/lib/kt/uploads
RUN install -d -o node -g node -m 0700 /var/lib/kt/uploads
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
COPY --chown=node:node scripts/start-production.mjs ./start-production.mjs
USER node
EXPOSE 3000
CMD ["node", "start-production.mjs"]

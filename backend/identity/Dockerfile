FROM node:24-bookworm-slim AS build
WORKDIR /app/finance
COPY finance/package*.json ./
RUN npm ci
COPY finance ./
WORKDIR /app/identity
COPY identity/package*.json ./
RUN npm ci
COPY identity/tsconfig.json ./
COPY identity/src ./src
COPY identity/test ./test
COPY identity/migrations ./migrations
RUN npm run build
FROM node:24-bookworm-slim AS runtime
WORKDIR /app/finance
COPY --from=build /app/finance ./
WORKDIR /app/identity
COPY --from=build /app/identity/package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/identity/dist ./dist
COPY identity/migrations ./migrations
USER node
CMD ["node","dist/src/main.js"]

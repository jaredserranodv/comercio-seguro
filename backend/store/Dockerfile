FROM node:24-bookworm-slim AS build
WORKDIR /app/finance
COPY finance/package*.json ./
RUN npm ci
COPY finance ./
WORKDIR /app/store
COPY store/package*.json ./
RUN npm ci
COPY store/tsconfig.json ./
COPY store/src ./src
COPY store/test ./test
COPY store/migrations ./migrations
RUN npm run build
FROM node:24-bookworm-slim AS runtime
WORKDIR /app/finance
COPY --from=build /app/finance ./
WORKDIR /app/store
COPY --from=build /app/store/package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/store/dist ./dist
COPY store/migrations ./migrations
USER node
CMD ["node","dist/src/main.js"]

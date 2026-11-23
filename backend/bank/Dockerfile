FROM node:24-bookworm-slim AS build
WORKDIR /app/finance
COPY finance/package*.json ./
RUN npm ci
COPY finance ./
WORKDIR /app/bank
COPY bank/package*.json ./
RUN npm ci
COPY bank/tsconfig.json ./
COPY bank/src ./src
COPY bank/test ./test
COPY bank/migrations ./migrations
RUN npm run build
FROM node:24-bookworm-slim AS runtime
WORKDIR /app/finance
COPY --from=build /app/finance ./
WORKDIR /app/bank
COPY --from=build /app/bank/package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/bank/dist ./dist
COPY bank/migrations ./migrations
USER node
CMD ["node","dist/src/main.js"]

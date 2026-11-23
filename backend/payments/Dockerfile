FROM node:24-bookworm-slim AS build
WORKDIR /app/finance
COPY finance/package*.json ./
RUN npm ci
COPY finance ./
WORKDIR /app/payments
COPY payments/package*.json ./
RUN npm ci
COPY payments/tsconfig.json ./
COPY payments/src ./src
COPY payments/test ./test
COPY payments/migrations ./migrations
RUN npm run build
FROM node:24-bookworm-slim AS runtime
WORKDIR /app/finance
COPY --from=build /app/finance ./
WORKDIR /app/payments
COPY --from=build /app/payments/package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/payments/dist ./dist
COPY payments/migrations ./migrations
USER node
CMD ["node","dist/src/main.js"]

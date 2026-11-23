FROM node:24-bookworm-slim
WORKDIR /app
COPY finance ./finance
COPY identity ./identity
COPY store ./store
COPY bank ./bank
COPY payments ./payments
RUN cd /app/finance && npm ci
RUN cd /app/identity && npm ci && npm run build
RUN cd /app/store && npm ci && npm run build
RUN cd /app/bank && npm ci && npm run build
RUN cd /app/payments && npm ci && npm run build
WORKDIR /app/payments
USER node
CMD ["node","--test","dist/test/system.integration.js"]

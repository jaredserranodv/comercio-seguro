FROM node:24-alpine
WORKDIR /app
COPY --chown=node:node package.json main.mjs server.mjs ./
COPY --chown=node:node public ./public
USER node
EXPOSE 18448
CMD ["node", "main.mjs"]

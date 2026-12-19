FROM node:22-slim
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY sign.mjs server.mjs ./
ENV NODE_ENV=production
USER node
CMD ["node", "server.mjs"]

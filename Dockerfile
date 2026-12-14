FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json .
RUN npm install --omit=dev --no-audit --no-fund
COPY *.mjs ./
COPY views ./views
COPY public ./public
USER node
CMD ["node", "server.mjs"]

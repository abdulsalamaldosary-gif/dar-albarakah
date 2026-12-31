FROM node:22-alpine

WORKDIR /app
COPY package.json ./
COPY server.js ./
COPY public ./public

RUN mkdir -p /app/data

ENV PORT=3000
ENV HOST=0.0.0.0
ENV DB_PATH=/app/data/dar_albarakah.db

EXPOSE 3000

CMD ["node", "server.js"]

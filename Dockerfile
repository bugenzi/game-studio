FROM node:22-alpine
WORKDIR /app
COPY package.json ./
COPY board ./board
USER node
ENV GAMES_DIR=/games BIND=0.0.0.0 PORT=4330
EXPOSE 4330
CMD ["node", "board/server/index.js"]

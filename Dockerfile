FROM node:18-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --only=production

COPY tsconfig.json ./
COPY src ./src

RUN npm install typescript && npm run build && rm -rf node_modules && npm ci --only=production

EXPOSE 3001

CMD ["node", "dist/index.js"]

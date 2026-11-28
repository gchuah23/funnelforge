FROM node:22-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev || npm install --omit=dev
COPY . .
ENV NODE_ENV=production DATA_DIR=/data UPLOAD_DIR=/data/uploads
EXPOSE 3000
CMD ["node", "--no-warnings", "server.js"]

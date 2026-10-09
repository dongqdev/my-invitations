FROM node:20-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build
ENV NODE_ENV=production PORT=8006
EXPOSE 8006
CMD ["npm", "run", "start", "--", "-p", "8006"]

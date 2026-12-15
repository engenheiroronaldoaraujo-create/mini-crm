FROM node:22-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev && npm install -D typescript @types/node @types/express
COPY tsconfig.json ./
COPY src ./src
RUN npx tsc
ENV NODE_ENV=production
EXPOSE 3100
CMD ["node", "dist/index.js"]

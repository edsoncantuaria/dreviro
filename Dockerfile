FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev
ENV PORT=8787 DREVIRO_DB=/data/dreviro.db
VOLUME /data
EXPOSE 8787
CMD ["npm", "start"]

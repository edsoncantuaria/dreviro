FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY . .
RUN npm run build
ENV PORT=8787 DATVIK_DB=/data/datvik.db
VOLUME /data
EXPOSE 8787
CMD ["npm", "start"]

FROM mcr.microsoft.com/playwright:v1.55.0-noble
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY *.js ./
ENV HOST=0.0.0.0 PORT=8787
USER pwuser
EXPOSE 8787
# API_KEY harus diisi saat menjalankan container.
CMD ["node", "server.js"]

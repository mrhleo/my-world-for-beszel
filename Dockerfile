FROM python:3.12-alpine
WORKDIR /app
COPY server.py index.html config.js favicon.svg apple-touch-icon.png ./
COPY assets ./assets
ENV PORT=8088 DATA_DIR=/data STATIC_DIR=/app
VOLUME ["/data"]
EXPOSE 8088
CMD ["python3", "server.py"]

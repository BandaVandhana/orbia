FROM node:22-slim AS web
WORKDIR /web
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY *.py ./
COPY --from=web /web/dist ./frontend/dist
# One worker: the login limit is kept in memory.
CMD gunicorn --workers 1 --threads 8 --bind 0.0.0.0:${PORT:-10000} wsgi:app
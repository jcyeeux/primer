# Build from the repository root:  docker build -f server/Dockerfile -t primer-generator .
FROM python:3.13-slim
WORKDIR /app
COPY server/requirements.txt server/requirements.txt
RUN pip install --no-cache-dir -r server/requirements.txt
COPY public/py-harness.py public/py-harness.py
COPY server/primer_server server/primer_server
ENV PRIMER_DATA_DIR=/data PYTHONUNBUFFERED=1
RUN useradd --create-home primer && mkdir -p /data && chown primer /data
USER primer
WORKDIR /app/server
EXPOSE 8787
CMD ["sh", "-c", "uvicorn primer_server.app:app --host 0.0.0.0 --port ${PORT:-8787}"]

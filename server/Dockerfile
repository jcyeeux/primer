# Build from the repository root:  docker build -f server/Dockerfile -t primer-generator .
FROM python:3.13-slim
WORKDIR /app
COPY server/requirements.txt server/requirements.txt
RUN pip install --no-cache-dir -r server/requirements.txt
COPY public/py-harness.py public/py-harness.py
COPY server/primer_server server/primer_server
ENV PRIMER_DATA_DIR=/data PYTHONUNBUFFERED=1
# Runs as root so it can write to a mounted disk (hosting disks are root-owned).
# Generated code is always executed as an unprivileged user (see runner.py).
RUN mkdir -p /data
WORKDIR /app/server
EXPOSE 8787
CMD ["sh", "-c", "uvicorn primer_server.app:app --host 0.0.0.0 --port ${PORT:-8787}"]

# Production Dockerfile for LAST STEP Backend Game Server
FROM python:3.11-slim as base

# Prevent Python from writing .pyc files and buffering stdout/stderr
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app

WORKDIR /app

# Install system dependencies
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Install python dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Create non-root user for security
RUN groupadd -r appuser && useradd -r -g appuser appuser

# Copy application files
COPY app/ ./server/app/
COPY __init__.py ./server/__init__.py

RUN chown -R appuser:appuser /app
USER appuser

# Expose port (default 8001, overridable by PORT env var)
EXPOSE 8001

HEALTHCHECK --interval=15s --timeout=5s --start-period=5s --retries=3 \
    CMD-SHELL curl -f "http://localhost:${PORT:-8001}/api/health" || exit 1

# Start Uvicorn ASGI server
CMD ["sh", "-c", "uvicorn server.app.main:app --host 0.0.0.0 --port ${PORT:-8001}"]

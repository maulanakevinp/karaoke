FROM python:3.11-bookworm

WORKDIR /app

# Install sistem dependencies
RUN apt-get update && apt-get install -y --no-install-recommends \
    libsm6 \
    libxext6 \
    libasound2 \
    ffmpeg \
    && rm -rf /var/lib/apt/lists/* /tmp/* /var/tmp/*

# Copy dependensi Python
COPY tools/requirements.txt .

# Install Python packages
RUN pip install --no-cache-dir -r requirements.txt

# Copy aplikasi
COPY server/ /app/server/
COPY tools/ /app/tools/
COPY index.html /app/
COPY favicon.svg /app/
COPY css/ /app/css/
COPY js/ /app/js/

# Ekspor path ke sistem
ENV PATH="/app/.venv/bin:$PATH"

EXPOSE 5000

CMD ["python", "server/app.py"]

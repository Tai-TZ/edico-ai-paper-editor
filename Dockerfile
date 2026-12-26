# ---- Stage 1: Build ----
FROM python:3.11-slim-trixie AS builder

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir --user -r requirements.txt

# ---- Stage 2: Production ----
# The Debian release is pinned for its TeX Live (2024): from TeX Live 2026 on, openin_any does nothing and a
# paper could read the server's files. docker.yml checks that it cannot.
FROM python:3.11-slim-trixie

# TeX Live — required for POST /api/v1/compile (PDF preview, Overleaf parity)
RUN apt-get update && apt-get install -y --no-install-recommends \
    texlive-latex-base \
    texlive-latex-recommended \
    texlive-latex-extra \
    texlive-fonts-recommended \
    texlive-bibtex-extra \
    texlive-science \
    texlive-publishers \
    texlive-xetex \
    texlive-luatex \
    texlive-plain-generic \
    latexmk \
    biber \
    latexdiff \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Security: run as non-root user (packages must live under appuser, not /root/.local)
RUN useradd -m appuser
COPY --from=builder /root/.local /home/appuser/.local
ENV PATH=/home/appuser/.local/bin:$PATH

# A production image unless told otherwise: development shows reset links and sign-up codes on the page.
ENV APP_ENV=production

# Copy application code (includes frontend/public/latex-stubs for IEEEtran fallback)
COPY . .

# The server writes only to data/. TeX runs papers from anyone as the same user, so the code stays root's.
RUN mkdir -p /app/data && chown -R appuser:appuser /app/data

USER appuser

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=15s --retries=3 \
    CMD python -c "import os, urllib.request; urllib.request.urlopen('http://localhost:%s/health' % os.environ.get('PORT', '8000'))" || exit 1

# Cloud Run injects PORT. --proxy-headers makes request.url.scheme follow X-Forwarded-Proto (https behind
# the proxy). With --forwarded-allow-ips='*' uvicorn takes request.client.host from the LEFTMOST
# X-Forwarded-For entry, which the client controls, so security-relevant code (compile rate limit) reads
# the rightmost hop itself instead of trusting request.client.
CMD ["sh", "-c", "exec uvicorn src.main:app --host 0.0.0.0 --port \"${PORT:-8000}\" --proxy-headers --forwarded-allow-ips='*'"]

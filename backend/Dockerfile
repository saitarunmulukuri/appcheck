FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends git \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --system appcheck \
    && useradd --system --gid appcheck --create-home appcheck \
    && git clone --depth 1 https://github.com/quark-engine/quark-rules /opt/quark-rules \
    && chown -R appcheck:appcheck /opt/quark-rules

ENV QUARK_RULES_DIR=/opt/quark-rules/rules

COPY --chown=appcheck:appcheck pyproject.toml ./
COPY --chown=appcheck:appcheck app ./app
COPY --chown=appcheck:appcheck tests ./tests
COPY --chown=appcheck:appcheck alembic.ini ./
COPY --chown=appcheck:appcheck migrations ./migrations

RUN pip install --no-cache-dir ".[dev]" \
    && rm -rf /app/build /app/*.egg-info
RUN mkdir -p /data/db /data/uploads /data/reports && chown -R appcheck:appcheck /app /data

USER appcheck

EXPOSE 8000

CMD ["sh", "-c", "alembic upgrade head && exec uvicorn app.main:app --host 0.0.0.0 --port 8000"]

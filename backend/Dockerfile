FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

RUN groupadd --system payshield \
    && useradd --system --gid payshield --create-home payshield

COPY --chown=payshield:payshield pyproject.toml ./
COPY --chown=payshield:payshield app ./app
COPY --chown=payshield:payshield tests ./tests

RUN pip install --no-cache-dir ".[dev]"
RUN chown payshield:payshield /app

USER payshield

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]

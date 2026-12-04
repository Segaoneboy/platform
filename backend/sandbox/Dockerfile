# Образ песочницы для кода учеников.
# Соберите один раз:  docker build -t creitivika/python-sandbox:3.11 ./backend/sandbox
FROM python:3.11-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PYTHONIOENCODING=utf-8

# ca-certificates нужны для HTTPS-запросов (requests, Telegram API)
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir -r /tmp/requirements.txt && rm -f /tmp/requirements.txt

# Непривилегированный пользователь: uid 1000 совпадает с User в HostConfig
RUN useradd --create-home --uid 1000 --shell /usr/sbin/nologin sandbox \
    && mkdir -p /sandbox \
    && chown sandbox:sandbox /sandbox

WORKDIR /sandbox
USER sandbox

# Проверка, что библиотеки действительно установлены (падает сборка, если нет)
RUN python -c "import requests, telebot, colorama; print('sandbox image ok')"

CMD ["python", "-u", "-c", "print('sandbox ready')"]

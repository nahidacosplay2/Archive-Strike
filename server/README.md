# ARCHIVE STRIKE — бесплатный WebSocket-сервер

```bash
npm install
npm start          # http://0.0.0.0:8787/health , ws://localhost:8787
```

Бесплатный деплой:
- **Render:** подключи репозиторий, укажи `rootDir: server` (или импортируй `render.yaml`).
- **Fly.io:** `cd server && fly launch` (используются `fly.toml` и `Dockerfile`).

Сервер хранит комнаты (код из 6 символов, приватность, пароль, карта/режим/время/очки/боты),
очередь быстрой игры и ретранслирует сниapshots игроков, выстрелы и взрывы между клиентами Unity и браузера.

Протокол: `../shared/protocol.md`.

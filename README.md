# BudgetTrellis

[![CI](https://github.com/SaunterStreet/budgettrellis/actions/workflows/ci.yml/badge.svg)](https://github.com/SaunterStreet/budgettrellis/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-blue)
![Next.js](https://img.shields.io/badge/Next.js-15-black)

**Сайт:** [budgettrellis.com](https://budgettrellis.com)

Англоязычный сайт про личные финансы с интерактивными калькуляторами и шаблонами — и платформа,
которая готовит для него контент: статьи проходят автоматическую проверку качества, движок рисует
картинки для Pinterest, задачи выполняются через очередь в PostgreSQL, а публикуется всё только
после одобрения человеком.

![Главная страница](docs/images/site-home.png)

| Админка: проверка статьи | Creative Studio на телефоне |
|---|---|
| ![QA](docs/images/admin-qa.png) | ![Studio](docs/images/studio-mobile.png) |

**В цифрах:** монорепозиторий на pnpm, около 100 тысяч строк TypeScript, 2 приложения и 10 пакетов,
около 2 900 тестов, деплой в Docker за Caddy и Cloudflare.

## Из чего состоит

| Путь | Что это |
|---|---|
| `apps/web` | Сайт и админка на Next.js 15 (App Router) |
| `apps/worker` | Фоновый обработчик очереди: генерация статей, отрисовка картинок через Playwright |
| `packages/config` | Настройки проекта: категории, доски Pinterest, правила планирования, тексты |
| `packages/database` | Схема Prisma, миграции, начальные данные |
| `packages/content-engine` | Планы статей, генерация, автоматическая проверка качества (QA-гейт) |
| `packages/creative-engine` | 15 семейств картинок × 30 макетов, подгонка текста, PNG 1000×1500 |
| `packages/finance` | Детерминированные калькуляторы — единственный источник финансовой математики |
| `packages/analytics` | Импорт статистики Pinterest и GA4, метрики |
| `packages/queue` | Очередь задач на PostgreSQL (`FOR UPDATE SKIP LOCKED`) |
| `packages/services` | Сценарии конвейера, общие для сайта и обработчика |
| `packages/ai` | Абстракция над ИИ-провайдером (Gemini или заглушка, работает без ключей) |
| `infrastructure/` | Dockerfile, конфиг Caddy, сценарии n8n |
| `scripts/` | Локальная база, бэкап, восстановление, деплой |

## Принципы, заложенные в код

- **Денежная математика — это код, а не ИИ.** Все расчёты делает `packages/finance`. Проверка
  пересчитывает примеры в статье и не пропускает её, если цифры не сходятся.
- **Никакой выдуманной статистики.** Каждое утверждение помечено типом: расчёт, факт с источником,
  совет, пример. Факты с источником подтверждаются в админке до публикации.
- **Без спама в Pinterest.** Дубликаты пинов отсекаются ещё на этапе планирования, похожие помечаются.
  Публикация ручная: готовый набор (картинка, заголовок, описание, ссылка, доска).
- **Человек одобряет** статью перед публикацией и каждый пин.
- **Работает без внешних сервисов.** Нет ключей к ИИ — система переходит на заглушки и показывает
  в админке «провайдер не настроен», ничего не падает.

## Запуск локально

Нужны Node 22+, pnpm 10 и клиент PostgreSQL (`brew install postgresql@17`; база поднимается внутри
проекта, отдельный сервис не нужен). Браузер для отрисовки:
`pnpm --filter @budgettrellis/worker exec playwright install chromium`.

```bash
pnpm install
cp .env.example .env     # указать STORAGE_DIR — абсолютный путь к папке storage
pnpm db:up               # локальный postgres на порту 54329
pnpm db:migrate          # миграции
pnpm db:seed             # начальные данные через настоящий конвейер
pnpm dev                 # сайт на http://localhost:3000
pnpm --filter @budgettrellis/worker start   # обработчик очереди, в другом терминале
```

Админка: http://localhost:3000/admin — `admin@budgettrellis.com` и `ADMIN_PASSWORD` из `.env`.

## Проверки

```bash
pnpm lint          # ESLint по всему монорепозиторию
pnpm format:check  # Prettier
pnpm typecheck     # TypeScript без сборки
pnpm test          # Vitest, около 2 900 тестов
pnpm --filter @budgettrellis/web build   # продакшн-сборка сайта (база не нужна)
```

CI запускает всё это на каждый push.

## Документация (на английском)

- [Архитектура](docs/ARCHITECTURE.md)
- [Деплой](docs/DEPLOYMENT.md)
- [Конвейер контента](docs/CONTENT_PIPELINE.md)
- [Движок картинок](docs/CREATIVE_ENGINE.md)
- [Аналитика](docs/ANALYTICS.md)
- [Бэкапы и восстановление](docs/BACKUPS.md)
- [Безопасность](docs/SECURITY.md)
- [Бизнес-цикл](docs/BUSINESS_LOOP.md)
- [Разбор инцидента с аналитикой Pinterest, 01.10.2026](docs/PINTEREST_ANALYTICS_INCIDENT_2026-10-01.md)

## Лицензия

© 2026 Алмаз Давлетшин. Код открыт для ознакомления, все права защищены.

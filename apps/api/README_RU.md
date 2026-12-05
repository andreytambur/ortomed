# ORTOMED 08.56.0 — защищённая основа управления пользователями (backend)

Эта папка **новая**: `apps/api`. Она не заменяет файлы `apps/web` и не ломает текущий `/admin-demo`.

## Реализовано
- PostgreSQL-таблицы пользователей, серверных сессий и журнала событий.
- Пароли Argon2id; случайные токены сессий, в БД хранятся только SHA-256 хеши токенов.
- Cookie HttpOnly, SameSite=Strict, Secure для production.
- Регистрация первого администратора через отдельную CLI-команду.
- Login, logout, текущий пользователь, смена пароля.
- Только администратор может добавлять, блокировать и менять роли пользователей.
- Роли: `admin`, `sales`, `branch`, `doctor`; назначение филиала и врача.
- Защита от удаления последнего администратора, отзыв сессий при изменении доступа.
- Ограничение частоты логина и проверка Origin у запросов изменения данных.

## Что пока НЕ сделано
**Это первый серверный этап, не готовый вход на сайт.** Маршрут `/admin-demo` по-прежнему работает локально без защиты. Ни складские операции, ни заказы, ни начисления зарплаты, ни врачебные сообщения пока не перенесены в PostgreSQL и не защищены сервером. Нельзя публиковать DEMO-панель в интернет или работать в ней с реальными данными. Для интеграции понадобятся файлы роутера, `package.json`, настройка Vite, полный `apps/web` и API складских операций.

## Запуск (Windows / PowerShell)
1. Установи PostgreSQL и создай базу и пользователя с правом создавать таблицы.
2. Из корня проекта: `cd apps\api`.
3. `Copy-Item .env.example .env` — заполни `DATABASE_URL` и `FRONTEND_ORIGIN`. Не добавляй `.env` в Git.
4. `npm.cmd install`.
5. Выполни SQL `sql/001_auth.sql` в целевой БД через psql или pgAdmin (Query Tool).
6. Создай администратора (в текущем PowerShell, не сохраняй пароль в скриптах или репозитории):
   ```powershell
   $env:BOOTSTRAP_ADMIN_EMAIL='admin@yourdomain.md'
   $env:BOOTSTRAP_ADMIN_NAME='Administrator ORTOMED'
   $env:BOOTSTRAP_ADMIN_PASSWORD=Read-Host 'Новый пароль (минимум 12 символов)'
   npm.cmd run bootstrap:admin
   Remove-Item Env:BOOTSTRAP_ADMIN_PASSWORD
   Remove-Item Env:BOOTSTRAP_ADMIN_EMAIL
   Remove-Item Env:BOOTSTRAP_ADMIN_NAME
   ```
7. `npm.cmd run dev` — API `http://localhost:8787`.

### API
- `POST /api/auth/login` JSON `{ "email":"...", "password":"..." }`.
- `GET /api/auth/me`, `POST /api/auth/logout`, `POST /api/auth/change-password`.
- `GET /api/users`, `POST /api/users`, `PATCH /api/users/:id` — только admin.
- `GET /api/auth/capabilities` — роли и разрешения текущего пользователя.

Браузер должен вызывать API с `credentials:'include'`. Запросы изменения данных должны иметь Origin, равный `FRONTEND_ORIGIN`.

### Требования для реального запуска
TLS (HTTPS) на обратном прокси; `NODE_ENV=production`, `TRUST_PROXY=1`; не использовать тестовые пароли; закрыть доступ извне к PostgreSQL; резервные копии; журнал действий; лимиты и мониторинг. Схема ролей должна применяться сервером **на каждом бизнес-API**, а не только в интерфейсе. Для авторизации врача Telegram потребуются безопасная одноразовая привязка и явное согласие.

**Не выполняй `git add .`, пока не проверил `.gitignore` и отсутствие `.env` в индексе Git.**

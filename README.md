# MaliHub Kenya

A Kenyan marketplace with buyer, seller and administrator experiences, built on
Next.js 15, React 19, TypeScript, Prisma, Neon Postgres and Neon Auth. FastAPI
provides realtime chat and health endpoints. Paystack handles buyer payments;
Cloudinary handles images; Upstash Redis supports rate limits and realtime chat.

- Storefront: https://www.malihubke.online
- Backend: https://malihub-kenya.onrender.com
- Repository: [MaliHub Kenya](https://github.com/Manu-del-source/Malihub--kenya)

## Documentation

Start with the [current documentation index](docs/README.md). The
[system overview](docs/handbook/ARCHITECTURE.md) explains service boundaries,
and the [deployment guide](docs/handbook/DEPLOYMENT.md) covers configuration,
isolated environments and database migrations.

## Local development

Use Node.js 24 (matching CI), Python 3.12 (matching the backend lockfile and CI),
Git, and a dedicated non-production Postgres database. Never point development
at the live database or use live payment credentials.

```bash
npm ci
cp .env.example .env.local
# Fill in isolated environment values; see docs/handbook/DEPLOYMENT.md.
npx prisma generate
# Apply committed migrations to a disposable development database only.
# The SQL migration role must have permission to create/grant restricted roles.
npx prisma migrate deploy
npm run dev
```

Neon Auth must be configured for the development application origin. Use a
separate auth branch, test Paystack configuration, test media account and Redis.
If using the CLI for migrations, explicitly supply the intended database
configuration in the process environment; Prisma CLI does not automatically read
Next.js's `.env.local`. Review the target before running anything that writes.
Do not execute legacy `manual_*.sql` scripts as a fresh-install checklist.

### FastAPI backend

```bash
cd backend
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.lock.txt
python -m pip install --no-deps -e ".[dev]"
cp .env.example .env
# Configure isolated backend values, including the same dev database/Redis.
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

- App: http://localhost:3000
- Backend health: http://localhost:8000/api/v1/health
- Readiness: http://localhost:8000/api/v1/health/ready
- Development OpenAPI: http://localhost:8000/docs (when enabled).

## Verification

```bash
npm run type-check
npm run lint
npm test
npm audit --omit=dev --audit-level=high
npm run build
# With backend virtual environment activated:
(cd backend && ruff check app tests && pytest)
(cd backend && pip-audit --no-deps -r requirements.lock.txt) # install pip-audit separately
```

CI runs type checks, lint, the application/backend suites and dependency audits.
The [7 December security remediation](docs/security/AUDIT_REMEDIATION_20261207.md)
records historical verification (1,002 application tests and 505 backend tests,
no known production npm/Python findings at that time). These counts are not a
guarantee about later releases. A local build is not a live payment or auth smoke test.

## Code map

| Path | Responsibility |
| --- | --- |
| `src/app/` | Pages, Server Actions and Next.js route handlers |
| `src/lib/auth/` | Neon identity/session and application authorization |
| `src/modules/`, `src/services/` | Business rules and domain orchestration |
| `src/components/`, `src/hooks/` | UI, forms and client interactions |
| `prisma/schema.prisma`, `prisma/migrations/` | Application schema and reviewed DDL history |
| `backend/app/` | FastAPI WebSocket, health, settings and SQLAlchemy mappings |
| `docs/` | Handbook, detailed domain references and preserved historical reports |

Production migrations are separate reviewed maintenance operations. A normal
Vercel production build does not run them unless explicitly opted in. Never use
`prisma migrate reset`, `db push`, demo seeds or legacy rollback scripts on
production. See [security policy](SECURITY.md) for private vulnerability reporting.

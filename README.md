# Qless

Real-time clinic queue management and waiting-time estimation.

> **Status:** Day 2 — Daily queues, transaction-safe token allocation, receptionist walk-in registration, in-clinic QR self-registration, secure hashed patient status tokens, audited consultation lifecycle, receptionist desk, doctor console, and patient status screens.

## Source of Truth

Product requirements, architecture decisions, security rules, and the four-day build plan live in [`QLESS_MASTER_WORKBOOK.md`](./QLESS_MASTER_WORKBOOK.md).

## Stack

- **Frontend:** React + TypeScript + Vite + Tailwind CSS (`client/`)
- **Backend:** Node.js + Express + TypeScript (`server/`)
- **Database:** PostgreSQL (`DATABASE_URL`)
- **Tests:** Vitest + Supertest + React Testing Library

## Quick Start

```bash
npm install
```

Copy `.env.example` to `.env` and fill in your local PostgreSQL `DATABASE_URL` and secrets (never commit `.env`).

```bash
# Run database migrations (requires DATABASE_URL)
npm run migrate

# Start backend / frontend development servers
npm run dev:server
npm run dev:client

# Run tests and production builds
npm test
npm run build
```

Detailed setup, architecture, database schema, security matrix, and Render deployment documentation are maintained in `docs/`.

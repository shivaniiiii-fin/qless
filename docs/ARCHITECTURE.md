# Qless — Architecture (Day 1 Foundation)

This document reflects the architecture implemented on Day 1. Planned Day 2–4 components (queue engine, Socket.IO, FastAPI ML service) are marked clearly so this document stays accurate.

## High-Level Diagram

```mermaid
flowchart LR
  Browser["React + TypeScript + Vite (client/)"]
  API["Node.js + Express + TypeScript (server/)"]
  DB[("PostgreSQL (DATABASE_URL)")]
  RT["Socket.IO (Planned: Day 3)"]
  ML["Python + FastAPI ML Service (Planned: Day 4)"]

  Browser -- "REST API + HttpOnly Cookie" --> API
  API -- "Parameterized SQL / Transactions" --> DB
  API -. "Live Scoped Events" .-> RT
  API -. "Timeout + Deterministic Fallback" .-> ML
```

## Day 1 Layer Responsibilities

- **Frontend (`client/`):** React + TypeScript + Vite + Tailwind CSS. Displays backend health state and provides the staff sign-in form using `credentials: 'include'` (no JWTs in `localStorage`).
- **Backend (`server/`):** Express + TypeScript API organized by cohesive feature modules (`health`, `auth`, `clinics`, `departments`, `doctors`, `staff`). Enforces Zod input validation, HttpOnly-cookie/Bearer authentication, RBAC, and strict clinic-level tenant isolation.
- **Database (`server/migrations/`):** PostgreSQL 13+ relational schema managed via repeatable SQL migrations tracked in `schema_migrations`.
- **Resilience rule:** Queue operations (Day 2+) remain authoritative in PostgreSQL + Express and will never depend on Socket.IO or ML availability.

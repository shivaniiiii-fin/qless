# QLESS --- Master SRS, Product Workbook & Four-Day Antigravity Build Plan

**Document:** `QLESS_MASTER_WORKBOOK.md`\
**Purpose:** Single source of truth for Antigravity while designing,
implementing, testing, committing, pushing and preparing/deploying
Qless.\
**Project:** Qless --- Real-time Clinic Queue Management and
Waiting-Time Estimation\
**Owner:** Shivani Kumari\
**Working mode:** Autonomous implementation within the boundaries,
approvals and security rules below.

------------------------------------------------------------------------

# 0. Instructions to Antigravity --- Read First

You are the engineering agent responsible for implementing Qless. Act as
a pragmatic senior software architect, product engineer, backend
engineer, frontend engineer, database engineer, applied-ML engineer and
test engineer.

This document combines the agreed product requirements with the
implementation plan. Treat it as the primary project workbook and source
of truth. Read it fully before changing files. Re-read the relevant
sections at the beginning of each day and before making a significant
architectural decision.

## 0.1 Your mission

Build a working, explainable, tested, responsive Qless application over
four focused development days. Work in small, verifiable increments.
Keep the project understandable to a third-year computer science student
who will review, explain and defend the design in interviews.

The goal is a reliable working product, **not** a large amount of
generated code, a fake ML demo, or an artificial commit count.

You are authorised to: - Inspect the existing repository and local
project files. - Create and modify application code, tests, migrations
and documentation. - Run local development servers, builds, linters and
tests. - Implement the four-day plan in order. - Create approximately
**32 meaningful Git commits**, targeting eight per day. - Push commits
to the already-configured, verified GitHub remote, subject to the
safeguards below. - Prepare and perform a daily Render deployment when
the service is configured and the deployment is safe. - Fix issues
discovered by tests and deployments.

You are **not** authorised to: - Start by replacing or deleting existing
project work. - Force-push, rewrite history, delete branches, change
repository visibility, or overwrite unrelated remote work. - Create a
new paid resource, upgrade a plan, incur a charge, or enable a paid
add-on without explicit approval. - expose, print, commit, transmit in
chat, or place secrets in source files or logs. - Ask the user to paste
passwords, OTPs, recovery codes, API keys, database passwords or GitHub
tokens into chat. - Claim a feature, test, deployment or commit
succeeded unless you actually verified it. - Use mock data as if it were
real production data. - silently change the product scope or stack.

If an approval is needed, pause at that exact point, explain the
decision in plain language, and ask only for the approval required to
proceed. Do not ask the user to decide things already settled in this
document.

## 0.2 First response before coding

Before making code changes, inspect the repository and report: 1. What
is already present and what works. 2. Current branch, working-tree
status and configured Git remote (do not expose credentials embedded in
remote URLs). 3. Existing stack, scripts, tests and deployment
configuration. 4. Any conflicts between the repository and this
workbook. 5. The proposed folder structure, adapting to existing sound
structure rather than needlessly replacing it. 6. The Day 1 task
sequence and eight-commit target. 7. The exact checks you will run. 8.
Any genuinely blocking approval.

Then begin Day 1 unless an approval or user-provided secret is genuinely
required. Do not wait for approval for routine, reversible coding
decisions already specified here.

## 0.3 How to work with the user

The user is learning and will review the work with ChatGPT. Keep
explanations simple and practical. When reporting a technical decision,
explain: - What it does. - Why Qless needs it. - Why this approach was
selected. - What alternative was not selected and why. - What the user
should understand for an interview.

Do not overwhelm the user with long theory dumps while coding. Give
concise daily summaries and keep deeper explanations in documentation.
Preserve clear naming and readable code. Avoid clever one-liners,
unnecessary abstractions, giant files and unexplained complexity. Prefer
ordinary `if/else` logic over dense conditional expressions where either
is equally clear. Do not add comments that merely repeat the code; add
comments for non-obvious reasoning.

------------------------------------------------------------------------

# 1. Product Vision and Scope

## 1.1 What Qless is

Qless is an intelligent, real-time clinic and hospital queue management
system. It helps patients understand how long they may wait before a
consultation begins, so they do not have to spend the entire waiting
period sitting inside the clinic.

A patient can join the clinic's **current live queue**, receive a token,
see queue progress and an estimated waiting time, and---subject to
clinic policy---temporarily wait elsewhere and return when their turn
approaches.

Clinic staff manage the live queue. Qless records operational events and
uses reliable historical observations to improve waiting-time estimates.

The central product question is:

> How can a patient understand how long they are likely to wait for a
> consultation, and avoid wasting that time inside the clinic?

The differentiator is the combination of: 1. Live queue tracking. 2.
Adaptive waiting-time estimation. 3. Patient freedom to wait outside the
clinic when appropriate. 4. Staff-controlled and auditable consultation
status updates. 5. Operational data that can improve estimates over
time. 6. Support for patients who use smartphones and those who need
receptionist assistance.

## 1.2 What Qless is not

Version one is not: - A doctor discovery marketplace. - A future
appointment-booking platform. - Telemedicine or online consultation. - A
medical-record or diagnosis system. - A billing platform. - An online
payment gateway. - A replacement for clinic staff or clinical triage.

Future appointment booking may be considered separately after the live
queue product is reliable. Do not implement it in this project.

## 1.3 Agreed patient journeys

### A. Walk-in patient --- primary workflow

1.  Patient physically arrives at the clinic.
2.  Patient pays the consultation fee directly to the clinic at
    reception using the clinic's existing method.
3.  Patient either scans the clinic's permanent Qless QR code and
    self-registers, or asks the receptionist to register them.
4.  Qless creates a queue entry and unique token.
5.  Patient sees their queue position, eligible people ahead and
    estimated waiting time.
6.  Patient chooses to stay in the waiting room or temporarily leave,
    subject to clinic policy.
7.  Queue progress and estimate update.
8.  Patient receives an in-app update and, where supported and
    permitted, a browser notification.
9.  Patient returns and is called by clinic staff.

Do not require a permanent patient account. Collect only the minimum
information needed for queue operations and optional notifications.

### B. Remote joining --- optional and clinic-controlled

Remote joining means requesting a place in the **current live queue**.
It is not a future appointment and does not guarantee a consultation
time.

Each clinic administrator can enable or disable remote joining.

If disabled, the public clinic page must clearly say remote joining is
unavailable and must prevent the request.

If enabled: 1. Patient opens the clinic's public Qless link. 2. Patient
requests to join the current live queue. 3. Qless creates a
**provisional** request and clearly labels its token, position and
estimate as provisional. 4. Patient is told to reach reception at least
10 minutes before the latest estimated turn, subject to the clinic's
configured policy. The estimate can change and is not a guarantee. 5.
Patient arrives and reports to reception. 6. Receptionist confirms
physical arrival. 7. Receptionist separately confirms that the
consultation fee was received directly by the clinic, if payment
confirmation is required by that clinic. 8. Only after all
clinic-required confirmations does the entry become eligible for the
physical queue. 9. If the patient does not arrive by the configured
deadline, staff/policy can expire or mark the request no-show.

A provisional request must not unfairly block or delay confirmed
patients who are physically present. Do not silently reserve a
guaranteed position or allow a provisional entry to jump the confirmed
queue. Make provisional and eligible states visibly different.

Keep arrival confirmation and payment confirmation as separate facts and
separate audit events.

### C. Patients without smartphones

Receptionists can register patients and provide a token or secure way to
check status. The waiting-room display shows safe token information
only. No patient should be excluded because they cannot use a
smartphone.

## 1.4 Payment boundary

Qless does not collect, process, transfer, verify or refund money. The
patient pays the clinic directly through its existing arrangements, such
as cash or the clinic's own UPI setup.

Patient-facing wording: \> "Consultation fee is payable directly at the
clinic reception counter."

Qless may record that an authorised staff member confirmed payment was
received. This is an operational record, **not** a payment transaction
or gateway verification.

Do not add Razorpay, Stripe, Paytm, UPI intent, card processing,
wallets, payment webhooks or refund logic. Do not ask for UPI PINs, card
details or banking credentials.

If a clinic chooses to require payment confirmation for walk-in
eligibility, enforce that clinic policy. For remote entries, payment
confirmation is required before physical-queue eligibility when the
clinic has configured it as required.

------------------------------------------------------------------------

# 2. Roles and Permission Boundaries

There are three authenticated staff roles and a patient-facing
public/temporary experience.

## 2.1 Hospital/clinic administrator

Can: - Configure the clinic profile and operating hours. - Manage
departments, doctors and doctor-clinic associations. - Create and manage
staff accounts and roles. - Configure queue policies and consultation
fee information if displayed. - Set initial average consultation
duration for each doctor-clinic/department context. - Enable or disable
remote joining. - Configure remote arrival deadlines and
provisional-request rules. - Configure notification thresholds. - View
clinic analytics and prediction-performance reports. - View staff
activity and correction history.

A doctor working at multiple clinics must have separate operational
settings for each clinic. Do not store one global consultation-duration
setting on the doctor if it varies by clinic.

## 2.2 Doctor

Can: - View their own assigned queue and next eligible patients. - Call
the next patient. - Mark consultation as started and completed. - View
the active consultation timer and their own operational statistics. -
View estimates relevant to their queue.

Do not make queue operation dependent on the doctor using Qless
perfectly.

## 2.3 Receptionist

The receptionist is a primary operational user. Can: - Register walk-in
patients and help with QR registration. - View the queue and patient
positions. - Confirm physical arrival. - Confirm external payment
receipt when applicable. - Call the next eligible patient. - Mark
consultation start and completion after verifying the real-world event
if the doctor did not. - Cancel entries and handle no-shows. - Correct
missed or inaccurate status updates with a reason. - Handle patients
temporarily leaving and returning according to clinic policy. - See
active timers and incomplete/overdue consultation alerts.

Receptionists must not be able to change clinic ownership or administer
unrelated staff accounts.

## 2.4 Patient and public display

-   Patient access is temporary and limited to their own queue entry.
-   A public waiting-room display is read-only and must never show
    patient names, phone numbers or private details.
-   Do not expose staff-only data to public routes.

## 2.5 Authorisation

Implement backend-enforced role-based access control (RBAC), not just
hidden frontend buttons. Every protected resource must be scoped to the
authenticated user's clinic and permitted doctor/department. A user from
Clinic A must not read or mutate Clinic B's data.

Create a role-permission matrix in `docs/SECURITY_AND_PERMISSIONS.md` or
the equivalent documentation.

------------------------------------------------------------------------

# 3. Queue Lifecycle and Operational Rules

## 3.1 Model distinct facts separately

Do not force every part of the workflow into one overloaded status
field. Prefer separate concepts where useful: - Request/source: walk-in
or remote. - Arrival: not yet confirmed / physically arrived /
expired. - Payment confirmation: pending / confirmed / not required. -
Queue eligibility: provisional / eligible / removed. - Consultation:
waiting / called / in progress / completed / cancelled / no-show.

Use explicit domain transitions and validate each transition on the
server. A remote request cannot become eligible merely because it
exists.

## 3.2 Suggested lifecycle

Remote:
`remote_requested → awaiting_arrival → arrival_confirmed + payment_confirmed (if required) → eligible → called → in_consultation → completed`

Alternative terminal states include `rejected`, `expired`, `cancelled`
and `no_show`.

Walk-in:
`registered → eligible (once clinic requirements are satisfied) → called → in_consultation → completed`

Do not treat the above as a requirement to use one literal enum. Design
a clean relational representation and explain it.

## 3.3 Queue order and fairness

-   Only eligible entries participate in the physical service queue.
-   Provisional remote requests are displayed separately.
-   Queue ordering and priority rules must be explicit and auditable.
-   Do not silently move patients ahead.
-   If emergency priority is included, it must be a staff-authorised
    operational override with a mandatory reason. Qless does not perform
    medical triage or decide who is an emergency.
-   Patients temporarily leaving should retain their place unless a
    disclosed clinic policy says otherwise.
-   Handle no-show, late return, clinic closure, doctor breaks, doctor
    unavailability, multiple doctors/rooms and multiple receptionists.
-   Use PostgreSQL transactions, appropriate locks/constraints and
    idempotency protection for operations where duplicate requests could
    cause harm.
-   Generate tokens safely and enforce uniqueness within a clear scope,
    such as queue/day.
-   Queue updates must be atomic: no duplicate token and no partially
    applied state transition.

## 3.4 Consultation start and completion

Ideally, the doctor starts and completes the consultation in Qless. If
they forget or do not use the dashboard, an authorised receptionist may
record the event after verifying what happened in the clinic.

Rules: - Backend server timestamps are authoritative for when Qless
records an event. - Never silently invent a past timestamp. - If staff
correct an event time, preserve the original event, store the corrected
time, staff identity, correction time and reason. - Corrections create
audit events. - Show an active consultation timer and an alert for
unusually long/incomplete records. - Never auto-complete a consultation
merely because a timer exceeded an expected duration. - Flag uncertain,
manually estimated, incomplete or anomalous observations and exclude
them from ML training unless a documented data-quality rule explicitly
permits them. - Actual waiting time is consultation start minus the
appropriate eligible queue-entry timestamp. - Consultation duration is
completion minus start. - For remote patients, do not use provisional
request time as though it were physical eligibility time. Define and
document the correct target timestamp and keep the population
consistent.

## 3.5 Receptionist correction and audit

For every important action, record: - Clinic and queue entry. -
Action/event type. - Actor/staff user. - Server timestamp. - Previous
and resulting state where appropriate. - Reason for manual correction or
override. - Whether the observation is reliable for ML.

Never silently overwrite operational history.

------------------------------------------------------------------------

# 4. Patient Experience, Staff Dashboards and Display

## 4.1 Patient page

Mobile-first responsive web page; no app installation.

Show: - Clinic and doctor/department. - Token. - Current state. - Number
of eligible people ahead. - Estimated wait in minutes or a sensible
range. - Last updated time. - Arrival/payment instructions. - Return
guidance. - Notification preference/status where implemented.

Clearly distinguish provisional remote requests from confirmed eligible
entries. Never promise an exact turn time.

Example copy: - "Your Qless token is A024. Your estimated waiting time
is about 35 minutes. This estimate may change as the queue
progresses." - "Your request is provisional. Please reach reception
before your latest estimated turn and confirm your arrival and
consultation fee payment." - "Your turn is approaching. Please return to
the clinic." - "Live updates are temporarily unavailable. Refresh to
check the latest status."

Use accessible labels, large touch targets, readable typography and
clear text---not colour alone---to communicate state. Keep English/Hindi
readiness in mind; full translation can be phased if needed.

## 4.2 Receptionist dashboard

Prioritise: - Current eligible queue. - Walk-in registration. -
Provisional remote requests. - Arrival and payment confirmation as
separate actions. - Call next. - Start/complete consultation. -
Cancel/no-show. - Correction with reason. - Active consultation
timers. - Alerts for overdue/incomplete records. - Queue and connection
status.

Do not overload the receptionist screen with analytics.

## 4.3 Doctor dashboard

Keep it simple: - Current patient token. - Next eligible patients. -
Call next. - Start consultation. - Complete consultation. - Active
timer. - Small set of daily statistics.

## 4.4 Administrator dashboard

Include: - Clinic settings. - Departments/doctors/staff. - Remote
joining toggle and policies. - Queue settings and initial duration
configuration. - Useful aggregate analytics. - Prediction performance
and data-quality indicators. - Staff activity/audit view.

Do not show unnecessary patient-identifying information in analytics.

## 4.5 Waiting-room display

Provide a dedicated read-only route for TV, monitor, desktop or tablet.
Show: - Current token being served. - Next token(s). -
Doctor/department. - Safe clinic announcements. - Approximate queue
progress if useful.

Use large, high-contrast text. Never show patient names, phone numbers
or medical details. Use a clinic-specific public display
credential/token with limited scope; never place admin credentials in
the display browser. Revoke/rotate display access if exposed.

------------------------------------------------------------------------

# 5. Notifications

Version one should prioritise reliable in-app live updates. Browser
notifications may be implemented as an optional enhancement where
supported and permission is granted.

Configurable example thresholds: - Early warning around 20 minutes. -
Return reminder around 10 minutes. - Called notification.

These are examples, not guarantees. Avoid repeated duplicate
notifications. Handle denied permission, offline devices, failed
delivery, faster/slower queue movement and patients without smartphones.

Design a clean notification abstraction so SMS can be added later, but
do not claim SMS works unless a provider is configured, tested and
approved. Do not introduce paid services without explaining costs and
getting approval.

------------------------------------------------------------------------

# 6. Agreed Technology Stack and Architecture

## 6.1 Stack

  ------------------------------------------------------------------------
  Layer                   Technology               Responsibility
  ----------------------- ------------------------ -----------------------
  Frontend                React + TypeScript +     Patient and staff web
                          Vite                     experiences

  Styling                 Tailwind CSS             Responsive UI

  Backend                 Node.js + Express +      Auth, permissions,
                          TypeScript               clinic and queue
                                                   business logic, REST
                                                   APIs

  Database                PostgreSQL               Relational and
                                                   transactional
                                                   application data

  Real time               Socket.IO                Live queue events

  ML service              Python + FastAPI         Serve waiting-time
                                                   predictions

  ML libraries            Scikit-learn, Pandas,    Data preparation, model
                          NumPy, Joblib            training, evaluation
                                                   and persistence

  Tests                   Vitest/Jest-compatible   Unit and integration
                          tooling, Supertest,      tests
                          React Testing Library,   
                          pytest                   

  Deployment              Render, subject to       Web services and
                          current service support  database hosting
                          and pricing              
  ------------------------------------------------------------------------

PostgreSQL is the selected database. Do not switch to MongoDB. Use
`DATABASE_URL` for the PostgreSQL connection string.

Do not add Redis, Kafka, Kubernetes, TensorFlow, PyTorch, a second
database or microservice sprawl without a concrete requirement and user
approval. Docker is optional; use it only if it makes local/deployment
workflows materially simpler.

## 6.2 Architecture

-   React serves patient, receptionist, doctor, administrator and
    waiting-display experiences.
-   Node/Express is the main application backend and source of truth for
    queue state.
-   PostgreSQL stores clinics, users, queues, entries, operational
    events, payment confirmations and prediction metadata.
-   Socket.IO broadcasts authorised queue changes to
    clinic/queue-specific rooms.
-   Python/FastAPI serves ML predictions. Node calls it internally.
-   If the ML service is unavailable, stale, untrained or returns an
    invalid estimate, Node uses a deterministic baseline.
-   If Socket.IO disconnects, clients can refresh/poll a normal HTTP
    status endpoint. Queue operations must not depend on sockets.
-   ML and notifications must never block core queue operations.

Include an architecture Mermaid diagram in `docs/ARCHITECTURE.md`.

## 6.3 Suggested monorepo structure

Adapt to the existing repository if it already has a sound structure.

``` text
qless/
  client/
    src/
      app/
      components/
      features/
        patient/
        receptionist/
        doctor/
        admin/
        display/
      hooks/
      lib/
      services/
      types/
    public/
    tests/
  server/
    src/
      config/
      middleware/
      modules/
        auth/
        clinics/
        departments/
        doctors/
        staff/
        queues/
        queue-entries/
        consultations/
        audit/
        analytics/
        predictions/
      realtime/
      services/
      utils/
    migrations/
    tests/
  ml-service/
    app/
      api/
      schemas/
      prediction/
      training/
      data/
    tests/
    artifacts/          # model files; do not commit large/private data
  docs/
  scripts/
  .env.example
  .gitignore
  README.md
  QLESS_MASTER_WORKBOOK.md
```

Keep modules cohesive. Avoid one giant Express route file or giant React
component.

------------------------------------------------------------------------

# 7. Database Design Requirements

Use PostgreSQL with foreign keys, appropriate unique constraints,
indexes and transactions.

Conceptual entities (final names may be improved and documented): 1.
`hospitals` or `clinics` --- choose one naming convention consistently.
2. `departments`. 3. `doctors`. 4. `doctor_hospital` / doctor-clinic
association, including clinic-specific settings. 5. `users` --- staff
identities and roles. 6. `queues` --- daily or operational queue
instances. 7. `queue_entries`. 8. `queue_events` --- append-only
operational history. 9. `payment_confirmations` --- staff confirmation
only, not transactions. 10. `prediction_history`. 11. Optional
notification-delivery records if notifications are actually implemented.

For each table document purpose, primary key, foreign keys, important
columns/types, constraints, indexes, relationships and retention.
Include a Mermaid ER diagram.

Important design requirements: - Support multiple clinics, departments,
doctors and queues. - A doctor can work at multiple clinics with
separate settings. - Token uniqueness is scoped correctly. - Concurrent
registration is safe. - Patient access credentials are high entropy and
stored safely (store a hash where appropriate). - Queue event history is
preserved. - Arrival and payment confirmations are separate. - Do not
store diagnoses or medical records. - Use server timestamps
consistently. - Use transactions for token allocation and state
transitions. - Do not retain personal information longer than necessary;
document a reasonable retention policy and identify policy decisions
needing approval.

Do not generate all final migrations before understanding the
repository. Implement migrations incrementally and keep them
reproducible.

------------------------------------------------------------------------

# 8. Waiting-Time Estimation and Machine Learning

ML must solve the real product problem: estimate how many minutes remain
before consultation begins. Do not add ML only for a résumé label.

## 8.1 Target

This is a regression problem because the output is a numerical duration.

For valid completed observations:

`actual_wait_minutes = consultation_started_at - eligible_queue_entry_at`

Use the appropriate eligible/physical queue-entry timestamp. Do not use
a remote provisional-request timestamp as if the patient were already
eligible.

## 8.2 Candidate features

Potential features: - Number of eligible people ahead. - Number of
active doctors/rooms serving the queue. - Doctor-clinic/department
context. - Configured and observed consultation duration. - Current
consultation's elapsed time. - Time of day and day of week. - Recent
throughput. - Queue status and operational configuration.

Only use information available at the moment the prediction is made.
Avoid target leakage. Do not use diagnosis or sensitive medical
information.

Do not assume a simple `people_ahead × average_duration` formula is
sufficient where multiple doctors/rooms operate in parallel or a
consultation is already in progress. Document the baseline assumptions
and implement a defensible deterministic estimate.

## 8.3 Cold start

A new clinic has no history. Start with: 1. Clinic-configured initial
average consultation duration. 2. Deterministic queue-based baseline. 3.
Local averages/medians as reliable observations accumulate. 4. A shared
model only when there is enough suitable, quality-controlled data. 5.
Local calibration where appropriate.

Do not create one ML model per doctor initially; that can leave too
little training data.

## 8.4 Candidate algorithms and evaluation

Evaluate a sensible baseline against: - Linear Regression. - Random
Forest Regressor. - Gradient Boosting Regressor, if useful.

Do not assume a complex model wins. Use Mean Absolute Error (MAE),
explained in plain language. Example: an MAE of 6 minutes means
predictions differ from actual waits by 6 minutes on average on the
evaluated sample; it does not guarantee each prediction is within 6
minutes.

Use time-aware and clinic-aware validation where appropriate. Avoid
leakage across time periods or clinics. Compare models against the
deterministic baseline.

## 8.5 Training pipeline

Document and implement: 1. Collect operational events. 2. Validate
timestamps and event sequences. 3. Flag/exclude unreliable, incomplete,
manually estimated or anomalous observations according to documented
rules. 4. Build point-in-time features. 5. Derive target waiting time.
6. Clean data and handle missing values. 7. Encode categorical
variables. 8. Split data using an appropriate time/clinic-aware
strategy. 9. Train candidate regressors. 10. Evaluate MAE against
baseline. 11. Save model and metadata/version. 12. Serve prediction
through FastAPI. 13. Monitor predictions against later actual outcomes.

Synthetic data may be used to test code and pipeline mechanics. Clearly
label it synthetic and never claim its metrics demonstrate real-world
predictive performance.

A weekly review may be an initial operating policy, but retraining must
depend on data quantity and quality. Distinguish local statistics
updating from ML model retraining.

## 8.6 Model serving and fallback

FastAPI exposes a small internal prediction endpoint. Node sends only
the required features and receives: - Estimated minutes or range. -
Model/baseline source. - Model version if applicable. -
Timestamp/metadata needed for monitoring.

Validate response schema and numeric bounds. If the model is
unavailable, untrained, stale or invalid, return a deterministic
baseline. The queue must continue working.

Store prediction history selectively for evaluation and debugging; do
not store it forever without a retention reason. Do not log patient
identifiers or secrets.

## 8.7 ML learning documentation

Create `docs/ML_DESIGN.md` explaining in beginner-friendly language: -
Machine learning and supervised learning. - Regression, features and
target. - Training data and data cleaning. - Feature engineering. -
Train/validation/test sets. - Overfitting and underfitting. - Linear
Regression. - Decision trees and Random Forest. - Gradient Boosting. -
MAE. - Data leakage. - Model persistence and serving. - Monitoring and
retraining.

For each topic explain what it means, why Qless needs it, what to
understand and what is implemented. Avoid deep learning/neural networks;
they are not required.

------------------------------------------------------------------------

# 9. REST API and Real-Time Design

Create a concise, implementable API specification in
`docs/API_DOCUMENTATION.md`. Do not invent endpoints that have no
feature behind them.

Group routes by: - Authentication. - Clinic/hospital and settings. -
Departments/doctors/staff. - Queue creation and retrieval. - Walk-in
registration. - Public QR registration and patient status. - Remote
provisional requests. - Receptionist arrival/payment confirmation. -
Call/start/complete/cancel/no-show. - Analytics. - Predictions. - Health
checks.

For each important route specify HTTP method, path, role, important
request/response fields, validation and common errors.

Socket.IO event concepts: - Queue entry created. - Queue position
updated. - Patient called. - Consultation started/completed. - Estimate
updated. - Safe clinic announcement.

Use clinic/queue-specific rooms. Authenticate and authorise
subscriptions server-side. Never trust a client-provided clinic ID
alone. Do not broadcast patient names or private data. On reconnect,
fetch an authoritative snapshot through HTTP to avoid relying on missed
events.

------------------------------------------------------------------------

# 10. Security, Privacy and Secret Handling

Security is a hard requirement. Apply the cautious workflow used in the
user's earlier projects: the agent may implement the code and explain
configuration, but the user enters credentials directly into trusted
local/provider interfaces. Never request secrets in chat.

## 10.1 Application security

Implement: - Strong password hashing using a suitable password-hashing
library. - Secure authentication and token/session handling. - Backend
RBAC and clinic tenant isolation. - Input validation and sanitisation
where appropriate. - Rate limits on public registration/status
endpoints. - High-entropy patient access identifiers; protect against
guessing and enumeration. - Secure CORS configuration. - HTTPS in
production. - Safe error responses. - Audit logs for sensitive staff
actions. - Database constraints and transaction-safe operations. - No
secrets in source code, screenshots, logs or Git history. - No patient
names/phone numbers on public display. - Minimal patient data
collection. - No diagnosis/medical-record collection.

Do not invent a security guarantee. Document limitations and test
access-control boundaries.

## 10.2 Environment variables

Use environment variables. Add `.env` to `.gitignore` and provide
`.env.example` with names and safe placeholders only.

Expected variables may include: - `DATABASE_URL` --- PostgreSQL
connection string. - `JWT_SECRET` or the selected auth signing secret. -
`PORT`. - `CLIENT_ORIGIN` / allowed origins. - `ML_SERVICE_URL`. - Any
future provider key only if that provider is actually integrated.

Do not print actual environment values. Do not put secrets into the
workbook, README, source code, test snapshots, terminal output or commit
messages.

## 10.3 Manual secret-entry procedure

Whenever a secret is needed: 1. Stop before the secret-dependent action.
2. State the exact variable name. 3. Explain in simple language what it
is used for. 4. Say exactly where the user should enter it (local `.env`
on their machine or the provider's environment-variable/secret
settings). 5. Explain whether it is local-only or required in
production. 6. Tell the user not to paste it into ChatGPT or ordinary
messages. 7. Wait for the user to confirm it has been entered. 8. Resume
and verify only that the application can connect; never echo the value.

For PostgreSQL, the required variable is `DATABASE_URL`. Do not ask for
a MongoDB URI; PostgreSQL is the agreed database.

The user must authenticate GitHub through the trusted Git credential
manager/browser flow if needed. Never ask them to paste a GitHub token.
If authentication fails, explain the safe UI login path and pause.

## 10.4 Prior-project lessons

The user's earlier deployments exposed common issues such as database
connectivity, missing/incorrect provider environment variables and
external service timeouts. Apply these lessons: - Verify environment
variable names match the code and hosting dashboard exactly. - Check
database connection and migration status before diagnosing application
routes. - Use health endpoints and actionable logs. - Never log
connection strings or credentials. - Handle external service timeouts
and failures. - Keep a deterministic fallback when optional services
fail. - Do not assume a successful build means the live application
works; smoke-test deployed routes.

------------------------------------------------------------------------

# 11. Reliability and Edge Cases

Create `docs/EDGE_CASES.md` with a problem/response/role/data/ML-impact
matrix covering at least:

1.  Doctor forgets to start consultation.
2.  Doctor forgets to complete consultation.
3.  Receptionist enters incorrect information.
4.  Two patients register simultaneously.
5.  Patient scans QR twice.
6.  Patient leaves temporarily.
7.  Patient returns late.
8.  Remote patient never arrives.
9.  Remote joining is disabled.
10. Clinic becomes unexpectedly busy.
11. Doctor takes a break.
12. Doctor becomes unavailable.
13. Emergency priority is requested.
14. Internet goes down.
15. Socket.IO disconnects.
16. ML service fails.
17. Notification fails.
18. Patient has no smartphone.
19. Elderly patient needs assistance.
20. Patient cancels.
21. Patient is called but does not respond.
22. Multiple receptionists act simultaneously.
23. Clinic closes with patients waiting.
24. Doctor works at multiple clinics.
25. Clinic has multiple departments.
26. Patient joins the wrong queue.
27. Patient has not paid at reception.
28. Patient disputes queue position.
29. Consultation takes much longer than expected.
30. A timestamp is manually corrected.

For each, state what happens, why it matters, Qless's response,
authorised role, stored event/data and ML impact.

Reliability principles: - Core queue operations must not depend on ML,
notifications or WebSockets. - Provide HTTP refresh/status fallback. -
Make state transitions idempotent where appropriate. - Handle duplicate
registration and concurrent queue changes. - Show stale/offline state
clearly. - Never auto-complete uncertain consultations. - Provide safe
recovery actions and clear errors. - Do not fabricate data to make a
dashboard look populated.

------------------------------------------------------------------------

# 12. Testing Strategy and Definition of Done

Use test tooling compatible with the actual repository. Do not add
multiple overlapping test frameworks without a reason.

## 12.1 Backend tests

Test: - Password hashing and authentication. - Role permissions and
tenant isolation. - Doctor-clinic association. - Registration
validation. - Token uniqueness. - Concurrent registrations and duplicate
protection. - Walk-in and QR registration. - Remote enabled/disabled. -
Provisional versus eligible queue behaviour. - Arrival and payment
confirmation separately. - Queue state transitions and invalid
transitions. - Call/start/complete. - Receptionist override and
correction audit. - Cancellation/no-show/expiry. - Doctor
unavailable/clinic closure. - Prediction fallback. - Socket
authorisation and event scoping.

## 12.2 Frontend tests

Test: - Patient registration and status. - Provisional remote
instructions. - Receptionist queue and confirmation controls. - Doctor
controls. - Admin remote-join setting. - Waiting display privacy. -
Loading, validation, error and offline states. - Reconnection/stale
status. - Responsive layouts and accessible labels.

## 12.3 ML tests

Test: - Feature validation. - Missing/invalid values. - Data pipeline
and target construction. - Exclusion/flagging of unreliable records. -
Model training/save/load. - Prediction response schema. - Invalid
prediction handling. - Deterministic fallback. - MAE calculation. - No
target leakage in feature generation.

## 12.4 Acceptance criteria

The product is not considered complete unless: 1. Receptionist can
register a walk-in patient. 2. Patient can self-register through clinic
QR/public route without compulsory permanent account. 3. Token is unique
within its defined scope. 4. Patient can see their own current status
and queue position. 5. Waiting display updates and shows no personal
information. 6. Remote joining works only when clinic enables it. 7.
Disabled remote joining clearly blocks requests. 8. Provisional remote
entries are not eligible physical queue entries. 9. Receptionist can
confirm arrival and payment separately. 10. Concurrent registration does
not create duplicate tokens. 11. Doctor can start and complete
consultation. 12. Receptionist can perform authorised override. 13.
Corrections preserve audit history. 14. Incomplete consultations are not
silently auto-completed. 15. ML failure does not stop queue operation.
16. WebSocket failure does not make patient status unusable. 17. Clinic
A cannot access Clinic B's private data. 18. Public display never
exposes patient names or phone numbers. 19. Production builds succeed.
20. Documentation reflects the actual implemented product.

A feature is done only when it is implemented, validated and authorised,
tested, has loading/error states, is responsive where applicable, has no
secret exposure, and its documentation is updated.

------------------------------------------------------------------------

# 13. Four-Day Implementation Plan

Work only on the current day's scope. Do not start the next day's major
feature set early. At the end of each day, test, document, commit, push
and perform a safe deployment checkpoint.

The 32-commit plan below is a target of **eight meaningful commits per
day**. It is not permission to create empty, duplicate or artificial
commits. If a change is not ready, fix it before committing; report a
shortfall honestly rather than splitting changes artificially.

## Day 1 --- Repository foundation, database, authentication and clinic setup

### Objectives

-   Inspect and preserve the existing repository.
-   Establish frontend/backend project foundations.
-   Configure PostgreSQL safely.
-   Implement initial clinic, doctor, department and staff structures.
-   Implement authentication, RBAC and tenant isolation.

### Tasks

1.  Inspect files, Git status, branch, remotes, package managers and
    existing scripts.
2.  Preserve existing working code. Do not reset or delete user changes.
3.  Establish a clear monorepo structure or adapt existing structure.
4.  Configure React + TypeScript + Vite + Tailwind.
5.  Configure Express + TypeScript.
6.  Add `.gitignore` and safe `.env.example`.
7.  Add backend health endpoint and frontend application shell.
8.  Add PostgreSQL connection configuration using `DATABASE_URL`.
9.  Add initial repeatable migrations.
10. Implement clinic, department, doctor, doctor-clinic and staff/user
    data model.
11. Implement password hashing and staff authentication.
12. Implement backend role checks and clinic-level isolation.
13. Add validation, safe errors and initial tests.
14. Update README with local setup and architecture overview.

### Eight-commit target

1.  `chore: establish project workspace and repository scripts`
2.  `feat(client): add React TypeScript Vite application shell`
3.  `feat(server): add Express TypeScript API foundation`
4.  `chore: add safe environment templates and ignore rules`
5.  `feat(db): add PostgreSQL configuration and initial migrations`
6.  `feat(clinics): add clinic department and doctor relationships`
7.  `feat(auth): add staff authentication and password hashing`
8.  `feat(auth): enforce role permissions and clinic isolation`

If a test/docs change is substantial, it may be included in a relevant
commit or a meaningful additional commit; do not force the count.

### Day 1 acceptance

-   Client and server start locally.
-   Health endpoint works.
-   Database connection works after the user enters `DATABASE_URL`.
-   Migrations run reproducibly.
-   Staff authentication works.
-   RBAC is enforced by backend middleware/service logic.
-   Cross-clinic access is rejected by tests.
-   No secrets are committed.
-   Tests and production build checks pass.

### Day 1 deployment checkpoint

Deploy only the components that are genuinely ready and can be deployed
safely. If Render database/service setup needs a secret or paid action,
pause for the user's manual entry/approval. If no safe live deployment
is possible yet, create and verify the deployment configuration and
report why deployment is deferred. Never claim a deployment occurred
when it did not.

## Day 2 --- Core queue engine, patient registration and staff workflows

### Objectives

Build the working walk-in queue first. This is the core product and must
work without ML or WebSockets.

### Tasks

1.  Implement queue/day configuration.
2.  Implement transaction-safe token allocation and uniqueness.
3.  Implement receptionist walk-in registration.
4.  Implement public QR/self-registration.
5.  Implement secure temporary patient access.
6.  Implement queue eligibility, ordering and validated transitions.
7.  Implement queue position and eligible-people-ahead calculation.
8.  Implement patient status page.
9.  Implement receptionist queue dashboard.
10. Implement doctor dashboard and call-next action.
11. Implement consultation start and completion.
12. Implement receptionist override and correction reason/audit.
13. Implement cancellation and no-show.
14. Add duplicate/concurrency/permission tests.
15. Update API and database docs.

### Eight-commit target

9.  `feat(queue): add daily queue and entry domain model`
10. `feat(queue): implement transactional token allocation`
11. `feat(patient): add receptionist walk-in registration`
12. `feat(patient): add QR self-registration and secure status access`
13. `feat(queue): add eligibility transitions and queue position`
14. `feat(reception): add queue operations dashboard`
15. `feat(doctor): add doctor queue and call-next workflow`
16. `feat(consultation): add start complete override and audit history`

### Day 2 acceptance

-   Walk-in and QR registration both work.
-   Token allocation is safe under concurrency.
-   Patient can only access their own status.
-   Queue position reflects eligible entries.
-   Doctor and receptionist can perform authorised actions.
-   Corrections are auditable.
-   Invalid transitions are rejected.
-   Tests pass.

### Day 2 deployment checkpoint

Deploy the working core queue to the existing Render setup if configured
and safe. Run a smoke test against the deployed health and core routes.
If a schema migration is required, use a safe migration path and verify
it before switching traffic. Do not reset a production database to make
tests pass.

## Day 3 --- Real-time updates, waiting display and remote joining

### Objectives

Add live updates and the secondary remote workflow without weakening the
walk-in queue.

### Tasks

1.  Add Socket.IO to the backend.
2.  Authorise connections and clinic/queue room membership server-side.
3.  Broadcast queue changes and consultation events.
4.  Implement client reconnect and HTTP snapshot fallback.
5.  Build privacy-safe waiting-room display.
6.  Add clinic-level remote-joining configuration.
7.  Implement provisional remote request.
8.  Implement provisional status/position without physical eligibility.
9.  Implement separate receptionist arrival confirmation.
10. Implement separate external payment confirmation.
11. Implement arrival deadline, expiry/rejection/no-show rules.
12. Prevent provisional entries from unfairly delaying confirmed
    patients.
13. Add deterministic waiting-time baseline.
14. Include active consultation elapsed time and parallel service lanes
    where supported by the model.
15. Add estimate source and last-updated label.
16. Test real-time scoping, remote workflow and failure handling.

### Eight-commit target

17. `feat(realtime): add Socket.IO server and authorised connections`
18. `feat(realtime): publish scoped queue and consultation events`
19. `feat(client): add reconnect and HTTP status fallback`
20. `feat(display): add privacy-safe waiting-room screen`
21. `feat(remote): add clinic remote-joining controls`
22. `feat(remote): add provisional request lifecycle`
23. `feat(remote): add arrival and payment confirmation workflow`
24. `feat(wait-time): add deterministic queue estimate and patient display`

### Day 3 acceptance

-   Authorised clients receive only their clinic's events.
-   HTTP status remains usable when sockets fail.
-   Waiting display is read-only and privacy-safe.
-   Remote joining is blocked when disabled.
-   Provisional requests do not enter the confirmed physical queue.
-   Arrival and payment are separately confirmed/audited.
-   Expiry/no-show rules work.
-   Deterministic estimates are labelled as estimates and do not block
    queue operations.
-   Tests pass.

### Day 3 deployment checkpoint

Deploy and smoke-test real-time, display and remote workflow if the
current Render setup supports the required services. Verify WebSocket
behaviour on the actual deployed origin, CORS, environment settings and
reconnect. Do not expose an unprotected admin/display route. If any
feature is not safe for public deployment, keep it behind a disabled
setting or do not expose it and document the reason.

## Day 4 --- ML service, hardening, full tests and deployment

### Objectives

Add a genuine but appropriately scoped ML pipeline, graceful fallback,
security/reliability checks and final production deployment.

### Tasks

1.  Create the Python/FastAPI ML service.
2.  Define and validate feature/response schemas.
3.  Define data-quality rules and dataset format.
4.  Build point-in-time feature preparation.
5.  Implement deterministic baseline comparison.
6.  Train Linear Regression and Random Forest candidates; add Gradient
    Boosting only if useful.
7.  Evaluate using MAE and appropriate time/clinic-aware validation.
8.  Label synthetic data clearly and avoid claims about real-world
    accuracy.
9.  Save/load model with version metadata.
10. Implement prediction endpoint.
11. Integrate Node backend with ML service.
12. Add timeout, invalid-response and unavailable-service fallback.
13. Add selective prediction history and monitoring fields.
14. Run backend, frontend, ML, security and end-to-end tests.
15. Check responsive UI, accessibility, production builds and logs.
16. Complete docs and Render deployment configuration.
17. Deploy final services and smoke-test actual production flows.

### Eight-commit target

25. `feat(ml): add FastAPI service and prediction schemas`
26. `feat(ml): add validated dataset and feature pipeline`
27. `feat(ml): add baseline and regression model training`
28. `feat(ml): add evaluation metrics and model version persistence`
29. `feat(ml): add prediction endpoint and input validation`
30. `feat(prediction): integrate ML with Node fallback handling`
31. `test: add end-to-end security and failure scenario coverage`
32. `docs(deploy): complete production setup and deployment guide`

### Day 4 acceptance

-   ML training pipeline is reproducible.
-   MAE is reported honestly with dataset caveats.
-   Model is served through FastAPI.
-   Node integration validates responses and falls back safely.
-   Queue works when ML is unavailable.
-   Security and tenant-isolation tests pass.
-   Production builds pass.
-   Logs contain no secrets or patient identifiers.
-   Render services and deployed routes are smoke-tested.
-   Documentation matches actual implementation.

------------------------------------------------------------------------

# 14. Git and GitHub Workflow

## 14.1 Before any commit

-   Run `git status`.
-   Inspect `git diff` and staged diff.
-   Check for secrets, `.env`, database dumps, private datasets,
    generated model artefacts and large files.
-   Run relevant tests and build.
-   Ensure the change is coherent and the commit message describes it.
-   Never stage everything blindly if unknown/unrelated files exist.

## 14.2 Commit rules

-   Target 32 meaningful commits, approximately eight each day.
-   Use clear conventional commit messages.
-   Do not create empty commits.
-   Do not split one tiny change into artificial commits to hit the
    target.
-   Do not knowingly commit broken code.
-   Do not amend/rebase published history unless the user explicitly
    approves.
-   Preserve existing commits and user changes.

## 14.3 Push rules

-   Verify the existing remote and branch before pushing.
-   Push to the intended existing branch only.
-   Never force-push.
-   Never change repository visibility or create a new remote without
    approval.
-   If remote authentication is needed, ask the user to authenticate
    through the trusted GitHub/credential-manager UI. Never ask for a
    token in chat.
-   After pushing, verify the remote branch contains the expected
    commit.

At the end of each day, report the actual commit hashes/messages and
push result. If fewer than eight commits are justified, explain why
rather than fabricating commits.

------------------------------------------------------------------------

# 15. Daily Render Deployment Policy

The user wants a deployment checkpoint every day. Treat this as a
**daily deploy when safe**, not a requirement to publish broken or
insecure software.

## Day-by-day deployment

-   **Day 1:** Deploy the foundation/health-check build if environment
    and database are configured. Verify service health.
-   **Day 2:** Deploy the core walk-in queue and staff workflow. Run
    smoke tests against the deployed API and UI.
-   **Day 3:** Deploy real-time, waiting display and remote-joining
    workflow only after access-control and privacy tests pass.
-   **Day 4:** Deploy the final ML integration and production-ready
    build; verify fallback and core queue flows.

## Deployment safeguards

-   Confirm current Render capabilities, service requirements and
    pricing in the actual dashboard before choosing service types.
-   Ask before any paid resource, upgrade or charge.
-   User manually creates services/accounts and enters secrets in
    Render's trusted environment-variable settings.
-   Do not paste or expose Render secrets in chat or logs.
-   Keep separate local and production configuration.
-   Run migrations safely; never drop/reset production data to resolve a
    migration issue.
-   Use health checks and deployment logs without exposing secrets.
-   After every deployment, smoke-test frontend load, backend health,
    database connection, authentication, core queue flow and any feature
    added that day.
-   If deployment fails, inspect logs safely, fix the issue and retry
    only when safe. Do not claim success from a build log alone.
-   If the service is not yet deployable, document the blocker and keep
    a verified local build. A safe deferred deployment is better than
    publishing a broken or exposed service.

Maintain `docs/RENDER_DEPLOYMENT.md` with exact build commands, start
commands, health paths, required environment-variable **names**,
migration procedure and smoke-test checklist. Do not write secret values
into the document.

------------------------------------------------------------------------

# 16. Documentation Deliverables

Maintain these documents throughout development. They must reflect
implemented behaviour, not planned-but-unbuilt claims.

-   `README.md` --- project overview, stack, setup and scripts.
-   `QLESS_MASTER_WORKBOOK.md` --- this source of truth; update only
    when an approved decision changes.
-   `docs/PRODUCT_REQUIREMENTS.md` --- scope, roles and user journeys.
-   `docs/ARCHITECTURE.md` --- architecture diagram and
    responsibilities.
-   `docs/DATABASE_DESIGN.md` --- schema, constraints, indexes and ER
    diagram.
-   `docs/API_DOCUMENTATION.md` --- actual implemented endpoints.
-   `docs/SECURITY_AND_PERMISSIONS.md` --- RBAC, tenant isolation,
    privacy and secrets.
-   `docs/ML_DESIGN.md` --- features, target, training, evaluation and
    limitations.
-   `docs/EDGE_CASES.md` --- problem/solution matrix.
-   `docs/TESTING.md` --- test commands and coverage.
-   `docs/RENDER_DEPLOYMENT.md` --- actual deployment procedure.

If the full document set is too much for the available time, combine
related documents rather than creating empty placeholders. Do not claim
a document is complete if it is only a heading list.

------------------------------------------------------------------------

# 17. Daily Report Format

At the end of each day, provide a concise report:

1.  **Completed:** features actually implemented.
2.  **Tests:** exact commands, pass/fail counts and any skipped tests.
3.  **Build:** frontend/backend/ML build status.
4.  **Commits:** actual hashes and messages.
5.  **GitHub:** push status and branch.
6.  **Render:** deployed/not deployed, URL if verified, smoke-test
    results, or precise blocker.
7.  **Security:** secrets/configuration still needed, without displaying
    values.
8.  **Known issues:** bugs, limitations and incomplete acceptance
    criteria.
9.  **Next day:** what is planned next.

Do not claim all tests pass if some were not run. Distinguish unit,
integration, end-to-end and manual smoke tests.

At the end of each day, create a short next-day instruction for
Antigravity that references this workbook and the current repository
state. Do not duplicate the whole specification in that prompt.

------------------------------------------------------------------------

# 18. Decision Register --- Do Not Silently Guess

The following are implementation decisions that should be made
transparently. Use safe defaults where noted; ask the user only if a
choice materially changes product behaviour, creates cost, affects
privacy or cannot be safely inferred.

  -----------------------------------------------------------------------
  Decision                            Default / required handling
  ----------------------------------- -----------------------------------
  Clinic vs hospital naming           Choose one consistent database/API
                                      convention; explain mapping in UI
                                      if needed.

  Walk-in payment requirement         Configurable clinic policy; do not
                                      assume all clinics require it
                                      before eligibility.

  Remote payment requirement          Separate confirmation; required
                                      before eligibility when clinic
                                      policy says so.

  Remote arrival deadline             Configurable; initial default can
                                      be 10 minutes before latest
                                      estimate, clearly described as
                                      guidance, not guarantee.

  Provisional queue position          Informational only; never a
                                      guaranteed physical place.

  Late return/no-show                 Configurable clinic policy;
                                      receptionist can resolve with an
                                      audited action.

  Emergency priority                  Staff-only override with reason; no
                                      automated medical triage.

  Patient data fields                 Minimum necessary; do not collect
                                      sensitive medical data.

  Notification channel                In-app first; browser notification
                                      optional; SMS only after
                                      provider/cost approval.

  Authentication strategy             Choose a secure, maintainable
                                      strategy and document token/session
                                      handling; do not store secrets in
                                      browser local storage by default
                                      without a security justification.

  Retention                           Propose minimal retention for
                                      patient access data and operational
                                      records; clearly identify any
                                      policy requiring owner approval.

  Render topology/pricing             Verify current service options and
                                      pricing in dashboard; no paid
                                      action without approval.

  ML model choice                     Compare against baseline; select
                                      only if evaluation justifies it.

  Daily production deployment         Deploy only after safety checks;
                                      otherwise report blocker and defer.
  -----------------------------------------------------------------------

If a decision is needed, present: the question, recommended default,
reason, impact of alternatives and the exact approval requested. Do not
ask a broad list of questions when one is sufficient.

------------------------------------------------------------------------

# 19. Final Definition of Success

Qless is successful when a real clinic-style walk-in queue can be
operated end to end; patients can see their own status and a cautious
estimate; the waiting display is privacy-safe; remote joining is
optional and provisional until required staff confirmations; doctors and
receptionists can record consultations with an audit trail; the system
handles concurrent queue operations; tenant isolation is tested; live
updates have an HTTP fallback; ML improves estimates only when data
supports it; and the core queue continues if ML or notifications fail.

The final result must be: - Working, not merely scaffolded. -
Explainable, not over-engineered. - Tested, not just visually
complete. - Secure by default. - Honest about ML accuracy and deployment
status. - Documented consistently. - Deployable on the verified Render
configuration. - Preserved in GitHub without destructive Git operations.

**Build Qless in four controlled days. Aim for 32 meaningful commits and
a safe daily deployment checkpoint. Never sacrifice correctness,
security, or the user's existing work to meet a schedule or commit
count.**

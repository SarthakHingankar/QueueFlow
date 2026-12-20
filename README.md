# QueueFlow

**A service-aware queue management system for citizen service centres.**

QueueFlow enables citizens to join queues remotely, receive dynamic waiting-time estimates and track their progress while allowing service centres to manage multiple counters with overlapping service capabilities.

Built using the MERN stack as part of the Frigga Cloud Software Developer Intern assessment.

## Problem Statement

Traditional citizen service centres rely on physical queues, often providing limited visibility into waiting times and service availability.

When multiple counters support different combinations of services, fixed queue assignments can also result in uneven workloads and inefficient resource utilization.

QueueFlow addresses these problems through a shared logical queue, dynamic counter allocation and deterministic waiting-time estimation.

## Features

### Citizen Interface

- Browse available services and estimated waiting times.
- Generate anonymous queue tokens without creating an account.
- Track token status and queue progress automatically.
- Receive assigned counter information when called.
- Cancel tokens before service begins.
- Access saved tokens and private tracking links.

### Counter Workspace

- Call the earliest compatible waiting token.
- Start and complete service.
- Mark absent citizens as no-shows.
- Monitor arrival and service timers.
- Automatically refresh counter status and assignments.

### Administration

- Configure office information and token admission.
- Create and manage services and expected service durations.
- Configure counter capabilities and availability.
- Monitor current queue and counter statistics.

## Screenshots

### Service Discovery

![Service discovery interface](docs/screenshots/services.png)

### Token Tracking

![Citizen token tracking interface](docs/screenshots/token.png)

### Counter Workspace

![Counter operator workspace](docs/screenshots/counter.png)

### Administration

![Administration dashboard](docs/screenshots/admin.png)

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React, Vite, Tailwind CSS, React Router |
| Backend | Node.js, Express.js |
| Database | MongoDB, Mongoose |
| Request validation | Zod |
| Testing | Node.js Test Runner |
| Deployment | Docker, Docker Compose |
| AI-assisted development | Code0 |

## Quick Start

### Prerequisites

- Git
- Docker with Docker Compose

### Run the Application

Clone the repository:

```cmd
git clone https://github.com/SarthakHingankar/QueueFlow.git
cd QueueFlow
```

Build and start the application:

```cmd
docker compose up --build -d
```

Open the application:

**http://localhost:3000**

The application automatically initializes the database and seeds the default services, counters and office configuration.

Check container status:

```cmd
docker compose ps
```

View application logs:

```cmd
docker compose logs -f app
```

Stop the application:

```cmd
docker compose down
```

Database state is preserved using a Docker named volume.

## Demonstration Workflow

1. Open the Services page and select an available service.
2. Join the queue and open the generated token.
3. Open the counter interface in another browser tab.
4. Select a counter supporting the requested service.
5. Call the next eligible token.
6. Observe the updated status on the citizen's tracking page.
7. Start and complete service from the counter workspace.
8. Open the administration interface to inspect queue statistics and configuration.

The seeded configuration includes six services and five counters with overlapping service capabilities.

## System Architecture

```mermaid
flowchart LR
    Citizen[Citizen]
    Operator[Counter Operator]
    Admin[Administrator]

    Citizen --> Frontend
    Operator --> Frontend
    Admin --> Frontend

    Frontend[React Frontend]
    Frontend -->|REST API| Backend

    Backend[Express Backend]
    Backend --> Estimation[Estimation Engine]
    Backend --> Database[(MongoDB)]
```

QueueFlow follows a modular monolithic architecture with separate responsibilities for presentation, request handling, business logic, estimation and persistence.

In the Docker deployment, Express serves both the compiled frontend and the REST API from a single origin.

### Key Engineering Decisions

**Shared logical queue**

Tokens remain unassigned until a compatible counter calls them. This enables flexible allocation without maintaining separate persistent queues for each counter.

**Concurrent allocation**

Atomic conditional updates and a partial unique database index prevent duplicate token claims and conflicting active counter assignments.

**Deterministic waiting-time estimation**

A discrete-event simulation accounts for current workloads, service durations, counter capabilities and waiting-token order.

Temporary service-specific FIFO queues avoid repeatedly scanning the entire waiting list.

**HTTP polling**

Periodic polling provides automatic updates while preserving a simple REST architecture. The implementation accepts additional requests and estimation computation in exchange for reduced communication complexity.

Detailed algorithms, complexity analysis and architectural trade-offs are available in the [System Design](docs/system-design.md).

## Project Structure

```text
QueueFlow/
├── client/
│   ├── public/
│   └── src/
│       ├── components/
│       ├── pages/
│       ├── App.jsx
│       └── index.css
├── server/
│   ├── models/
│   ├── routes/
│   ├── services/
│   ├── tests/
│   ├── index.js
│   └── seed.js
├── docs/
│   ├── screenshots/
│   ├── requirements.md
│   ├── system-design.md
│   └── code0-log.md
├── Dockerfile
├── compose.yaml
└── README.md
```

## Local Development

### Prerequisites

- Node.js 22
- npm
- Docker with Docker Compose

Start only the database container:

```cmd
docker compose up -d mongo
```

### Backend

From the repository root:

```cmd
cd server
copy .env.example .env
npm ci
npm run seed
npm run dev
```

The backend runs at `http://localhost:3000`.

### Frontend

In a separate terminal, from the repository root:

```cmd
cd client
npm ci
npm run dev
```

The development frontend runs at `http://localhost:5173`.

## Testing

The backend contains 99 passing automated tests.

| Test Suite | Passing Tests |
|---|---:|
| Estimation unit tests | 35 |
| Concurrency and lifecycle tests | 10 |
| Queue API integration tests | 24 |
| Administration API integration tests | 30 |
| **Total** | **99** |

The tests cover estimation correctness, overlapping counter capabilities, lifecycle transitions, concurrent allocation, input validation and administrative operations.

### Run Backend Tests

Ensure MongoDB is running.

Start a dedicated test API instance from the server directory:

```cmd
set "PORT=3001"
set "MONGODB_URI=mongodb://127.0.0.1:27017/queueflow_test"
set "NODE_ENV=test"
npm start
```

In a separate terminal, from the server directory:

```cmd
npm test
```

Individual suites can also be executed:

```cmd
npm run test:queue
npm run test:concurrency
npm run test:integration
npm run test:admin
```

Integration tests modify and clear test database fixtures. Always use the dedicated test database rather than the application database.

### Frontend Verification

From the client directory:

```cmd
npm run lint
npm run build
```

Citizen, counter and administration workflows were additionally verified through manual functional testing.

## Code0 Experience

Code0 was used during four development activities:

1. Database schema and index review.
2. Concurrent allocation and lifecycle review.
3. Waiting-time estimation algorithm review.
4. Final pre-submission application review.

Its recommendations were independently evaluated against application requirements, source code, database guarantees and automated tests.

Useful suggestions informed validation and correctness improvements. Incorrect findings and unnecessary architectural complexity were rejected.

The complete [Code0 Activity Log](docs/code0-log.md) documents individual contributions, engineering decisions, verification methods and outcomes.

## Known Limitations

QueueFlow is a functional MVP intended for a controlled local demonstration environment.

- Administrator and counter operator endpoints are unauthenticated.
- Certain configuration operations have cross-collection concurrency limitations.
- Waiting-time estimates use configured service durations rather than historical observations.
- Greedy compatible FIFO allocation does not guarantee globally optimal resource utilization.
- HTTP polling introduces update latency and repeated computation.
- The application supports a single office.

The application is not intended for public production deployment without additional security and operational safeguards.

## Documentation

| Document | Description |
|---|---|
| [Requirements Specification](docs/requirements.md) | Functional requirements, business rules and project scope |
| [System Design](docs/system-design.md) | Architecture, data model, algorithms, concurrency and engineering trade-offs |
| [Code0 Activity Log](docs/code0-log.md) | AI-assisted development activities and independent verification |

## Author

**Sarthak Hingankar**

Developed as part of the Frigga Cloud Software Developer Intern assessment.
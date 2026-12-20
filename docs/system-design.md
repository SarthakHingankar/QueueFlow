# QueueFlow — System Design

## 1. System Overview

QueueFlow is a single-office queue management system supporting remote token generation, service-aware counter allocation and dynamic waiting-time estimation.

The central engineering problem is managing a shared queue across heterogeneous service counters while maintaining valid token states, compatible allocation and useful waiting-time predictions.

The system is designed for a small-scale operational environment, prioritizing correctness, maintainability and deployment simplicity over distributed scalability.

## 2. Architecture

QueueFlow follows a modular monolithic architecture using the MERN stack.

```mermaid
flowchart TD
    Citizen[Citizen Interface]
    Operator[Counter Interface]
    Admin[Administration Interface]

    Citizen --> API
    Operator --> API
    Admin --> API

    API[Express REST API]
    API --> Validation[Request Validation]
    Validation --> Routes[Route Handlers]

    Routes --> Availability[Availability Service]
    Routes --> QueueData[Queue Data Service]
    Routes --> Models[Mongoose Models]

    QueueData --> Engine[Estimation Engine]
    QueueData --> Models
    Availability --> Models

    Models --> DB[(MongoDB)]
```

### 2.1 Component Responsibilities

| Component | Responsibility |
|---|---|
| React frontend | Presentation, user interaction, polling and client-side state |
| Express routes | Request handling, validation and lifecycle operations |
| Availability service | Service eligibility and admission checks |
| Queue data service | Database retrieval and estimation orchestration |
| Estimation engine | Deterministic queue simulation |
| Mongoose models | Persistence, schema validation and database constraints |
| MongoDB | Persistent application state |

The estimation engine is separated from HTTP handling and database access, allowing it to be independently tested using deterministic inputs.

### 2.2 Architectural Decision

A modular monolith was selected instead of a microservice architecture.

The expected workload and deployment scope do not justify independent services, distributed coordination or additional network communication.

This approach reduces operational complexity while preserving separation between application responsibilities.

## 3. Data Model

### 3.1 Entity Relationships

```mermaid
erDiagram
    SERVICE ||--o{ TOKEN : requested_for
    COUNTER o|--o{ TOKEN : assigned_to
    COUNTER }o--o{ SERVICE : supports
```

A service may be supported by multiple counters, and a counter may support multiple services.

Every token references exactly one service. Counter assignment is optional until the token is called.

### 3.2 Service

| Field | Type | Purpose |
|---|---|---|
| _id | ObjectId | Internal identifier |
| name | String | Service display name |
| code | String | Unique service code |
| description | String | Service description |
| defaultDuration | Number | Expected service duration in seconds |
| isActive | Boolean | Service admission eligibility |
| createdAt | Date | Creation timestamp |
| updatedAt | Date | Modification timestamp |

### 3.3 Counter

| Field | Type | Purpose |
|---|---|---|
| _id | ObjectId | Internal identifier |
| name | String | Unique counter name |
| supportedServices | ObjectId[] | Supported service references |
| isActive | Boolean | Operational availability |
| createdAt | Date | Creation timestamp |
| updatedAt | Date | Modification timestamp |

Counter capabilities are represented using service references rather than duplicated service information.

### 3.4 Token

| Field | Type | Purpose |
|---|---|---|
| _id | ObjectId | Internal identifier |
| tokenNumber | String | Unique public token identifier |
| sequenceNumber | Number | Queue ordering |
| trackingKeyHash | String | Hashed private tracking credential |
| serviceId | ObjectId | Requested service |
| counterId | ObjectId / null | Assigned counter |
| status | Enum | Current lifecycle state |
| Lifecycle timestamps | Date / null | Record lifecycle events |
| createdAt | Date | Creation timestamp |
| updatedAt | Date | Modification timestamp |

Lifecycle timestamps support workload estimation, elapsed-time displays and historical assignment information.

### 3.5 OfficeSettings

A singleton document represents office-wide configuration.

| Field | Type | Purpose |
|---|---|---|
| _id | String | Fixed singleton identifier |
| officeName | String | Office display name |
| acceptingTokens | Boolean | New token admission status |
| lastTokenSequence | Number | Last allocated sequence number |

### 3.6 Indexing Strategy

The database maintains uniqueness constraints for:

- Service codes.
- Counter names.
- Public token numbers.
- Token sequence numbers.

Compound indexes on token status, service and sequence support waiting-token retrieval and compatible allocation.

A partial unique index on counterId applies only to tokens with CALLED or SERVING status and a valid ObjectId counter assignment.

This enforces the invariant that a counter cannot have multiple active tokens simultaneously.

## 4. Queue Architecture

### 4.1 Alternatives Considered

Two queue organization strategies were evaluated.

#### Separate Per-counter Queues

Each token is assigned to a particular counter when it joins the system.

This represents early binding between a token and its processing resource.

Advantages:

- Simpler queue representation.
- Lower estimation complexity.
- Straightforward counter-specific waiting positions.

Disadvantages:

- Uneven workloads between compatible counters.
- Explicit reassignment or balancing when counters become unavailable.
- Reduced flexibility when actual service durations differ from predictions.

#### Shared Logical Queue

Tokens remain unassigned until a compatible counter becomes available and requests the next token.

This represents late binding between a token and its processing resource.

Advantages:

- Dynamic allocation across compatible counters.
- Better adaptability to changing workloads and counter availability.
- No persistent reassignment mechanism.
- FIFO ordering among eligible waiting tokens.

Disadvantages:

- More computationally expensive waiting-time estimation.
- No single counter-specific queue position before assignment.
- Greater complexity in simulating overlapping service capabilities.

### 4.2 Selected Design

QueueFlow uses a shared persistent logical queue.

Tokens with WAITING status constitute the queue. No separate persistent queue collection or in-memory queue is required.

Actual allocation queries the database for the earliest compatible waiting token.

For estimation, the shared queue is temporarily partitioned into service-specific FIFO queues.

These temporary queues exist only for the duration of a simulation and do not represent persistent counter assignments.

### 4.3 Trade-off

The shared queue introduces additional estimation overhead in exchange for more flexible resource allocation.

It does not guarantee globally optimal resource utilization.

For example, a versatile counter may process a token that a specialized counter could also serve, potentially delaying another token that depends exclusively on the versatile counter.

The selected policy prioritizes predictable compatible FIFO allocation over global scheduling optimization.

## 5. Token Admission

Token generation involves the following operations:

1. Validate the requested service.
2. Verify that the service is active.
3. Verify that the office accepts new tokens.
4. Verify that at least one active counter supports the service.
5. Atomically allocate a sequence number.
6. Generate a private tracking credential.
7. Persist the token in the WAITING state.
8. Return the public token information and private tracking credential.

### 5.1 Sequence Allocation

The OfficeSettings singleton maintains the last allocated sequence number.

Sequence allocation uses an atomic database increment rather than reading the current value and updating it through separate operations.

This prevents concurrent requests from receiving the same sequence number.

The public token number is derived from the allocated sequence.

### 5.2 Ordering Guarantees

Sequence allocation and token insertion are separate operations.

Consequently:

- Failed insertions may leave sequence gaps.
- Concurrent token insertions may complete in a different order from sequence allocation.
- A token that has not yet been persisted cannot participate in allocation.

FIFO ordering is therefore defined by sequence number among currently persisted eligible waiting tokens, rather than strict HTTP request arrival order.

These properties are accepted within the MVP.

## 6. Token Lifecycle and Concurrent Allocation

### 6.1 Lifecycle

```mermaid
stateDiagram-v2
    [*] --> WAITING
    WAITING --> CALLED
    WAITING --> CANCELLED
    CALLED --> SERVING
    CALLED --> CANCELLED
    CALLED --> NO_SHOW
    SERVING --> COMPLETED
    COMPLETED --> [*]
    CANCELLED --> [*]
    NO_SHOW --> [*]
```

Lifecycle transitions are implemented using conditional database updates.

Each transition requires the token to remain in an appropriate previous state at the time of modification.

### 6.2 Counter Allocation

When an operator requests the next token:

1. Validate the counter and its active status.
2. Check whether the counter already has an active token.
3. Identify WAITING tokens requesting supported services.
4. Sort eligible tokens by ascending sequence number.
5. Atomically transition the earliest matching token to CALLED.
6. Record the assigned counter and call timestamp.

The token selection and modification occur within a single atomic document update.

### 6.3 Concurrency Guarantees

Two complementary mechanisms protect allocation.

**Conditional atomic updates**

The allocation operation requires the selected token to have WAITING status.

Once one counter successfully claims a token, another counter cannot claim that same token through the same operation.

**Partial unique index**

The database prevents multiple CALLED or SERVING tokens from referencing the same counter.

If concurrent requests attempt to allocate different tokens to the same counter, the uniqueness constraint rejects the conflicting assignment.

The explicit occupancy check is retained to provide correct conflict handling even when an occupied counter has no eligible waiting tokens.

### 6.4 Conflicting Lifecycle Operations

Operations such as starting and cancelling a called token may occur concurrently.

Because each update includes its required previous status, incompatible transitions cannot both successfully modify the same token.

For example, if starting service changes a token to SERVING, a subsequent cancellation requiring WAITING or CALLED status fails.

Cancellation after a successful call is permitted. Both allocation and cancellation may therefore succeed in sequence, leaving the token CANCELLED.

This is valid lifecycle behaviour.

### 6.5 Historical Assignment

Terminal tokens retain their historical counter assignment and lifecycle timestamps.

Counter occupancy queries and the partial unique index consider only CALLED and SERVING tokens.

Retaining counterId on a cancelled or completed token does not prevent the counter from processing another token.

### 6.6 Derived Counter State

Counter status is derived from configuration and active token information.

| Condition | Counter State |
|---|---|
| Counter inactive | OFFLINE |
| Active with no active token | AVAILABLE |
| Active token is CALLED | CALLING |
| Active token is SERVING | BUSY |

A separate mutable counter-status field is unnecessary and could introduce synchronization inconsistencies.

## 7. Waiting-Time Estimation

### 7.1 Problem Definition

Waiting-time estimation cannot be reduced to multiplying queue length by average service duration because:

- Different services require different processing durations.
- Counters support different combinations of services.
- Counters may already be processing tokens.
- Waiting tokens are not assigned to counters in advance.

QueueFlow therefore uses deterministic discrete-event simulation.

The objective is to estimate the time until a token is called under the current queue conditions and allocation policy.

### 7.2 Simulation Inputs

The estimation engine receives:

- Waiting tokens ordered by sequence number.
- Active counters and their supported services.
- Currently assigned tokens.
- Configured service durations.
- Current timestamp.

The engine does not directly access the database or modify persistent application state.

### 7.3 Initial Counter Workload

Each active counter is assigned a predicted availability time relative to the current time.

For an available counter:

```text
remainingWorkload = 0
```

For a counter with a CALLED token:

```text
remainingWorkload =
    max(0, arrivalAllowance - elapsedSinceCall)
    + serviceDuration
```

The arrival allowance is 60 seconds.

For a counter with a SERVING token:

```text
remainingWorkload =
    max(minimumRemainingTime,
        serviceDuration - elapsedSinceStart)
```

The minimum remaining time is 60 seconds.

This prevents the simulation from treating an overdue but still-serving token as already completed.

These values are heuristic assumptions rather than statistically learned predictions.

### 7.4 Temporary Service Queues

Waiting tokens are partitioned by requested service while preserving their sequence order.

Each service queue maintains a head position.

A counter's earliest compatible token can then be identified by comparing the heads of the queues corresponding to its supported services.

This avoids repeatedly scanning the complete waiting-token list.

### 7.5 Simulation Algorithm

```text
Construct service-specific FIFO queues.

Initialize predicted availability for every active counter.

While assignable waiting tokens remain:

    For each active counter:
        Inspect supported service queue heads.
        Identify the earliest compatible waiting token.

    Select the eligible counter with the earliest
    predicted availability.

    Resolve equal availability using stable counter
    identifier ordering.

    Record the selected token's estimated waiting time.

    Increase the selected counter's availability time
    by the token's configured service duration.

    Advance the selected service queue head.

Mark remaining unassignable tokens as unavailable.
```

The algorithm is deterministic for identical inputs.

It does not mutate actual counter assignments.

### 7.6 Illustrative Example

Consider the following service durations:

| Service | Duration |
|---|---:|
| A | 10 minutes |
| B | 5 minutes |

Counter configuration:

| Counter | Supported Services | Initial Workload |
|---|---|---:|
| C1 | A, B | 0 minutes |
| C2 | A | 4 minutes |

Waiting tokens:

| Sequence | Service |
|---:|---|
| 1 | A |
| 2 | B |
| 3 | A |

The simulation produces:

| Token | Predicted Counter | Estimated Wait |
|---|---|---:|
| 1 | C1 | 0 minutes |
| 2 | C1 | 10 minutes |
| 3 | C2 | 4 minutes |

Token 3 can be called before token 2 because C2 cannot serve service B.

This demonstrates compatible FIFO allocation rather than strict global FIFO processing.

It also illustrates why the selected greedy policy does not guarantee globally optimal resource utilization.

### 7.7 Estimation Assumptions

The simulation assumes:

- Configured service durations remain constant.
- Future assignments involve immediate dispatch and arrival.
- Counter capabilities remain unchanged during a simulation.
- Operators process tokens when counters become available.
- Unexpected interruptions do not occur.

Actual waiting times may differ because of delayed arrivals, operator behaviour, configuration changes and variations in service duration.

Predicted counter assignments are not reservations.

### 7.8 Queue Position

A single global queue position is not particularly meaningful when counters have overlapping service capabilities.

QueueFlow instead reports the number of earlier waiting tokens requesting the same service.

This is a descriptive queue metric, not a guaranteed processing or completion order.

## 8. Complexity Analysis

### 8.1 Fixed Per-counter Queues

For a fixed assignment of tokens to counters, waiting times can be calculated by traversing each counter's queue and accumulating service durations.

Let:

- N be the total number of waiting tokens.
- C be the number of counters.

Assuming fixed assignments and constant-time workload lookup, full estimation requires:

```text
Time: O(N + C)
```

This excludes any reassignment or balancing operations.

### 8.2 Naive Shared Queue Simulation

A naive implementation could repeatedly scan the complete waiting list for every counter to identify compatible tokens.

Each assignment may require examining up to N tokens across C counters.

For up to N assignments:

```text
Time: O(N²C)
```

This repeats compatibility checks for tokens that were already examined in previous iterations.

### 8.3 Selected Simulation

The selected implementation uses service-specific FIFO queues.

Let:

- N be the number of waiting tokens.
- C be the number of active counters.
- K be the maximum number of services supported by a counter.

Identifying the earliest compatible token for one counter requires inspecting at most K service queue heads.

Selecting a counter requires inspecting up to C counters.

At most N assignments are performed.

The main simulation therefore requires:

```text
Time: O(NCK)
```

For bounded C and K, the simulation is linear in the number of waiting tokens.

This assumes:

- Waiting-token input is already sorted.
- Queue-head advancement requires constant time.
- Map operations have average constant-time complexity.
- Identifiers have bounded size.

### 8.4 Detailed Complexity

Including preprocessing and the final unsuccessful assignment scan:

```text
Time: O(S + A + N + M + (P + 1)CK)
```

Where:

- S is the number of services.
- A is the number of active assigned tokens.
- M is the number of input counters.
- P is the number of successfully simulated assignments.
- P is at most N.

Auxiliary space complexity is:

```text
Space: O(S + A + N + CK)
```

The space bound assumes K is at least one.

Database retrieval, network communication and database sorting costs are separate from these simulation bounds.

### 8.5 Comparison

| Approach | Estimation Time | Allocation Flexibility |
|---|---|---|
| Fixed per-counter queues | O(N + C) | Low |
| Naive shared queue | O(N²C) | High |
| Service-specific temporary queues | O(NCK) | High |

The selected approach accepts higher computational overhead than fixed assignments while avoiding the quadratic waiting-list scanning of the naive shared simulation.

No caching or min-heap optimization is used.

For the intended small-office workload, linear counter selection is simpler to implement, validate and maintain.

## 9. Estimation Data Retrieval

### 9.1 Existing Tokens

The queue data service retrieves waiting tokens, active assignments, active counters and service configuration.

It constructs the estimation input and extracts the prediction associated with the requested token.

### 9.2 Prospective Tokens

Before joining a queue, citizens can obtain an estimate for a hypothetical token.

A temporary token is appended after the currently waiting tokens and included in a simulation.

This hypothetical token is never persisted and does not consume a real sequence number.

### 9.3 Batch Service Estimation

The service discovery interface requires estimates for multiple services.

Instead of independently retrieving database information for every service, the batch endpoint retrieves the relevant queue data once.

It then performs independent hypothetical simulations for each available service.

Independent simulations are necessary because hypothetical tokens must not influence one another.

For B available services, the simplified simulation complexity is:

```text
O(B(N + 1)CK)
```

This reduces redundant database retrieval but does not eliminate repeated simulation computation.

### 9.4 Snapshot Consistency

Queue information is retrieved through separate database queries rather than a transactional snapshot.

Concurrent mutations may therefore cause temporary inconsistencies between retrieved token, counter and service information.

Estimates are advisory and refreshed periodically, making this an acceptable limitation for the intended environment.

## 10. Client–Server Communication

### 10.1 Alternatives Considered

| Approach | Advantages | Disadvantages |
|---|---|---|
| HTTP polling | Simple REST integration, straightforward request lifecycle | Redundant requests and update latency |
| Server-sent events | Efficient server-to-client updates | Persistent connection management and authentication considerations |
| WebSockets | Bidirectional real-time communication | Additional protocol and connection-management complexity |

### 10.2 Selected Approach

QueueFlow uses HTTP polling.

| Interface | Refresh Strategy |
|---|---|
| Citizen token tracking | Every 5 seconds |
| Counter workspace | Every 5 seconds |
| Service discovery | Every 15 seconds |
| Administration | Manual and post-mutation refresh |

Terminal citizen tokens stop automatic polling.

HTTP polling was selected to preserve the existing REST and Bearer-token architecture while minimizing implementation complexity.

### 10.3 Time-dependent Updates

Waiting-time estimates depend on elapsed time as well as database mutations.

Even when no token changes state, a counter's predicted remaining workload may decrease.

A purely mutation-driven update mechanism would therefore be insufficient without additional time-driven recalculation.

### 10.4 Trade-offs

Polling introduces:

- Update latency between requests.
- Repeated database retrieval.
- Redundant per-client estimation computation.
- Additional network requests as the number of clients increases.

Transport selection and computation sharing are separate architectural concerns.

Replacing polling with server-sent events or WebSockets would not automatically eliminate redundant estimation computation.

A future implementation could combine server-sent events with shared, periodically refreshed estimation results.

No caching or shared estimation computation is implemented in the MVP.

## 11. API Design

The backend exposes REST endpoints grouped by application responsibility.

### 11.1 Services

| Method | Endpoint | Purpose |
|---|---|---|
| GET | /api/services | List services |
| GET | /api/services/:id | Retrieve service details |
| POST | /api/services | Create service |
| PATCH | /api/services/:id | Modify service |

### 11.2 Tokens

| Method | Endpoint | Purpose |
|---|---|---|
| POST | /api/tokens | Generate token |
| GET | /api/tokens/:id | Retrieve private token information |
| POST | /api/tokens/:id/cancel | Cancel token |
| POST | /api/tokens/:id/start | Start service |
| POST | /api/tokens/:id/complete | Complete service |
| POST | /api/tokens/:id/no-show | Mark no-show |

### 11.3 Counters

| Method | Endpoint | Purpose |
|---|---|---|
| GET | /api/counters | List counters |
| GET | /api/counters/:name | Retrieve counter workspace |
| POST | /api/counters | Create counter |
| PATCH | /api/counters/:id | Modify counter |
| POST | /api/counters/:id/call-next | Allocate next compatible token |

### 11.4 Queue and Office

| Method | Endpoint | Purpose |
|---|---|---|
| GET | /api/queue | Retrieve queue statistics |
| GET | /api/queue/estimate/:serviceId | Estimate prospective token |
| GET | /api/queue/estimates | Retrieve batch service estimates |
| GET | /api/office | Retrieve office configuration |
| PATCH | /api/office | Modify office configuration |
| GET | /api/health | Application health check |

## 12. Security and Privacy

### 12.1 Anonymous Tracking

QueueFlow does not require citizen accounts or personal identity information.

Each token receives a private tracking credential generated from 32 cryptographically random bytes and encoded using base64url.

Only the SHA-256 hash of the credential is persisted.

### 12.2 Hashing Decision

Password-specific hashing algorithms are designed primarily to protect low-entropy, human-generated secrets against guessing attacks.

QueueFlow tracking credentials are high-entropy random values.

SHA-256 is sufficient for the intended credential model without introducing password-hashing overhead.

Credential verification uses timing-safe hash comparison.

### 12.3 Tracking Authorization

Private token retrieval and cancellation require the corresponding Bearer credential.

Authorization is scoped to the requested token.

The private tracking link contains the credential in its URL fragment rather than its query string.

URL fragments are not included in the initial HTTP navigation request, reducing accidental credential exposure through server access logs.

Browser local storage supports recovery on the same device.

This is not protection against malicious scripts executing within the application origin. Possession of the tracking credential grants access to the corresponding citizen operations.

### 12.4 Administrative Access

Administrator and operator endpoints are intentionally unauthenticated.

Citizen tracking credentials are not used for operator authorization because these represent different responsibilities.

The application is restricted to a controlled local demonstration environment and must not be exposed publicly without appropriate authentication and authorization.

## 13. Validation and Error Handling

Incoming payloads are validated using Zod.

Mongoose provides persistence-level validation and database constraints.

The backend uses consistent HTTP responses for common failure categories.

| Status | Meaning |
|---|---|
| 400 | Invalid request |
| 401 | Missing or invalid authentication credentials |
| 404 | Resource not found |
| 409 | Conflicting operation or uniqueness violation |
| 429 | Rate limit exceeded |
| 500 | Unexpected server error |
| 503 | Required application state or resource unavailable |

Token generation is rate-limited to reduce excessive requests.

The frontend maintains loading, error, empty and stale-data states.

Request guards and cancellation mechanisms reduce overlapping requests and obsolete response handling.

## 14. Consistency Boundaries

The implementation provides atomic guarantees for individual token updates and database-enforced uniqueness constraints.

It does not provide transactional consistency across all collections.

### 14.1 Counter Configuration

Counter deactivation and capability changes are rejected when an active token is detected.

However, occupancy verification and counter configuration updates are separate operations.

A concurrent allocation may occur between these operations.

Therefore, the intended occupied-counter configuration restriction is enforced during normal sequential operations but is not guaranteed under every concurrent interleaving.

### 14.2 Admission and Configuration

Service and counter availability checks are separate from token insertion.

Configuration changes may occur after validation but before insertion completes.

Office admission is additionally checked during atomic sequence allocation, but a token whose sequence was already allocated may still complete insertion after admission closes.

### 14.3 Design Boundary

Cross-collection transactions or an explicit coordination mechanism could strengthen these guarantees.

They were excluded to maintain implementation and deployment simplicity.

The database-enforced single-active-token-per-counter invariant remains independent of these configuration races.

## 15. Deployment Architecture

```mermaid
flowchart LR
    Browser[Browser]
    Browser -->|HTTP localhost:3000| App

    subgraph Docker Compose
        App[Application Container]
        Mongo[(MongoDB Container)]
        Volume[(Persistent Volume)]

        App --> Mongo
        Mongo --> Volume
    end
```

A multi-stage Docker build compiles the React frontend and installs production backend dependencies.

Express serves both the frontend and REST API from a single origin.

Docker Compose coordinates application and database startup using a MongoDB health check.

The application initializes database indexes and runs an idempotent seed operation during startup.

A named volume preserves database state across container restarts.

Published ports are bound to localhost to limit exposure of the unauthenticated demonstration environment.

## 16. Verification Strategy

The backend is verified through 99 passing automated tests.

| Test Category | Count |
|---|---:|
| Estimation unit tests | 35 |
| Concurrency and lifecycle tests | 10 |
| Queue API integration tests | 24 |
| Administration API integration tests | 30 |
| Total | 99 |

The estimation engine is tested independently of database and HTTP infrastructure.

Concurrency tests exercise simultaneous allocation, conflicting lifecycle transitions and database uniqueness constraints.

Integration tests verify API behaviour, validation, administrative restrictions and configuration-dependent estimation.

Integration suites use a separate test database and execute sequentially to prevent interference between shared fixtures.

Frontend verification includes linting, production compilation and manual workflow testing.

## 17. Known Limitations and Future Improvements

| Current Limitation | Potential Improvement |
|---|---|
| Unauthenticated operator and administrator endpoints | Role-based authentication and authorization |
| Cross-collection configuration races | Transactional or coordinated configuration updates |
| Repeated per-client estimation | Shared estimation computation |
| Polling latency and redundant requests | Server-sent events |
| Slow requests may be interrupted by subsequent counter polls | Improved request scheduling and retry handling |
| Static configured service durations | Historical duration analysis |
| Greedy compatible allocation | Constraint-aware resource scheduling |
| No physical arrival verification | Check-in mechanism |
| Single-office configuration | Multi-office isolation and management |

The selected architecture is appropriate for the defined MVP scope. Production deployment would require additional security, consistency, operational monitoring and scalability work.
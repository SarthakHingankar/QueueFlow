# QueueFlow — Requirements Specification

## 1. Problem Statement

Citizen service centres often require individuals to wait in physical queues without reliable information about waiting times, service availability or queue progress.

Managing these queues becomes increasingly difficult when multiple counters provide different but overlapping services. Fixed counter assignments can also lead to uneven workloads and inefficient resource utilization.

QueueFlow aims to address these problems through remote queue participation, service-aware counter allocation and dynamic waiting-time estimation.

## 2. Objectives

- Reduce unnecessary physical waiting.
- Provide citizens with visibility into queue progress and expected waiting times.
- Enable flexible allocation of citizens to compatible service counters.
- Simplify queue operations and administrative configuration.
- Maintain consistent token states during concurrent operations.

## 3. System Actors

| Actor | Responsibility |
|---|---|
| Citizen | Discover services, join queues, track progress and cancel tokens. |
| Counter operator | Call eligible citizens and manage service progression. |
| Administrator | Configure office operations, services and counter capabilities. |

## 4. Functional Requirements

### 4.1 Citizen Interface

| ID | Requirement |
|---|---|
| FR-01 | Citizens shall be able to browse active services and their availability. |
| FR-02 | Citizens shall receive estimated waiting times before joining a queue. |
| FR-03 | Citizens shall be able to generate unique queue tokens without creating an account. |
| FR-04 | Each token shall have private tracking credentials. |
| FR-05 | Citizens shall be able to track token status, estimated waiting time and the number of earlier waiting tokens requesting the same service. |
| FR-06 | The system shall communicate the assigned counter when a token is called. |
| FR-07 | Token information shall update automatically without manual page refresh. |
| FR-08 | Citizens shall be able to cancel waiting or called tokens. |
| FR-09 | Citizens shall be able to revisit tokens using saved browser information or private tracking links. |

### 4.2 Counter Operations

| ID | Requirement |
|---|---|
| FR-10 | Each counter shall have an individual operational workspace. |
| FR-11 | Operators shall be able to call the earliest eligible waiting token. |
| FR-12 | Operators shall be able to start and complete service. |
| FR-13 | Operators shall be able to mark absent citizens as no-shows. |
| FR-14 | Operators shall be able to monitor elapsed arrival and service times. |
| FR-15 | Counter availability and current assignments shall update automatically. |

### 4.3 Administration

| ID | Requirement |
|---|---|
| FR-16 | Administrators shall be able to configure office information and token admission. |
| FR-17 | Administrators shall be able to create and modify services, including expected service durations. |
| FR-18 | Administrators shall be able to create counters and configure their supported services. |
| FR-19 | Administrators shall be able to activate or deactivate services and counters. |
| FR-20 | Administrators shall be able to view current queue and counter statistics. |

### 4.4 Waiting-Time Estimation

| ID | Requirement |
|---|---|
| FR-21 | Estimates shall account for current counter workloads, waiting tokens, service durations and counter capabilities. |
| FR-22 | Estimates shall account for multiple counters supporting overlapping services. |
| FR-23 | Estimates shall reflect changes in queue conditions and elapsed time. |
| FR-24 | The system shall indicate when an estimate cannot be provided due to unavailable compatible counters. |

## 5. Business Rules

- A counter may support multiple services, and a service may be supported by multiple counters.
- Waiting tokens shall remain unassigned until called by a compatible counter.
- Allocation shall follow first-in-first-out ordering among eligible waiting tokens.
- A token shall not be simultaneously assigned to multiple counters.
- A counter shall have at most one active token.
- Terminal tokens shall not return to active states.
- Service cancellation shall be permitted only before service begins.
- Closing token admission shall not interrupt existing queue operations.
- Deactivating a service shall prevent new admissions without deleting existing tokens.
- Configuration changes that deactivate an occupied counter or modify its service capabilities shall be rejected.
- Waiting-time estimates shall be treated as predictions rather than guaranteed service appointments.
- Earlier same-service token counts shall not be represented as global queue positions.

## 6. Token Lifecycle

| Current State | Permitted Next States |
|---|---|
| WAITING | CALLED, CANCELLED |
| CALLED | SERVING, CANCELLED, NO_SHOW |
| SERVING | COMPLETED |
| COMPLETED | None |
| CANCELLED | None |
| NO_SHOW | None |

COMPLETED, CANCELLED and NO_SHOW are terminal states.

## 7. Non-functional Requirements

| Category | Requirement |
|---|---|
| Usability | Provide a clear, responsive interface suitable for citizens and operators. |
| Correctness | Maintain valid token transitions and prevent conflicting active assignments. |
| Reliability | Handle invalid inputs, conflicting operations and temporary request failures gracefully. |
| Privacy | Protect citizen token tracking through private credentials without requiring personal information. |
| Performance | Provide responsive queue operations and estimation for the intended single-office environment. |
| Maintainability | Separate application responsibilities and minimize unnecessary complexity. |
| Testability | Support independent verification of estimation, allocation and lifecycle behaviour. |
| Deployability | Provide a reproducible local application setup. |

## 8. Scope and Constraints

QueueFlow is designed as a functional MVP for a hypothetical single-office citizen service centre operating in a controlled demonstration environment.

The following are outside the current scope:

- Multiple offices and inter-office coordination.
- Citizen accounts and identity verification.
- Administrator and operator authentication.
- Physical arrival verification.
- Appointment scheduling.
- SMS and email notifications.
- Historical analytics and predictive learning.
- Integration with actual government systems.
- Globally optimal resource scheduling.
- Production-grade security and operational infrastructure.

## 9. Acceptance Criteria

The MVP shall be considered functionally complete when:

- A citizen can discover a service, generate a token and track its progress.
- A compatible counter can process the token through its permitted lifecycle.
- Concurrent operations preserve token and counter assignment invariants.
- Waiting-time estimates respond to queue and counter conditions.
- Administrators can manage office, service and counter configurations.
- Invalid inputs and conflicting operations produce meaningful error responses.
- Core application behaviour can be verified through automated tests.
- The application can be deployed locally using documented setup instructions.

Known implementation limitations and architectural trade-offs are documented separately in the system design specification.
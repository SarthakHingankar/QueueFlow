# QueueFlow — Code0 Development Activity Log

## 1. Overview

Code0 was used through its Visual Studio Code extension during the development of QueueFlow, primarily for code review, correctness analysis and identifying potential edge cases.

Its recommendations were evaluated against the application's requirements, existing architecture, database guarantees and automated tests before being accepted or rejected.

Four development activities are documented below.

| Activity | Development Area | Purpose |
|---|---|---|
| 1 | Database design | Schema validation and data integrity |
| 2 | Concurrency | Atomic allocation and lifecycle correctness |
| 3 | Estimation algorithm | Algorithmic correctness and edge cases |
| 4 | Final application review | Pre-submission correctness and robustness |

## 2. Activity 1 — Database Schema and Index Review

### Objective

Review the database models before building the core queue operations, with particular attention to data integrity, token uniqueness and concurrent resource allocation.

### Code0 Contribution

Code0 reviewed the Service, Counter, Token and OfficeSettings models and raised considerations involving:

- Schema validation and service references.
- Unique indexes.
- Concurrent sequence generation.
- Partial unique indexes for active counter assignments.
- Tracking credential storage.
- Additional indexing and synchronization mechanisms.

### Independent Evaluation and Decisions

Database-enforced uniqueness constraints were retained for service codes, counter names, public token numbers and sequence numbers.

Atomic sequence increments were selected instead of application-level locking.

The partial unique index on active counter assignments was retained because application-level occupancy checks alone cannot prevent conflicting concurrent allocations.

Recommendations involving Redis, additional locking mechanisms and daily sequence resets were rejected because they introduced complexity without addressing the defined MVP requirements.

SHA-256 was retained for tracking credential storage because the credentials are cryptographically generated high-entropy random values rather than human-generated passwords.

Additional indexes were evaluated against actual query patterns rather than introduced speculatively.

### Verification

The database indexes, model initialization and seed behaviour were inspected.

Uniqueness constraints and active assignment restrictions were subsequently exercised through concurrency and integration tests.

### Outcome

Established a database model with explicit integrity constraints and a maintainable persistence strategy without introducing additional infrastructure.

## 3. Activity 2 — Concurrent Allocation and Lifecycle Review

### Objective

Identify race conditions in token allocation and lifecycle transitions when multiple requests operate on the same token or counter.

### Code0 Contribution

Code0 reviewed:

- Atomic token claiming.
- Counter occupancy checks.
- Partial unique indexes.
- Conditional lifecycle transitions.
- Timestamp handling.
- Sequence allocation.
- Cross-collection consistency.

### Independent Evaluation and Decisions

Atomic conditional updates were retained to ensure that token transitions occur only from permitted previous states.

The partial unique index was retained as the final database-level protection against multiple active assignments to the same counter.

The explicit counter occupancy check was also retained. Removing it would allow an occupied counter with no eligible waiting tokens to return an empty allocation result instead of the expected conflict response.

Database-generated lifecycle timestamps were identified as a useful improvement for timestamp consistency.

Sequence gaps caused by unsuccessful token insertion were accepted because the system requires unique ordering identifiers, not consecutive numbering without gaps.

The race between counter configuration changes and token allocation was acknowledged as a genuine limitation involving separate collection operations.

Additional distributed locking and transaction infrastructure were not introduced for the MVP.

### Verification

Ten automated concurrency and lifecycle tests were implemented and passed.

The tests exercise scenarios including:

- Multiple counters competing for the same token.
- Concurrent allocation requests on the same counter.
- Allocation competing with cancellation.
- Starting service competing with cancellation or no-show.
- Repeated terminal lifecycle operations.
- Database-level active assignment uniqueness.
- Allocation requests on occupied counters.

Expected outcomes were determined from the application's lifecycle rules rather than assuming every concurrent operation must produce exactly one successful request.

For example, calling a token followed by cancellation is valid because cancellation is permitted from the CALLED state.

### Outcome

Established independently tested concurrency guarantees for token allocation and lifecycle transitions while documenting the remaining cross-collection consistency limitations.

## 4. Activity 3 — Waiting-Time Estimation Algorithm Review

### Objective

Review the deterministic estimation engine for correctness, computational complexity and invalid-input handling.

### Code0 Contribution

Code0 examined the simulation logic and identified considerations involving:

- Waiting-token sequence ordering.
- Service duration validation.
- Lifecycle timestamp handling.
- Counter compatibility.
- Simulation edge cases.
- Potential caching and priority-queue optimizations.

### Independent Evaluation and Decisions

The existing service-specific FIFO queue approach was retained.

Strict sequence-order validation was added because the simulation relies on correctly ordered input to preserve compatible FIFO allocation.

Invalid service durations and lifecycle timestamps were explicitly evaluated and covered through tests.

The proposed use of caching and more complex counter-selection data structures was rejected for the current workload.

With a small number of counters and supported services, linear counter selection provides a simpler implementation while maintaining acceptable analytical complexity.

The algorithm's complexity was evaluated independently, including its assumptions regarding sorted input, queue-head advancement and map operations.

The greedy simulation was retained without claiming that it produces globally optimal resource allocation.

### Verification

Thirty-five deterministic estimation tests were implemented and passed.

These cover:

- Compatible FIFO allocation.
- Overlapping counter capabilities.
- Existing counter workloads.
- Called and serving token workload calculations.
- Empty queues and unavailable services.
- Invalid sequence ordering.
- Invalid service durations and timestamps.
- Boundary conditions.

Additional API integration tests verify that estimation results are correctly exposed through the application endpoints.

### Outcome

Improved estimation input validation and established explicit algorithmic assumptions, complexity bounds and deterministic test coverage.

## 5. Activity 4 — Final Pre-submission Application Review

### Objective

Review the completed application for correctness defects, security concerns and robustness issues before submission.

### Code0 Contribution

Code0 reviewed backend routes, database models, estimation services, automated tests and React frontend components.

Its findings included:

- Validation error reporting.
- Duplicate service code handling.
- Counter configuration race conditions.
- Cancellation of called tokens.
- Operator authorization.
- Estimation correctness.
- Polling and request cancellation behaviour.

### Independent Evaluation and Decisions

#### Finding 1: Cancelled tokens permanently occupy counters

Code0 classified retaining counterId and calledAt after cancellation as a critical defect.

This finding was rejected.

The counter occupancy query explicitly considers only CALLED and SERVING tokens. The partial unique index applies to the same active statuses.

A CANCELLED token therefore does not occupy its previously assigned counter, regardless of whether its historical counterId is retained.

Preserving historical assignment information is intentional and consistent with the token lifecycle.

Clearing the assignment or restricting cancellation to WAITING tokens would unnecessarily change established application behaviour.

#### Finding 2: Validation and duplicate service codes

Code0 recommended returning all validation errors rather than the first validation issue.

The existing behaviour was retained because returning a single actionable validation message is sufficient for the current interface.

Duplicate service codes are already protected by database uniqueness constraints, with duplicate-key errors mapped to HTTP 409.

No additional application-level uniqueness mechanism was required.

#### Finding 3: Counter configuration race

The identified race between counter configuration updates and token allocation was accepted as a valid concern.

Occupancy verification and configuration updates occur separately, allowing a concurrent allocation to intervene.

This limitation was already recognized during development and is documented in the system design.

#### Finding 4: Unauthenticated operator endpoints

The absence of operator authentication was acknowledged as an intentional limitation of the controlled local demonstration.

Code0's suggestion to reuse citizen tracking credentials for operator actions was rejected.

Citizen tracking authorization and operator authorization represent different responsibilities and should not share the same authorization mechanism.

#### Finding 5: Estimation correctness

The reviewed allocation order, counter compatibility rules and same-service waiting-token counts were consistent with the defined estimation model.

No demonstrated estimation defect justified changing the algorithm.

#### Finding 6: Slow-request polling behaviour

Code0 identified that repeated counter polling may abort an existing request before it completes.

This is a valid robustness concern when request duration consistently exceeds the polling interval.

The issue was documented as a known limitation rather than introducing an unverified last-minute change.

### Verification

The cancellation finding was evaluated against the actual occupancy query, partial unique index and existing concurrency tests.

Validation, uniqueness constraints and administrative restrictions were evaluated against the integration test suite.

Estimation findings were compared with the documented simulation assumptions and deterministic unit tests.

The slow-request polling concern was identified through code inspection and was not independently reproduced under controlled network throttling.

The completed backend test suite contains 99 passing tests.

### Outcome

The final review did not establish a critical defect requiring an implementation change.

Incorrect recommendations were rejected through technical reasoning, while valid consistency and robustness concerns were documented.

## 6. Overall Experience

Code0 was useful for generating review questions, identifying potential edge cases and challenging implementation assumptions.

Its recommendations were most valuable when evaluated alongside the actual source code and established application requirements.

Some findings were incorrect or proposed unnecessary complexity. In particular, the final cancellation review demonstrated how an AI-generated recommendation can misinterpret a database query and incorrectly classify valid behaviour as a critical defect.

The development workflow therefore emphasized independent verification rather than automatic acceptance of generated suggestions.

The final implementation decisions were based on application requirements, database guarantees, algorithmic reasoning and automated test results.

## 7. Verification Summary

| Test Suite | Passing Tests |
|---|---:|
| Queue estimation | 35 |
| Concurrency and lifecycle | 10 |
| Queue API integration | 24 |
| Administration API integration | 30 |
| Total | 99 |

The test results represent verification of the application implementation, not a claim that every test or feature was generated by Code0.

Detailed architectural decisions, complexity analysis and known limitations are documented in [System Design](system-design.md).
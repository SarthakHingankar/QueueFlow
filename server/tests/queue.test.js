import test from "node:test";
import assert from "node:assert/strict";

import {
    estimateQueue,
    getRemainingWorkload,
    EXPECTED_ARRIVAL_SECONDS,
    MIN_REMAINING_SERVICE_SECONDS
} from "../services/queue.js";

const NOW = Date.parse("2026-01-01T10:00:00Z");

const SERVICES = [
    { _id: "INC", defaultDuration: 600 },
    { _id: "DOM", defaultDuration: 720 },
    { _id: "CST", defaultDuration: 900 },
    { _id: "VER", defaultDuration: 480 },
    { _id: "INQ", defaultDuration: 180 },
    { _id: "GEN", defaultDuration: 300 }
];

// Reusable test fixtures

function waitingToken(sequenceNumber, serviceId) {
    return {
        _id: `Q${sequenceNumber}`,
        sequenceNumber,
        serviceId,
        status: "WAITING"
    };
}

function counter(id, supportedServices, isActive = true) {
    return {
        _id: id,
        supportedServices,
        isActive
    };
}

function secondsAgo(seconds) {
    return new Date(NOW - seconds * 1000);
}

function simulate(overrides = {}) {
    return estimateQueue({
        waitingTokens: [],
        counters: [],
        activeTokens: [],
        services: SERVICES,
        now: NOW,
        ...overrides
    });
}

function assertPrediction(
    predictions,
    tokenId,
    waitSeconds,
    counterId
) {
    assert.deepEqual(predictions.get(tokenId), {
        tokenId,
        estimatedWaitSeconds: waitSeconds,
        predictedCounterId: counterId
    });
}

// Basic scheduling and FIFO

test("T01: empty queue returns no predictions", () => {
    const predictions = simulate({
        counters: [counter("C1", ["INC"])]
    });

    assert.equal(predictions.size, 0);
});

test("T02: available counter serves immediately", () => {
    const predictions = simulate({
        waitingTokens: [waitingToken(1, "INC")],
        counters: [counter("C1", ["INC"])]
    });

    assertPrediction(predictions, "Q1", 0, "C1");
});

test("T03: single counter maintains FIFO", () => {
    const predictions = simulate({
        waitingTokens: [
            waitingToken(1, "INC"),
            waitingToken(2, "INC"),
            waitingToken(3, "INC")
        ],
        counters: [counter("C1", ["INC"])]
    });

    assertPrediction(predictions, "Q1", 0, "C1");
    assertPrediction(predictions, "Q2", 600, "C1");
    assertPrediction(predictions, "Q3", 1200, "C1");
});

test("T04: different service durations accumulate correctly", () => {
    const predictions = simulate({
        waitingTokens: [
            waitingToken(1, "INC"),
            waitingToken(2, "DOM"),
            waitingToken(3, "GEN")
        ],
        counters: [
            counter("C1", ["INC", "DOM", "GEN"])
        ]
    });

    assertPrediction(predictions, "Q1", 0, "C1");
    assertPrediction(predictions, "Q2", 600, "C1");
    assertPrediction(predictions, "Q3", 1320, "C1");
});

test("T05: counter skips incompatible earlier tokens", () => {
    const predictions = simulate({
        waitingTokens: [
            waitingToken(1, "CST"),
            waitingToken(2, "INC")
        ],
        counters: [counter("C1", ["INC"])]
    });

    assertPrediction(predictions, "Q1", null, null);
    assertPrediction(predictions, "Q2", 0, "C1");
});

test("T06: FIFO is maintained across compatible services", () => {
    const predictions = simulate({
        waitingTokens: [
            waitingToken(1, "DOM"),
            waitingToken(2, "INC"),
            waitingToken(3, "DOM")
        ],
        counters: [
            counter("C1", ["INC", "DOM"])
        ]
    });

    assertPrediction(predictions, "Q1", 0, "C1");
    assertPrediction(predictions, "Q2", 720, "C1");
    assertPrediction(predictions, "Q3", 1320, "C1");
});

// Multiple counters and unavailable services

test("T07: assignments distribute across available counters", () => {
    const predictions = simulate({
        waitingTokens: [
            waitingToken(1, "INC"),
            waitingToken(2, "INC"),
            waitingToken(3, "INC"),
            waitingToken(4, "INC")
        ],
        counters: [
            counter("C1", ["INC"]),
            counter("C2", ["INC"])
        ]
    });

    assertPrediction(predictions, "Q1", 0, "C1");
    assertPrediction(predictions, "Q2", 0, "C2");
    assertPrediction(predictions, "Q3", 600, "C1");
    assertPrediction(predictions, "Q4", 600, "C2");
});

test("T08: counter tie-breaking is deterministic", () => {
    const input = {
        waitingTokens: [waitingToken(1, "INC")],
        counters: [
            counter("C3", ["INC"]),
            counter("C2", ["INC"]),
            counter("C1", ["INC"])
        ]
    };

    const first = simulate(input);

    const second = simulate({
        ...input,
        counters: [...input.counters].reverse()
    });

    assertPrediction(first, "Q1", 0, "C1");
    assert.deepEqual(first, second);
});

test("T09: offline counters are excluded", () => {
    const predictions = simulate({
        waitingTokens: [waitingToken(1, "INC")],
        counters: [
            counter("C1", ["INC"], false),
            counter("C2", ["INC"])
        ]
    });

    assertPrediction(predictions, "Q1", 0, "C2");
});

test("T10: unsupported services return null predictions", () => {
    const predictions = simulate({
        waitingTokens: [
            waitingToken(1, "VER"),
            waitingToken(2, "CST")
        ],
        counters: [
            counter("C1", ["VER"], false),
            counter("C2", ["INC"])
        ]
    });

    assertPrediction(predictions, "Q1", null, null);
    assertPrediction(predictions, "Q2", null, null);

    assert.equal(predictions.size, 2);
});

// Existing counter workloads

test("T11: called token includes remaining arrival delay", () => {
    const activeToken = {
        status: "CALLED",
        calledAt: secondsAgo(20)
    };

    const remaining = getRemainingWorkload(
        activeToken,
        600,
        NOW
    );

    assert.equal(
        remaining,
        EXPECTED_ARRIVAL_SECONDS - 20 + 600
    );
});

test("T12: serving token uses remaining service duration", () => {
    const activeToken = {
        status: "SERVING",
        startedAt: secondsAgo(240)
    };

    const remaining = getRemainingWorkload(
        activeToken,
        600,
        NOW
    );

    assert.equal(remaining, 360);
});

test("T13: overdue service retains minimum workload", () => {
    const activeToken = {
        status: "SERVING",
        startedAt: secondsAgo(780)
    };

    const remaining = getRemainingWorkload(
        activeToken,
        600,
        NOW
    );

    assert.equal(
        remaining,
        MIN_REMAINING_SERVICE_SECONDS
    );
});

test("T14: overdue arrival retains full service duration", () => {
    const activeToken = {
        status: "CALLED",
        calledAt: secondsAgo(
            EXPECTED_ARRIVAL_SECONDS + 60
        )
    };

    const remaining = getRemainingWorkload(
        activeToken,
        600,
        NOW
    );

    assert.equal(remaining, 600);
});

// Combined realistic scenario

test("T15: realistic heterogeneous queue schedule", () => {
    const predictions = simulate({
        waitingTokens: [
            waitingToken(1, "INC"),
            waitingToken(2, "VER"),
            waitingToken(3, "CST"),
            waitingToken(4, "DOM"),
            waitingToken(5, "INC")
        ],

        counters: [
            counter("C1", ["INC", "DOM"]),
            counter("C2", ["INC", "DOM", "CST"]),
            counter("C3", ["VER"])
        ],

        activeTokens: [
            {
                counterId: "C1",
                serviceId: "INC",
                status: "SERVING",
                startedAt: secondsAgo(360)
            },
            {
                counterId: "C3",
                serviceId: "VER",
                status: "SERVING",
                startedAt: secondsAgo(300)
            }
        ]
    });

    assert.equal(predictions.size, 5);

    assertPrediction(predictions, "Q1", 0, "C2");
    assertPrediction(predictions, "Q2", 180, "C3");
    assertPrediction(predictions, "Q3", 600, "C2");
    assertPrediction(predictions, "Q4", 240, "C1");
    assertPrediction(predictions, "Q5", 960, "C1");
});

// Immutability and edge cases

test("T16: simulation does not mutate its inputs", () => {
    const input = {
        waitingTokens: [
            waitingToken(1, "INC"),
            waitingToken(2, "DOM")
        ],

        counters: [
            counter("C1", ["INC", "DOM"])
        ],

        activeTokens: [
            {
                counterId: "C1",
                serviceId: "INC",
                status: "SERVING",
                startedAt: secondsAgo(300)
            }
        ],

        services: structuredClone(SERVICES),
        now: NOW
    };

    const original = structuredClone(input);

    estimateQueue(input);

    assert.deepEqual(input, original);
});

test("T17: missing service duration throws an error", () => {
    assert.throws(
        () => simulate({
            waitingTokens: [
                waitingToken(1, "UNKNOWN")
            ],
            counters: [
                counter("C1", ["UNKNOWN"])
            ]
        }),
        /Invalid or missing duration/
    );
});

test("T18: existing tokens for inactive services are processed", () => {
    const predictions = simulate({
        services: [
            {
                _id: "INC",
                defaultDuration: 600,
                isActive: false
            }
        ],

        waitingTokens: [
            waitingToken(1, "INC"),
            waitingToken(2, "INC")
        ],

        counters: [
            counter("C1", ["INC"])
        ]
    });

    assertPrediction(predictions, "Q1", 0, "C1");
    assertPrediction(predictions, "Q2", 600, "C1");
});

// Code0 review and independent regression tests

test("T19: unsorted waiting tokens are rejected", () => {
    assert.throws(
        () => simulate({
            waitingTokens: [
                waitingToken(3, "INC"),
                waitingToken(1, "INC")
            ],
            counters: [counter("C1", ["INC"])]
        }),
        /ascending sequence number/
    );
});

test("T20: duplicate sequence numbers are rejected", () => {
    assert.throws(
        () => simulate({
            waitingTokens: [
                waitingToken(1, "INC"),
                waitingToken(1, "DOM")
            ],
            counters: [
                counter("C1", ["INC", "DOM"])
            ]
        }),
        /ascending sequence number/
    );
});

test("T21: invalid sequence numbers are rejected", () => {
    for (const sequence of [0, -1, 1.5, NaN, Infinity]) {
        assert.throws(
            () => simulate({
                waitingTokens: [
                    waitingToken(sequence, "INC")
                ],
                counters: [counter("C1", ["INC"])]
            }),
            /Invalid token sequence number/
        );
    }
});

test("T22: no compatible counter for any token", () => {
    const predictions = simulate({
        waitingTokens: [
            waitingToken(1, "INC"),
            waitingToken(2, "DOM")
        ],
        counters: [counter("C1", ["VER"])]
    });

    assertPrediction(predictions, "Q1", null, null);
    assertPrediction(predictions, "Q2", null, null);
});

test("T23: all counters offline", () => {
    const predictions = simulate({
        waitingTokens: [
            waitingToken(1, "INC")
        ],
        counters: [
            counter("C1", ["INC"], false),
            counter("C2", ["INC"], false)
        ]
    });

    assertPrediction(predictions, "Q1", null, null);
    assert.equal(predictions.size, 1);
});

test("T24: empty counter array", () => {
    const predictions = simulate({
        waitingTokens: [
            waitingToken(1, "INC")
        ]
    });

    assertPrediction(predictions, "Q1", null, null);
    assert.equal(predictions.size, 1);
});

test("T25: future calledAt retains full arrival delay", () => {
    const remaining = getRemainingWorkload(
        {
            status: "CALLED",
            calledAt: new Date(NOW + 30000)
        },
        600,
        NOW
    );

    assert.equal(
        remaining,
        EXPECTED_ARRIVAL_SECONDS + 600
    );
});

test("T26: future startedAt retains full service duration", () => {
    const remaining = getRemainingWorkload(
        {
            status: "SERVING",
            startedAt: new Date(NOW + 30000)
        },
        600,
        NOW
    );

    assert.equal(remaining, 600);
});

test("T27: default simulation timestamp is supported", () => {
    const predictions = estimateQueue({
        waitingTokens: [
            waitingToken(1, "INC")
        ],
        counters: [
            counter("C1", ["INC"])
        ],
        activeTokens: [
            {
                counterId: "C1",
                serviceId: "INC",
                status: "SERVING",
                startedAt: new Date()
            }
        ],
        services: SERVICES
    });

    const prediction = predictions.get("Q1");

    assert.equal(prediction.predictedCounterId, "C1");

    assert.ok(
        Number.isFinite(prediction.estimatedWaitSeconds)
    );

    assert.ok(
        prediction.estimatedWaitSeconds >=
        MIN_REMAINING_SERVICE_SECONDS
    );

    assert.ok(
        prediction.estimatedWaitSeconds <= 600
    );
});

test("T28: large sequence numbers remain correctly ordered", () => {
    const max = Number.MAX_SAFE_INTEGER;

    const predictions = simulate({
        waitingTokens: [
            waitingToken(max - 1, "INC"),
            waitingToken(max, "DOM")
        ],
        counters: [
            counter("C1", ["INC", "DOM"])
        ]
    });

    assertPrediction(
        predictions,
        `Q${max - 1}`,
        0,
        "C1"
    );

    assertPrediction(
        predictions,
        `Q${max}`,
        600,
        "C1"
    );
});

test("T29: unknown unsupported service returns null", () => {
    const predictions = simulate({
        waitingTokens: [
            waitingToken(1, "UNKNOWN")
        ],
        counters: [
            counter("C1", ["INC"])
        ]
    });

    assertPrediction(predictions, "Q1", null, null);
});

test("T30: invalid workload durations are rejected", () => {
    const activeToken = {
        status: "SERVING",
        startedAt: secondsAgo(100)
    };

    for (const duration of [
        0,
        -100,
        null,
        undefined,
        NaN,
        Infinity,
        1.5,
        "600"
    ]) {
        assert.throws(
            () => getRemainingWorkload(
                activeToken,
                duration,
                NOW
            ),
            /Invalid service duration/
        );
    }
});

test("T31: missing lifecycle timestamps are rejected", () => {
    assert.throws(
        () => getRemainingWorkload(
            {
                status: "CALLED",
                calledAt: null
            },
            600,
            NOW
        ),
        /Missing lifecycle timestamp/
    );

    assert.throws(
        () => getRemainingWorkload(
            {
                status: "SERVING"
            },
            600,
            NOW
        ),
        /Missing lifecycle timestamp/
    );
});

test("T32: malformed lifecycle timestamps are rejected", () => {
    assert.throws(
        () => getRemainingWorkload(
            {
                status: "SERVING",
                startedAt: "invalid-date"
            },
            600,
            NOW
        ),
        /Invalid lifecycle timestamp/
    );
});

test("T33: invalid simulation timestamp is rejected", () => {
    assert.throws(
        () => getRemainingWorkload(
            {
                status: "SERVING",
                startedAt: secondsAgo(100)
            },
            600,
            NaN
        ),
        /Invalid simulation timestamp/
    );
});

test("T34: sequence gaps are permitted", () => {
    const predictions = simulate({
        waitingTokens: [
            waitingToken(1, "INC"),
            waitingToken(10, "INC"),
            waitingToken(100, "INC")
        ],
        counters: [
            counter("C1", ["INC"])
        ]
    });

    assertPrediction(predictions, "Q1", 0, "C1");
    assertPrediction(predictions, "Q10", 600, "C1");
    assertPrediction(predictions, "Q100", 1200, "C1");
});

test("T35: unexpected active token status is rejected", () => {
    assert.throws(
        () => getRemainingWorkload(
            {
                status: "COMPLETED"
            },
            600,
            NOW
        ),
        /Unexpected active token status/
    );
});
import test, {
    before,
    beforeEach,
    after
} from "node:test";

import assert from "node:assert/strict";
import mongoose from "mongoose";

import {
    randomBytes,
    createHash
} from "node:crypto";

import Token from "../models/Token.js";
import Counter from "../models/Counter.js";
import Service from "../models/Service.js";
import OfficeSettings from "../models/OfficeSettings.js";

const TEST_DB_URI =
    "mongodb://127.0.0.1:27017/queueflow_test";

const API_URL =
    "http://127.0.0.1:3001/api";

const ACTIVE_STATUSES = [
    "CALLED",
    "SERVING"
];

let service;
let counter1;
let counter2;
let sequenceNumber;

// --------------------------------------------------
// HTTP helpers
// --------------------------------------------------

async function request(path, options = {}) {
    const response = await fetch(
        `${API_URL}${path}`,
        {
            ...options,
            headers: {
                "Content-Type": "application/json",
                ...options.headers
            }
        }
    );

    return {
        status: response.status,
        body: await response.json()
    };
}

async function callNext(counterId) {
    return request(
        `/counters/${counterId}/call-next`,
        {
            method: "POST"
        }
    );
}

async function transition(tokenId, action) {
    return request(
        `/tokens/${tokenId}/${action}`,
        {
            method: "POST"
        }
    );
}

async function cancel(tokenId, trackingKey) {
    return request(
        `/tokens/${tokenId}/cancel`,
        {
            method: "POST",
            headers: {
                Authorization: `Bearer ${trackingKey}`
            }
        }
    );
}

// --------------------------------------------------
// Test fixtures
// --------------------------------------------------

async function createWaitingToken() {
    sequenceNumber += 1;

    const trackingKey = randomBytes(32)
        .toString("base64url");

    const trackingKeyHash = createHash("sha256")
        .update(trackingKey)
        .digest("hex");

    const token = await Token.create({
        tokenNumber:
            `Q-${String(sequenceNumber).padStart(6, "0")}`,

        sequenceNumber,
        trackingKeyHash,

        serviceId: service._id,
        status: "WAITING"
    });

    await OfficeSettings.updateOne(
        { _id: "office" },
        {
            $set: {
                lastTokenSequence: sequenceNumber
            }
        }
    );

    return {
        token,
        trackingKey
    };
}

async function createCalledToken() {
    const fixture = await createWaitingToken();

    const result = await callNext(counter1._id);

    assert.equal(result.status, 200);

    assert.ok(result.body.token);

    assert.equal(
        String(result.body.token._id),
        String(fixture.token._id)
    );

    return fixture;
}

function assertOneSuccessOneConflict(results) {
    const statuses = results
        .map((result) => result.status)
        .sort((a, b) => a - b);

    assert.deepEqual(
        statuses,
        [200, 409]
    );
}

// --------------------------------------------------
// Database invariants
// --------------------------------------------------

async function assertDatabaseInvariants() {
    const activeTokens = await Token.find({
        status: {
            $in: ACTIVE_STATUSES
        }
    }).lean();

    const counters = await Counter.find().lean();

    const counterMap = new Map(
        counters.map((counter) => [
            String(counter._id),
            counter
        ])
    );

    const occupiedCounters = new Set();

    for (const token of activeTokens) {
        assert.ok(
            token.counterId,
            "Active token must have an assigned counter"
        );

        const counterId = String(token.counterId);

        assert.equal(
            occupiedCounters.has(counterId),
            false,
            "Counter cannot have multiple active tokens"
        );

        occupiedCounters.add(counterId);

        const counter = counterMap.get(counterId);

        assert.ok(
            counter,
            "Assigned counter must exist"
        );

        assert.ok(
            counter.supportedServices.some(
                (serviceId) =>
                    String(serviceId) ===
                    String(token.serviceId)
            ),
            "Counter must support the assigned service"
        );

        assert.ok(
            token.calledAt,
            "Active token must have calledAt"
        );

        if (token.status === "SERVING") {
            assert.ok(
                token.startedAt,
                "Serving token must have startedAt"
            );
        }
    }
}

// --------------------------------------------------
// Setup and teardown
// --------------------------------------------------

before(async () => {
    await mongoose.connect(TEST_DB_URI);

    assert.equal(
        mongoose.connection.name,
        "queueflow_test",
        "Tests must use the isolated test database"
    );

    await Promise.all([
        Token.init(),
        Counter.init(),
        Service.init(),
        OfficeSettings.init()
    ]);

    const health = await request("/health");

    assert.equal(
        health.status,
        200,
        "Test backend must be running on port 3001"
    );
});

beforeEach(async () => {
    await Promise.all([
        Token.deleteMany({}),
        Counter.deleteMany({}),
        Service.deleteMany({}),
        OfficeSettings.deleteMany({})
    ]);

    sequenceNumber = 0;

    service = await Service.create({
        name: "Test Service",
        code: "TEST",
        defaultDuration: 300,
        isActive: true
    });

    counter1 = await Counter.create({
        name: "Counter 1",
        supportedServices: [
            service._id
        ],
        isActive: true
    });

    counter2 = await Counter.create({
        name: "Counter 2",
        supportedServices: [
            service._id
        ],
        isActive: true
    });

    await OfficeSettings.create({
        _id: "office",
        officeName: "Test Citizen Service Centre",
        acceptingTokens: true,
        lastTokenSequence: 0
    });
});

after(async () => {
    await mongoose.disconnect();
});

// --------------------------------------------------
// T01: Two counters compete for one waiting token
// --------------------------------------------------

test(
    "T01: two counters cannot claim the same token",
    async () => {
        const { token } = await createWaitingToken();

        const results = await Promise.all([
            callNext(counter1._id),
            callNext(counter2._id)
        ]);

        assert.equal(results[0].status, 200);
        assert.equal(results[1].status, 200);

        const successfulClaims = results.filter(
            (result) => result.body.token != null
        );

        assert.equal(
            successfulClaims.length,
            1
        );

        const storedToken = await Token.findById(
            token._id
        ).lean();

        assert.equal(
            storedToken.status,
            "CALLED"
        );

        assert.ok(storedToken.counterId);
        assert.ok(storedToken.calledAt);

        assert.equal(
            String(storedToken.counterId),
            String(
                successfulClaims[0].body.token.counterId
            )
        );

        await assertDatabaseInvariants();
    }
);

// --------------------------------------------------
// T02: One counter receives concurrent call requests
// --------------------------------------------------

test(
    "T02: one counter cannot claim two active tokens",
    async () => {
        const first = await createWaitingToken();
        await createWaitingToken();

        const results = await Promise.all([
            callNext(counter1._id),
            callNext(counter1._id)
        ]);

        assertOneSuccessOneConflict(results);

        const activeTokens = await Token.find({
            counterId: counter1._id,
            status: {
                $in: ACTIVE_STATUSES
            }
        }).lean();

        assert.equal(activeTokens.length, 1);

        assert.equal(
            String(activeTokens[0]._id),
            String(first.token._id)
        );

        const waitingCount =
            await Token.countDocuments({
                status: "WAITING"
            });

        assert.equal(waitingCount, 1);

        await assertDatabaseInvariants();
    }
);

// --------------------------------------------------
// T03: Concurrent allocation and cancellation
// --------------------------------------------------

test(
    "T03: concurrent allocation and cancellation preserve valid state",
    async () => {
        const { token, trackingKey } =
            await createWaitingToken();

        const [allocation, cancellation] =
            await Promise.all([
                callNext(counter1._id),

                cancel(
                    token._id,
                    trackingKey
                )
            ]);

        assert.equal(allocation.status, 200);
        assert.equal(cancellation.status, 200);

        const storedToken = await Token.findById(
            token._id
        ).lean();

        assert.equal(
            storedToken.status,
            "CANCELLED"
        );

        assert.ok(storedToken.cancelledAt);

        if (allocation.body.token) {
            assert.equal(
                String(storedToken.counterId),
                String(counter1._id)
            );

            assert.ok(storedToken.calledAt);
        } else {
            assert.equal(storedToken.counterId, null);
            assert.equal(storedToken.calledAt, null);
        }

        assert.equal(storedToken.startedAt, null);
        assert.equal(storedToken.completedAt, null);
        assert.equal(storedToken.noShowAt, null);

        await assertDatabaseInvariants();
    }
);

// --------------------------------------------------
// T04: Concurrent service start and cancellation
// --------------------------------------------------

test(
    "T04: start and cancellation cannot both succeed",
    async () => {
        const { token, trackingKey } =
            await createCalledToken();

        const results = await Promise.all([
            transition(token._id, "start"),

            cancel(
                token._id,
                trackingKey
            )
        ]);

        assertOneSuccessOneConflict(results);

        const storedToken = await Token.findById(
            token._id
        ).lean();

        if (results[0].status === 200) {
            assert.equal(
                storedToken.status,
                "SERVING"
            );

            assert.ok(storedToken.startedAt);

            assert.equal(
                storedToken.cancelledAt,
                null
            );
        } else {
            assert.equal(
                storedToken.status,
                "CANCELLED"
            );

            assert.ok(storedToken.cancelledAt);

            assert.equal(
                storedToken.startedAt,
                null
            );
        }

        await assertDatabaseInvariants();
    }
);

// --------------------------------------------------
// T05: Concurrent no-show and cancellation
// --------------------------------------------------

test(
    "T05: no-show and cancellation cannot both succeed",
    async () => {
        const { token, trackingKey } =
            await createCalledToken();

        const results = await Promise.all([
            transition(token._id, "no-show"),

            cancel(
                token._id,
                trackingKey
            )
        ]);

        assertOneSuccessOneConflict(results);

        const storedToken = await Token.findById(
            token._id
        ).lean();

        if (results[0].status === 200) {
            assert.equal(
                storedToken.status,
                "NO_SHOW"
            );

            assert.ok(storedToken.noShowAt);

            assert.equal(
                storedToken.cancelledAt,
                null
            );
        } else {
            assert.equal(
                storedToken.status,
                "CANCELLED"
            );

            assert.ok(storedToken.cancelledAt);

            assert.equal(
                storedToken.noShowAt,
                null
            );
        }

        assert.equal(storedToken.startedAt, null);

        await assertDatabaseInvariants();
    }
);

// --------------------------------------------------
// T06: Concurrent service start and no-show
// --------------------------------------------------

test(
    "T06: start and no-show cannot both succeed",
    async () => {
        const { token } = await createCalledToken();

        const results = await Promise.all([
            transition(token._id, "start"),
            transition(token._id, "no-show")
        ]);

        assertOneSuccessOneConflict(results);

        const storedToken = await Token.findById(
            token._id
        ).lean();

        if (results[0].status === 200) {
            assert.equal(
                storedToken.status,
                "SERVING"
            );

            assert.ok(storedToken.startedAt);

            assert.equal(
                storedToken.noShowAt,
                null
            );
        } else {
            assert.equal(
                storedToken.status,
                "NO_SHOW"
            );

            assert.ok(storedToken.noShowAt);

            assert.equal(
                storedToken.startedAt,
                null
            );
        }

        await assertDatabaseInvariants();
    }
);

// --------------------------------------------------
// T07: Duplicate completion requests
// --------------------------------------------------

test(
    "T07: duplicate completion requests succeed only once",
    async () => {
        const { token } = await createCalledToken();

        const startResult = await transition(
            token._id,
            "start"
        );

        assert.equal(startResult.status, 200);

        const results = await Promise.all([
            transition(token._id, "complete"),
            transition(token._id, "complete")
        ]);

        assertOneSuccessOneConflict(results);

        const storedToken = await Token.findById(
            token._id
        ).lean();

        assert.equal(
            storedToken.status,
            "COMPLETED"
        );

        assert.ok(storedToken.calledAt);
        assert.ok(storedToken.startedAt);
        assert.ok(storedToken.completedAt);

        assert.equal(
            storedToken.cancelledAt,
            null
        );

        assert.equal(
            storedToken.noShowAt,
            null
        );

        const activeCount =
            await Token.countDocuments({
                counterId: counter1._id,
                status: {
                    $in: ACTIVE_STATUSES
                }
            });

        assert.equal(activeCount, 0);

        await assertDatabaseInvariants();
    }
);

// --------------------------------------------------
// T08: Duplicate cancellation requests
// --------------------------------------------------

test(
    "T08: duplicate cancellation requests succeed only once",
    async () => {
        const { token, trackingKey } =
            await createWaitingToken();

        const results = await Promise.all([
            cancel(token._id, trackingKey),
            cancel(token._id, trackingKey)
        ]);

        assertOneSuccessOneConflict(results);

        const storedToken = await Token.findById(
            token._id
        ).lean();

        assert.equal(
            storedToken.status,
            "CANCELLED"
        );

        assert.ok(storedToken.cancelledAt);

        assert.equal(storedToken.counterId, null);
        assert.equal(storedToken.calledAt, null);
        assert.equal(storedToken.startedAt, null);
        assert.equal(storedToken.completedAt, null);
        assert.equal(storedToken.noShowAt, null);

        await assertDatabaseInvariants();
    }
);

// --------------------------------------------------
// T09: Database-level active assignment protection
// --------------------------------------------------

test(
    "T09: partial unique index rejects duplicate active assignments",
    async () => {
        await createCalledToken();

        const { token: secondToken } =
            await createWaitingToken();

        await assert.rejects(
            async () => {
                await Token.updateOne(
                    {
                        _id: secondToken._id
                    },
                    {
                        $set: {
                            counterId: counter1._id,
                            status: "CALLED"
                        },

                        $currentDate: {
                            calledAt: true
                        }
                    },
                    {
                        runValidators: true
                    }
                );
            },

            (error) => {
                assert.equal(error.code, 11000);
                return true;
            }
        );

        const storedToken = await Token.findById(
            secondToken._id
        ).lean();

        assert.equal(
            storedToken.status,
            "WAITING"
        );

        assert.equal(storedToken.counterId, null);
        assert.equal(storedToken.calledAt, null);

        const activeCount =
            await Token.countDocuments({
                counterId: counter1._id,
                status: {
                    $in: ACTIVE_STATUSES
                }
            });

        assert.equal(activeCount, 1);

        await assertDatabaseInvariants();
    }
);

// --------------------------------------------------
// T10: Occupied counter with an empty waiting queue
// --------------------------------------------------

test(
    "T10: occupied counter rejects call-next even when queue is empty",
    async () => {
        const { token } = await createCalledToken();

        const waitingCount =
            await Token.countDocuments({
                status: "WAITING"
            });

        assert.equal(waitingCount, 0);

        const result = await callNext(
            counter1._id
        );

        assert.equal(result.status, 409);

        const storedToken = await Token.findById(
            token._id
        ).lean();

        assert.equal(
            storedToken.status,
            "CALLED"
        );

        assert.equal(
            String(storedToken.counterId),
            String(counter1._id)
        );

        await assertDatabaseInvariants();
    }
);
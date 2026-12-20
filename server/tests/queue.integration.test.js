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

let incomeService;
let verificationService;
let incomeCounter;
let verificationCounter;
let sequenceNumber;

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

async function createWaitingToken(serviceId) {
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
        serviceId,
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

async function estimate(serviceId) {
    return request(
        `/queue/estimate/${serviceId}`
    );
}

async function trackToken(token, trackingKey) {
    return request(`/tokens/${token._id}`, {
        headers: {
            Authorization: `Bearer ${trackingKey}`
        }
    });
}

before(async () => {
    await mongoose.connect(TEST_DB_URI);

    assert.equal(
        mongoose.connection.name,
        "queueflow_test"
    );

    await Promise.all([
        Token.init(),
        Counter.init(),
        Service.init(),
        OfficeSettings.init()
    ]);

    const health = await request("/health");

    assert.equal(health.status, 200);
});

beforeEach(async () => {
    await Promise.all([
        Token.deleteMany({}),
        Counter.deleteMany({}),
        Service.deleteMany({}),
        OfficeSettings.deleteMany({})
    ]);

    sequenceNumber = 0;

    incomeService = await Service.create({
        name: "Income Certificate Assistance",
        code: "INC",
        defaultDuration: 600,
        isActive: true
    });

    verificationService = await Service.create({
        name: "Document Verification",
        code: "VER",
        defaultDuration: 480,
        isActive: true
    });

    incomeCounter = await Counter.create({
        name: "Counter 1",
        supportedServices: [
            incomeService._id
        ],
        isActive: true
    });

    verificationCounter = await Counter.create({
        name: "Counter 2",
        supportedServices: [
            verificationService._id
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

// Queue overview

test("I01: empty queue overview", async () => {
    const { status, body } =
        await request("/queue");

    assert.equal(status, 200);
    assert.equal(body.totalWaiting, 0);
    assert.equal(body.totalCalled, 0);
    assert.equal(body.totalServing, 0);
    assert.equal(body.activeCounters, 2);
    assert.equal(body.availableCounters, 2);

    assert.equal(
        body.waitingByService.length,
        2
    );

    for (const service of body.waitingByService) {
        assert.equal(service.waitingCount, 0);
    }
});

// Pre-join estimation

test("I02: empty queue has zero estimated wait", async () => {
    const { status, body } =
        await estimate(incomeService._id);

    assert.equal(status, 200);
    assert.equal(body.available, true);
    assert.equal(body.estimatedWaitSeconds, 0);
    assert.equal(body.peopleAhead, 0);
    assert.equal(body.unavailableReason, null);
});

test("I03: waiting tokens accumulate service workloads", async () => {
    await createWaitingToken(incomeService._id);
    await createWaitingToken(incomeService._id);
    await createWaitingToken(incomeService._id);

    const { status, body } =
        await estimate(incomeService._id);

    assert.equal(status, 200);
    assert.equal(body.estimatedWaitSeconds, 1800);
    assert.equal(body.peopleAhead, 3);
});

test("I04: incompatible tokens do not block independent counters", async () => {
    await createWaitingToken(
        verificationService._id
    );

    await createWaitingToken(
        verificationService._id
    );

    await createWaitingToken(incomeService._id);

    const { status, body } =
        await estimate(incomeService._id);

    assert.equal(status, 200);
    assert.equal(body.estimatedWaitSeconds, 600);
    assert.equal(body.peopleAhead, 1);
});

test("I05: multiple compatible counters distribute workloads", async () => {
    await Counter.create({
        name: "Counter 3",
        supportedServices: [
            incomeService._id
        ],
        isActive: true
    });

    await createWaitingToken(incomeService._id);
    await createWaitingToken(incomeService._id);
    await createWaitingToken(incomeService._id);

    const { status, body } =
        await estimate(incomeService._id);

    assert.equal(status, 200);
    assert.equal(body.estimatedWaitSeconds, 600);
    assert.equal(body.peopleAhead, 3);
});

// Personal token estimation

test("I06: personal estimate includes earlier same-service tokens", async () => {
    await createWaitingToken(incomeService._id);

    await createWaitingToken(
        verificationService._id
    );

    const { token, trackingKey } =
        await createWaitingToken(incomeService._id);

    const { status, body } =
        await trackToken(token, trackingKey);

    assert.equal(status, 200);
    assert.equal(body.token.status, "WAITING");

    assert.equal(
        body.estimate.estimatedWaitSeconds,
        600
    );

    assert.equal(
        body.estimate.peopleAhead,
        1
    );

    assert.equal(
        "predictedCounterId" in body.estimate,
        false
    );

    assert.equal(
        "trackingKeyHash" in body.token,
        false
    );
});

test("I07: called tokens no longer receive waiting estimates", async () => {
    const { token, trackingKey } =
        await createWaitingToken(incomeService._id);

    const call = await request(
        `/counters/${incomeCounter._id}/call-next`,
        { method: "POST" }
    );

    assert.equal(call.status, 200);

    const { status, body } =
        await trackToken(token, trackingKey);

    assert.equal(status, 200);
    assert.equal(body.token.status, "CALLED");
    assert.equal(body.estimate, null);

    assert.equal(
        body.counter.name,
        "Counter 1"
    );
});

// Availability restrictions

test("I08: closed office prevents pre-join estimation", async () => {
    await OfficeSettings.updateOne(
        { _id: "office" },
        { $set: { acceptingTokens: false } }
    );

    const { status, body } =
        await estimate(incomeService._id);

    assert.equal(status, 200);
    assert.equal(body.available, false);
    assert.equal(body.estimatedWaitSeconds, null);

    assert.equal(
        body.unavailableReason,
        "Office is not accepting new tokens"
    );
});

test("I09: offline compatible counters prevent estimation", async () => {
    await Counter.updateOne(
        { _id: incomeCounter._id },
        { $set: { isActive: false } }
    );

    const { status, body } =
        await estimate(incomeService._id);

    assert.equal(status, 200);
    assert.equal(body.available, false);
    assert.equal(body.estimatedWaitSeconds, null);

    assert.equal(
        body.unavailableReason,
        "No active counters support this service"
    );
});

test("I10: inactive services reject pre-join estimates", async () => {
    await Service.updateOne(
        { _id: incomeService._id },
        { $set: { isActive: false } }
    );

    const { status } =
        await estimate(incomeService._id);

    assert.equal(status, 404);
});

// Validation and authorization

test("I11: invalid service ID returns HTTP 400", async () => {
    const { status } =
        await estimate("invalid-id");

    assert.equal(status, 400);
});

test("I12: nonexistent service returns HTTP 404", async () => {
    const nonexistentId =
        new mongoose.Types.ObjectId();

    const { status } =
        await estimate(nonexistentId);

    assert.equal(status, 404);
});

test("I13: unauthorized token access is rejected", async () => {
    const { token } =
        await createWaitingToken(incomeService._id);

    const invalidKey = randomBytes(32)
        .toString("base64url");

    const unauthorized =
        await trackToken(token, invalidKey);

    assert.equal(unauthorized.status, 404);

    const missingCredentials =
        await request(`/tokens/${token._id}`);

    assert.equal(
        missingCredentials.status,
        404
    );
});

// Database integrity

test("I14: estimation does not modify database state", async () => {
    const { token, trackingKey } =
        await createWaitingToken(incomeService._id);

    async function readDatabaseState() {
        const [
            tokens,
            counters,
            services,
            office
        ] = await Promise.all([
            Token.find()
                .select("+trackingKeyHash")
                .sort({ _id: 1 })
                .lean(),

            Counter.find()
                .sort({ _id: 1 })
                .lean(),

            Service.find()
                .sort({ _id: 1 })
                .lean(),

            OfficeSettings.findById("office")
                .lean()
        ]);

        return {
            tokens,
            counters,
            services,
            office
        };
    }

    const original =
        await readDatabaseState();

    const preJoin =
        await estimate(incomeService._id);

    const personal =
        await trackToken(token, trackingKey);

    const overview =
        await request("/queue");

    assert.equal(preJoin.status, 200);
    assert.equal(personal.status, 200);
    assert.equal(overview.status, 200);

    const current =
        await readDatabaseState();

    assert.deepEqual(current, original);
});

test("I15: existing inactive-service tokens retain estimates", async () => {
    await createWaitingToken(incomeService._id);

    const { token, trackingKey } =
        await createWaitingToken(incomeService._id);

    await Service.updateOne(
        { _id: incomeService._id },
        { $set: { isActive: false } }
    );

    const { status, body } =
        await trackToken(token, trackingKey);

    assert.equal(status, 200);
    assert.equal(body.token.status, "WAITING");

    assert.equal(
        body.estimate.estimatedWaitSeconds,
        600
    );

    assert.equal(
        body.estimate.peopleAhead,
        1
    );
});

// --------------------------------------------------
// Batch service estimation
// --------------------------------------------------

async function batchEstimate() {
    return request("/queue/estimates");
}

function findBatchService(body, serviceId) {
    const service = body.services.find(
        (item) =>
            String(item._id) === String(serviceId)
    );

    assert.ok(
        service,
        `Service ${serviceId} missing from batch response`
    );

    return service;
}

// --------------------------------------------------
// I16: Empty queue and service metadata
// --------------------------------------------------

test("I16: batch estimation returns all active services with zero wait", async () => {
    const { status, body } =
        await batchEstimate();

    assert.equal(status, 200);
    assert.ok(Array.isArray(body.services));
    assert.equal(body.services.length, 2);

    const income = findBatchService(
        body,
        incomeService._id
    );

    const verification = findBatchService(
        body,
        verificationService._id
    );

    assert.equal(
        income.name,
        incomeService.name
    );

    assert.equal(income.code, "INC");
    assert.equal(income.defaultDuration, 600);

    assert.equal(
        verification.name,
        verificationService.name
    );

    assert.equal(verification.code, "VER");
    assert.equal(verification.defaultDuration, 480);

    for (const service of body.services) {
        assert.equal(service.available, true);
        assert.equal(service.activeCounterCount, 1);
        assert.equal(service.estimatedWaitSeconds, 0);
        assert.equal(service.peopleAhead, 0);
        assert.equal(service.unavailableReason, null);

        assert.equal(
            typeof service.description,
            "string"
        );

        assert.equal(
            "predictedCounterId" in service,
            false
        );
    }
});

// --------------------------------------------------
// I17: Shared estimation timestamp
// --------------------------------------------------

test("I17: batch estimates share one snapshot timestamp", async () => {
    const { status, body } =
        await batchEstimate();

    assert.equal(status, 200);

    assert.equal(
        typeof body.estimatedAt,
        "string"
    );

    assert.ok(
        Number.isFinite(
            Date.parse(body.estimatedAt)
        )
    );

    for (const service of body.services) {
        assert.equal(
            service.estimatedAt,
            body.estimatedAt
        );
    }
});

// --------------------------------------------------
// I18: Existing waiting workloads
// --------------------------------------------------

test("I18: batch estimation accounts for existing waiting tokens", async () => {
    await createWaitingToken(incomeService._id);

    await createWaitingToken(
        verificationService._id
    );

    await createWaitingToken(incomeService._id);

    const { status, body } =
        await batchEstimate();

    assert.equal(status, 200);

    const income = findBatchService(
        body,
        incomeService._id
    );

    const verification = findBatchService(
        body,
        verificationService._id
    );

    assert.equal(income.available, true);
    assert.equal(income.estimatedWaitSeconds, 1200);
    assert.equal(income.peopleAhead, 2);

    assert.equal(verification.available, true);

    assert.equal(
        verification.estimatedWaitSeconds,
        480
    );

    assert.equal(
        verification.peopleAhead,
        1
    );
});

// --------------------------------------------------
// I19: Batch and individual estimate consistency
// --------------------------------------------------

test("I19: batch estimates match individual estimates under stable conditions", async () => {
    await createWaitingToken(incomeService._id);

    await createWaitingToken(
        verificationService._id
    );

    await createWaitingToken(incomeService._id);

    const batch = await batchEstimate();

    assert.equal(batch.status, 200);

    for (const service of batch.body.services) {
        const individual = await estimate(
            service._id
        );

        assert.equal(individual.status, 200);

        assert.equal(
            service.available,
            individual.body.available
        );

        assert.equal(
            service.estimatedWaitSeconds,
            individual.body.estimatedWaitSeconds
        );

        assert.equal(
            service.peopleAhead,
            individual.body.peopleAhead
        );

        assert.equal(
            service.unavailableReason,
            individual.body.unavailableReason
        );
    }
});

// --------------------------------------------------
// I20: Office closure
// --------------------------------------------------

test("I20: closed office makes all batch services unavailable", async () => {
    await OfficeSettings.updateOne(
        { _id: "office" },
        {
            $set: {
                acceptingTokens: false
            }
        }
    );

    const { status, body } =
        await batchEstimate();

    assert.equal(status, 200);
    assert.equal(body.services.length, 2);

    for (const service of body.services) {
        assert.equal(service.available, false);
        assert.equal(service.estimatedWaitSeconds, null);
        assert.equal(service.peopleAhead, null);
        assert.equal(service.activeCounterCount, 1);

        assert.equal(
            service.unavailableReason,
            "Office is not accepting new tokens"
        );

        assert.equal(
            service.estimatedAt,
            body.estimatedAt
        );
    }
});

// --------------------------------------------------
// I21: Offline compatible counters
// --------------------------------------------------

test("I21: offline counters affect only unsupported services", async () => {
    await Counter.updateOne(
        { _id: incomeCounter._id },
        {
            $set: {
                isActive: false
            }
        }
    );

    const { status, body } =
        await batchEstimate();

    assert.equal(status, 200);

    const income = findBatchService(
        body,
        incomeService._id
    );

    const verification = findBatchService(
        body,
        verificationService._id
    );

    assert.equal(income.available, false);
    assert.equal(income.activeCounterCount, 0);
    assert.equal(income.estimatedWaitSeconds, null);
    assert.equal(income.peopleAhead, null);

    assert.equal(
        income.unavailableReason,
        "No active counters support this service"
    );

    assert.equal(verification.available, true);
    assert.equal(verification.activeCounterCount, 1);

    assert.equal(
        verification.estimatedWaitSeconds,
        0
    );

    assert.equal(verification.peopleAhead, 0);

    assert.equal(
        verification.unavailableReason,
        null
    );
});

// --------------------------------------------------
// I22: Inactive service exclusion
// --------------------------------------------------

test("I22: inactive services are excluded from batch estimates", async () => {
    await Service.updateOne(
        { _id: incomeService._id },
        {
            $set: {
                isActive: false
            }
        }
    );

    const { status, body } =
        await batchEstimate();

    assert.equal(status, 200);
    assert.equal(body.services.length, 1);

    assert.equal(
        String(body.services[0]._id),
        String(verificationService._id)
    );

    const inactiveService = body.services.find(
        (service) =>
            String(service._id) ===
            String(incomeService._id)
    );

    assert.equal(inactiveService, undefined);
});

// --------------------------------------------------
// I23: Database integrity
// --------------------------------------------------

test("I23: batch estimation does not modify database state", async () => {
    await createWaitingToken(incomeService._id);

    await createWaitingToken(
        verificationService._id
    );

    async function readDatabaseState() {
        const [
            tokens,
            counters,
            services,
            office
        ] = await Promise.all([
            Token.find()
                .select("+trackingKeyHash")
                .sort({ _id: 1 })
                .lean(),

            Counter.find()
                .sort({ _id: 1 })
                .lean(),

            Service.find()
                .sort({ _id: 1 })
                .lean(),

            OfficeSettings.findById("office")
                .lean()
        ]);

        return {
            tokens,
            counters,
            services,
            office
        };
    }

    const original =
        await readDatabaseState();

    const first = await batchEstimate();
    const second = await batchEstimate();

    assert.equal(first.status, 200);
    assert.equal(second.status, 200);

    const current =
        await readDatabaseState();

    assert.deepEqual(current, original);

    assert.equal(current.tokens.length, 2);

    assert.equal(
        current.office.lastTokenSequence,
        2
    );
});

// --------------------------------------------------
// I24: Independent hypothetical simulations
// --------------------------------------------------

test("I24: batch estimates remain independent with overlapping counter capabilities", async () => {
    // Configure one active counter to support
    // both services.

    await Counter.updateOne(
        { _id: incomeCounter._id },
        {
            $set: {
                supportedServices: [
                    incomeService._id,
                    verificationService._id
                ]
            }
        }
    );

    await Counter.updateOne(
        { _id: verificationCounter._id },
        {
            $set: {
                isActive: false
            }
        }
    );

    // Both hypothetical tokens should receive
    // zero wait when the shared counter is idle.
    // They must not compete with each other.

    const emptyBatch =
        await batchEstimate();

    assert.equal(emptyBatch.status, 200);

    for (const service of emptyBatch.body.services) {
        assert.equal(service.available, true);
        assert.equal(service.activeCounterCount, 1);
        assert.equal(service.estimatedWaitSeconds, 0);
        assert.equal(service.peopleAhead, 0);
    }

    // Existing workloads:
    // Income:       600 seconds
    // Verification: 480 seconds
    // Total:       1080 seconds

    await createWaitingToken(incomeService._id);

    await createWaitingToken(
        verificationService._id
    );

    const loadedBatch =
        await batchEstimate();

    assert.equal(loadedBatch.status, 200);

    const income = findBatchService(
        loadedBatch.body,
        incomeService._id
    );

    const verification = findBatchService(
        loadedBatch.body,
        verificationService._id
    );

    assert.equal(income.available, true);
    assert.equal(verification.available, true);

    assert.equal(
        income.estimatedWaitSeconds,
        1080
    );

    assert.equal(
        verification.estimatedWaitSeconds,
        1080
    );

    assert.equal(income.peopleAhead, 1);
    assert.equal(verification.peopleAhead, 1);

    assert.equal(
        await Token.countDocuments(),
        2
    );
});
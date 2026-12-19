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

import Token from "./models/Token.js";
import Counter from "./models/Counter.js";
import Service from "./models/Service.js";
import OfficeSettings from "./models/OfficeSettings.js";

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
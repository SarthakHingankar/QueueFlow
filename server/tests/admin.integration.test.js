import {
    before,
    beforeEach,
    after,
    test
} from "node:test";

import assert from "node:assert/strict";
import mongoose from "mongoose";

import {
    randomBytes,
    createHash
} from "node:crypto";

import Service from "../models/Service.js";
import Counter from "../models/Counter.js";
import Token from "../models/Token.js";
import OfficeSettings from "../models/OfficeSettings.js";

const TEST_DB_URI =
    "mongodb://127.0.0.1:27017/queueflow_test";

const API_URL =
    "http://127.0.0.1:3001/api";

let serviceA;
let serviceB;
let counter;

async function request(
    path,
    method = "GET",
    body,
    trackingKey
) {
    const response = await fetch(
        `${API_URL}${path}`,
        {
            method,
            headers: {
                "Content-Type": "application/json",

                ...(trackingKey
                    ? {
                        Authorization:
                            `Bearer ${trackingKey}`
                    }
                    : {})
            },

            ...(body !== undefined
                ? { body: JSON.stringify(body) }
                : {})
        }
    );

    const data = await response.json();

    return {
        status: response.status,
        data
    };
}

async function createWaitingToken(
    serviceId = serviceA._id
) {
    const office = await OfficeSettings.findByIdAndUpdate(
        "office",
        { $inc: { lastTokenSequence: 1 } },
        { returnDocument: "after" }
    );

    const sequenceNumber = office.lastTokenSequence;

    const trackingKey =
        randomBytes(32).toString("base64url");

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

    return {
        token,
        trackingKey
    };
}

async function callNext() {
    return request(
        `/counters/${counter._id}/call-next`,
        "POST"
    );
}

function newService(overrides = {}) {
    return {
        name: "New Test Service",
        code: "NEW",
        description: "Created by integration tests",
        defaultDuration: 300,
        isActive: true,
        ...overrides
    };
}

function newCounter(overrides = {}) {
    return {
        name: "Counter 2",
        supportedServices: [
            String(serviceA._id)
        ],
        isActive: true,
        ...overrides
    };
}

before(async () => {
    await mongoose.connect(TEST_DB_URI);

    assert.equal(
        mongoose.connection.name,
        "queueflow_test",
        "Tests must use the isolated test database"
    );

    await Promise.all([
        Service.init(),
        Counter.init(),
        Token.init(),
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
    await Token.deleteMany({});
    await Counter.deleteMany({});
    await Service.deleteMany({});
    await OfficeSettings.deleteMany({});

    await OfficeSettings.create({
        _id: "office",
        officeName: "Test Office",
        acceptingTokens: true,
        lastTokenSequence: 0
    });

    serviceA = await Service.create({
        name: "Test Service A",
        code: "TSA",
        description: "First test service",
        defaultDuration: 600,
        isActive: true
    });

    serviceB = await Service.create({
        name: "Test Service B",
        code: "TSB",
        description: "Second test service",
        defaultDuration: 300,
        isActive: true
    });

    counter = await Counter.create({
        name: "Counter 1",
        supportedServices: [
            serviceA._id,
            serviceB._id
        ],
        isActive: true
    });
});

after(async () => {
    await mongoose.disconnect();
});

// --------------------------------------------------
// Office configuration
// --------------------------------------------------

test("A01: retrieve office configuration", async () => {
    const result = await request("/office");

    assert.equal(result.status, 200);

    assert.equal(
        result.data.office.officeName,
        "Test Office"
    );

    assert.equal(
        result.data.office.acceptingTokens,
        true
    );

    assert.equal(
        "lastTokenSequence" in result.data.office,
        false
    );
});

test("A02: update office name", async () => {
    const result = await request(
        "/office",
        "PATCH",
        {
            officeName: "Updated Office"
        }
    );

    assert.equal(result.status, 200);

    assert.equal(
        result.data.office.officeName,
        "Updated Office"
    );

    const office =
        await OfficeSettings.findById("office");

    assert.equal(
        office.officeName,
        "Updated Office"
    );

    assert.equal(office.acceptingTokens, true);
});

test("A03: closing office prevents new tokens", async () => {
    const update = await request(
        "/office",
        "PATCH",
        {
            acceptingTokens: false
        }
    );

    assert.equal(update.status, 200);

    const result = await request(
        "/tokens",
        "POST",
        {
            serviceId: String(serviceA._id)
        }
    );

    assert.equal(result.status, 409);

    assert.equal(
        await Token.countDocuments(),
        0
    );
});

test("A04: existing tokens can be processed while office is closed", async () => {
    const { token } = await createWaitingToken();

    const update = await request(
        "/office",
        "PATCH",
        {
            acceptingTokens: false
        }
    );

    assert.equal(update.status, 200);

    const called = await callNext();

    assert.equal(called.status, 200);

    assert.equal(
        called.data.token._id,
        String(token._id)
    );

    const started = await request(
        `/tokens/${token._id}/start`,
        "POST"
    );

    assert.equal(started.status, 200);

    const completed = await request(
        `/tokens/${token._id}/complete`,
        "POST"
    );

    assert.equal(completed.status, 200);

    const stored = await Token.findById(token._id);

    assert.equal(stored.status, "COMPLETED");
});

test("A05: reject invalid office configuration", async () => {
    const invalidBodies = [
        {},
        { officeName: "" },
        { officeName: "   " },
        { acceptingTokens: "false" },
        { unknownField: true }
    ];

    for (const body of invalidBodies) {
        const result = await request(
            "/office",
            "PATCH",
            body
        );

        assert.equal(result.status, 400);
    }

    const office =
        await OfficeSettings.findById("office");

    assert.equal(office.officeName, "Test Office");
    assert.equal(office.acceptingTokens, true);
});

test("A06: office API cannot modify token sequence", async () => {
    const result = await request(
        "/office",
        "PATCH",
        {
            lastTokenSequence: 999
        }
    );

    assert.equal(result.status, 400);

    const office =
        await OfficeSettings.findById("office");

    assert.equal(office.lastTokenSequence, 0);
});

// --------------------------------------------------
// Service management
// --------------------------------------------------

test("A07: create service successfully", async () => {
    const result = await request(
        "/services",
        "POST",
        newService()
    );

    assert.equal(result.status, 201);

    assert.equal(
        result.data.service.code,
        "NEW"
    );

    assert.equal(
        result.data.service.defaultDuration,
        300
    );

    assert.equal(
        result.data.service.available,
        false
    );

    const stored = await Service.findOne({
        code: "NEW"
    });

    assert.ok(stored);
    assert.equal(stored.isActive, true);
});

test("A08: normalize service code to uppercase", async () => {
    const result = await request(
        "/services",
        "POST",
        newService({
            code: "abc"
        })
    );

    assert.equal(result.status, 201);

    assert.equal(
        result.data.service.code,
        "ABC"
    );
});

test("A09: reject duplicate service code", async () => {
    const result = await request(
        "/services",
        "POST",
        newService({
            code: "tsa"
        })
    );

    assert.equal(result.status, 409);

    assert.equal(
        await Service.countDocuments(),
        2
    );
});

test("A10: reject invalid service creation payloads", async () => {
    const invalidBodies = [
        newService({ name: "" }),
        newService({ code: "A B" }),
        newService({ defaultDuration: 0 }),
        newService({ defaultDuration: -1 }),
        newService({ defaultDuration: 1.5 }),
        newService({ defaultDuration: 86401 }),
        newService({ defaultDuration: "300" }),
        newService({ isActive: "true" }),
        newService({ unknownField: true })
    ];

    for (const body of invalidBodies) {
        const result = await request(
            "/services",
            "POST",
            body
        );

        assert.equal(result.status, 400);
    }

    assert.equal(
        await Service.countDocuments(),
        2
    );
});

test("A11: update service name, description and duration", async () => {
    const result = await request(
        `/services/${serviceA._id}`,
        "PATCH",
        {
            name: "Updated Service",
            description: "Updated description",
            defaultDuration: 900
        }
    );

    assert.equal(result.status, 200);

    const stored =
        await Service.findById(serviceA._id);

    assert.equal(stored.name, "Updated Service");

    assert.equal(
        stored.description,
        "Updated description"
    );

    assert.equal(stored.defaultDuration, 900);
    assert.equal(stored.code, "TSA");
});

test("A12: service code cannot be changed", async () => {
    const result = await request(
        `/services/${serviceA._id}`,
        "PATCH",
        {
            code: "CHANGED"
        }
    );

    assert.equal(result.status, 400);

    const stored =
        await Service.findById(serviceA._id);

    assert.equal(stored.code, "TSA");
});

test("A13: inactive services excluded from citizen discovery", async () => {
    const update = await request(
        `/services/${serviceA._id}`,
        "PATCH",
        {
            isActive: false
        }
    );

    assert.equal(update.status, 200);

    const result = await request("/services");

    assert.equal(result.status, 200);

    assert.equal(
        result.data.services.length,
        1
    );

    assert.equal(
        result.data.services[0]._id,
        String(serviceB._id)
    );
});

test("A14: admin can retrieve inactive services", async () => {
    const update = await request(
        `/services/${serviceA._id}`,
        "PATCH",
        {
            isActive: false
        }
    );

    assert.equal(update.status, 200);

    const result = await request(
        "/services?includeInactive=true"
    );

    assert.equal(result.status, 200);

    assert.equal(
        result.data.services.length,
        2
    );

    const inactive = result.data.services.find(
        (service) =>
            service._id === String(serviceA._id)
    );

    assert.equal(inactive.isActive, false);
    assert.equal(inactive.available, false);
});

test("A15: deactivated service rejects new tokens but preserves existing ones", async () => {
    const { token } = await createWaitingToken();

    const update = await request(
        `/services/${serviceA._id}`,
        "PATCH",
        {
            isActive: false
        }
    );

    assert.equal(update.status, 200);

    const join = await request(
        "/tokens",
        "POST",
        {
            serviceId: String(serviceA._id)
        }
    );

    assert.ok(
        [404, 409].includes(join.status)
    );

    assert.equal(
        await Token.countDocuments(),
        1
    );

    const called = await callNext();

    assert.equal(called.status, 200);

    assert.equal(
        called.data.token._id,
        String(token._id)
    );
});

test("A16: reactivate a service", async () => {
    const deactivate = await request(
        `/services/${serviceA._id}`,
        "PATCH",
        {
            isActive: false
        }
    );

    assert.equal(deactivate.status, 200);

    const result = await request(
        `/services/${serviceA._id}`,
        "PATCH",
        {
            isActive: true
        }
    );

    assert.equal(result.status, 200);

    assert.equal(
        result.data.service.isActive,
        true
    );

    assert.equal(
        result.data.service.available,
        true
    );
});

test("A17: reject invalid and nonexistent service IDs", async () => {
    const invalid = await request(
        "/services/invalid-id",
        "PATCH",
        {
            name: "Updated"
        }
    );

    assert.equal(invalid.status, 400);

    const missingId =
        new mongoose.Types.ObjectId();

    const missing = await request(
        `/services/${missingId}`,
        "PATCH",
        {
            name: "Updated"
        }
    );

    assert.equal(missing.status, 404);
});

// --------------------------------------------------
// Counter management
// --------------------------------------------------

test("A18: create counter with valid supported services", async () => {
    const result = await request(
        "/counters",
        "POST",
        newCounter()
    );

    assert.equal(result.status, 201);

    assert.equal(
        result.data.counter.name,
        "Counter 2"
    );

    assert.equal(
        result.data.counter.status,
        "AVAILABLE"
    );

    const stored = await Counter.findOne({
        name: "Counter 2"
    });

    assert.ok(stored);

    assert.deepEqual(
        stored.supportedServices.map(String),
        [String(serviceA._id)]
    );

    const workspace = await request(
        "/counters/C2"
    );

    assert.equal(workspace.status, 200);
});

test("A19: reject duplicate counter name", async () => {
    const result = await request(
        "/counters",
        "POST",
        newCounter({
            name: "Counter 1"
        })
    );

    assert.equal(result.status, 409);

    assert.equal(
        await Counter.countDocuments(),
        1
    );
});

test("A20: reject invalid counter creation payloads", async () => {
    const id = String(serviceA._id);

    const invalidBodies = [
        newCounter({ name: "Desk A" }),
        newCounter({ name: "Counter 0" }),
        newCounter({ name: "Counter 02" }),
        newCounter({ supportedServices: [] }),
        newCounter({
            supportedServices: [id, id]
        }),
        newCounter({
            supportedServices: [
                id,
                id.toUpperCase()
            ]
        }),
        newCounter({
            supportedServices: ["invalid-id"]
        }),
        newCounter({ isActive: "true" }),
        newCounter({ unknownField: true })
    ];

    for (const body of invalidBodies) {
        const result = await request(
            "/counters",
            "POST",
            body
        );

        assert.equal(result.status, 400);
    }

    assert.equal(
        await Counter.countDocuments(),
        1
    );
});

test("A21: reject nonexistent supported service references", async () => {
    const missingId = String(
        new mongoose.Types.ObjectId()
    );

    const create = await request(
        "/counters",
        "POST",
        newCounter({
            supportedServices: [missingId]
        })
    );

    assert.equal(create.status, 400);

    const update = await request(
        `/counters/${counter._id}`,
        "PATCH",
        {
            supportedServices: [missingId]
        }
    );

    assert.equal(update.status, 400);

    const stored =
        await Counter.findById(counter._id);

    assert.equal(
        stored.supportedServices.length,
        2
    );
});

test("A22: update capabilities of available counter", async () => {
    const result = await request(
        `/counters/${counter._id}`,
        "PATCH",
        {
            supportedServices: [
                String(serviceB._id)
            ]
        }
    );

    assert.equal(result.status, 200);

    const stored =
        await Counter.findById(counter._id);

    assert.deepEqual(
        stored.supportedServices.map(String),
        [String(serviceB._id)]
    );

    const service = await request(
        `/services/${serviceA._id}`
    );

    assert.equal(service.status, 200);

    assert.equal(
        service.data.service.available,
        false
    );
});

test("A23: deactivate and reactivate an available counter", async () => {
    const offline = await request(
        `/counters/${counter._id}`,
        "PATCH",
        {
            isActive: false
        }
    );

    assert.equal(offline.status, 200);

    assert.equal(
        offline.data.counter.status,
        "OFFLINE"
    );

    const called = await callNext();

    assert.equal(called.status, 409);

    const online = await request(
        `/counters/${counter._id}`,
        "PATCH",
        {
            isActive: true
        }
    );

    assert.equal(online.status, 200);

    assert.equal(
        online.data.counter.status,
        "AVAILABLE"
    );
});

test("A24: cannot deactivate a counter with a CALLED token", async () => {
    const { token } = await createWaitingToken();

    const called = await callNext();

    assert.equal(called.status, 200);

    const result = await request(
        `/counters/${counter._id}`,
        "PATCH",
        {
            isActive: false
        }
    );

    assert.equal(result.status, 409);

    const storedCounter =
        await Counter.findById(counter._id);

    const storedToken =
        await Token.findById(token._id);

    assert.equal(storedCounter.isActive, true);
    assert.equal(storedToken.status, "CALLED");
});

test("A25: cannot reconfigure counter with a SERVING token", async () => {
    const { token } = await createWaitingToken();

    const called = await callNext();

    assert.equal(called.status, 200);

    const started = await request(
        `/tokens/${token._id}/start`,
        "POST"
    );

    assert.equal(started.status, 200);

    const result = await request(
        `/counters/${counter._id}`,
        "PATCH",
        {
            supportedServices: [
                String(serviceB._id)
            ]
        }
    );

    assert.equal(result.status, 409);

    const stored =
        await Counter.findById(counter._id);

    assert.equal(
        stored.supportedServices.length,
        2
    );
});

test("A26: counter can be reconfigured after completing service", async () => {
    const { token } = await createWaitingToken();

    const called = await callNext();

    assert.equal(called.status, 200);

    const started = await request(
        `/tokens/${token._id}/start`,
        "POST"
    );

    assert.equal(started.status, 200);

    const completed = await request(
        `/tokens/${token._id}/complete`,
        "POST"
    );

    assert.equal(completed.status, 200);

    const result = await request(
        `/counters/${counter._id}`,
        "PATCH",
        {
            supportedServices: [
                String(serviceB._id)
            ],
            isActive: false
        }
    );

    assert.equal(result.status, 200);

    assert.equal(
        result.data.counter.status,
        "OFFLINE"
    );

    assert.deepEqual(
        result.data.counter.supportedServices,
        [String(serviceB._id)]
    );
});

test("A27: reject invalid counter updates and identifiers", async () => {
    const invalidBodies = [
        {},
        { name: "Counter 9" },
        { supportedServices: [] },
        { isActive: "false" },
        { unknownField: true }
    ];

    for (const body of invalidBodies) {
        const result = await request(
            `/counters/${counter._id}`,
            "PATCH",
            body
        );

        assert.equal(result.status, 400);
    }

    const invalid = await request(
        "/counters/invalid-id",
        "PATCH",
        {
            isActive: false
        }
    );

    assert.equal(invalid.status, 400);

    const missingId =
        new mongoose.Types.ObjectId();

    const missing = await request(
        `/counters/${missingId}`,
        "PATCH",
        {
            isActive: false
        }
    );

    assert.equal(missing.status, 404);
});

// --------------------------------------------------
// Integration with queue estimation
// --------------------------------------------------

test("A28: service duration updates affect queue estimates", async () => {
    await createWaitingToken();

    const initial = await request(
        `/queue/estimate/${serviceA._id}`
    );

    assert.equal(initial.status, 200);

    assert.equal(
        initial.data.estimatedWaitSeconds,
        600
    );

    const update = await request(
        `/services/${serviceA._id}`,
        "PATCH",
        {
            defaultDuration: 900
        }
    );

    assert.equal(update.status, 200);

    const updated = await request(
        `/queue/estimate/${serviceA._id}`
    );

    assert.equal(updated.status, 200);

    assert.equal(
        updated.data.estimatedWaitSeconds,
        900
    );
});

test("A29: existing token estimate becomes unavailable when last compatible counter goes offline", async () => {
    const {
        token,
        trackingKey
    } = await createWaitingToken();

    const initial = await request(
        `/tokens/${token._id}`,
        "GET",
        undefined,
        trackingKey
    );

    assert.equal(initial.status, 200);

    assert.equal(
        initial.data.estimate.estimatedWaitSeconds,
        0
    );

    const update = await request(
        `/counters/${counter._id}`,
        "PATCH",
        {
            isActive: false
        }
    );

    assert.equal(update.status, 200);

    const updated = await request(
        `/tokens/${token._id}`,
        "GET",
        undefined,
        trackingKey
    );

    assert.equal(updated.status, 200);

    assert.equal(
        updated.data.token.status,
        "WAITING"
    );

    assert.equal(
        updated.data.estimate.estimatedWaitSeconds,
        null
    );
});

test("A30: new counter reduces estimated waiting time", async () => {
    await createWaitingToken();
    await createWaitingToken();

    const initial = await request(
        `/queue/estimate/${serviceA._id}`
    );

    assert.equal(initial.status, 200);

    assert.equal(
        initial.data.estimatedWaitSeconds,
        1200
    );

    const created = await request(
        "/counters",
        "POST",
        newCounter()
    );

    assert.equal(created.status, 201);

    const updated = await request(
        `/queue/estimate/${serviceA._id}`
    );

    assert.equal(updated.status, 200);

    assert.equal(
        updated.data.estimatedWaitSeconds,
        600
    );

    assert.equal(
        await Token.countDocuments(),
        2
    );
});
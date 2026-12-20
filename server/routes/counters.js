import express from "express";
import mongoose from "mongoose";
import { z } from "zod";
import Service from "../models/Service.js";
import Counter from "../models/Counter.js";
import Token from "../models/Token.js";

const router = express.Router();

const ACTIVE_TOKEN_STATUSES = ["CALLED", "SERVING"];

function deriveCounterStatus(counter, activeToken) {
    if (!counter.isActive) {
        return "OFFLINE";
    }

    if (!activeToken) {
        return "AVAILABLE";
    }

    if (activeToken.status === "CALLED") {
        return "CALLING";
    }

    return "BUSY";
}

function formatCounter(counter, activeToken) {
    return {
        _id: counter._id,
        name: counter.name,
        supportedServices: counter.supportedServices,
        isActive: counter.isActive,
        status: deriveCounterStatus(counter, activeToken),
        activeToken: activeToken
            ? {
                _id: activeToken._id,
                tokenNumber: activeToken.tokenNumber,
                serviceId: activeToken.serviceId,
                status: activeToken.status,
                calledAt: activeToken.calledAt,
                startedAt: activeToken.startedAt
            }
            : null
    };
}

// GET /api/counters
router.get("/", async (req, res, next) => {
    try {
        const [counters, activeTokens] = await Promise.all([
            Counter.find().sort({ name: 1 }).lean(),

            Token.find({
                status: { $in: ACTIVE_TOKEN_STATUSES }
            })
                .select(
                    "tokenNumber serviceId counterId status calledAt startedAt"
                )
                .lean()
        ]);

        const activeTokenMap = new Map(
            activeTokens.map((token) => [
                String(token.counterId),
                token
            ])
        );

        res.json({
            counters: counters.map((counter) =>
                formatCounter(
                    counter,
                    activeTokenMap.get(String(counter._id))
                )
            )
        });
    } catch (error) {
        next(error);
    }
});

// POST /api/counters/:id/call-next
router.post("/:id/call-next", async (req, res, next) => {
    try {
        const { id } = req.params;

        if (!mongoose.isObjectIdOrHexString(id)) {
            return res.status(400).json({
                message: "Invalid counter ID"
            });
        }

        const counter = await Counter.findById(id).lean();

        if (!counter) {
            return res.status(404).json({
                message: "Counter not found"
            });
        }

        if (!counter.isActive) {
            return res.status(409).json({
                message: "Counter is offline"
            });
        }

        const occupied = await Token.exists({
            counterId: counter._id,
            status: { $in: ACTIVE_TOKEN_STATUSES }
        });

        if (occupied) {
            return res.status(409).json({
                message: "Counter already has an active token"
            });
        }

        // Atomically claim the earliest compatible waiting token.
        const token = await Token.findOneAndUpdate(
            {
                status: "WAITING",
                serviceId: {
                    $in: counter.supportedServices
                }
            },
            {
                $set: {
                    counterId: counter._id,
                    status: "CALLED",
                    calledAt: new Date()
                }
            },
            {
                sort: { sequenceNumber: 1 },
                returnDocument: "after",
                runValidators: true
            }
        );

        if (!token) {
            return res.json({
                message: "No compatible waiting tokens",
                token: null
            });
        }

        res.json({
            message: "Token called successfully",
            token: {
                _id: token._id,
                tokenNumber: token.tokenNumber,
                serviceId: token.serviceId,
                counterId: token.counterId,
                status: token.status,
                calledAt: token.calledAt
            }
        });
    } catch (error) {
        // The partial unique index prevents simultaneous
        // assignments of multiple active tokens to one counter.
        if (
            error.code === 11000 &&
            error.keyPattern?.counterId === 1
        ) {
            return res.status(409).json({
                message: "Counter already has an active token"
            });
        }

        next(error);
    }
});

router.get("/:name", async (req, res, next) => {
    try {
        const input = req.params.name.trim();

        const match = input.match(/^(?:C|Counter\s+)(\d+)$/i);

        if (!match) {
            return res.status(400).json({
                message: "Invalid counter ID. Enter an ID such as C1."
            });
        }

        const name = `Counter ${Number(match[1])}`;

        const counter = await Counter.findOne({ name })
            .populate("supportedServices", "name code defaultDuration")
            .lean();

        if (!counter) {
            return res.status(404).json({
                message: "Counter not found"
            });
        }

        const activeToken = await Token.findOne({
            counterId: counter._id,
            status: { $in: ACTIVE_TOKEN_STATUSES }
        })
            .select(
                "tokenNumber serviceId counterId status calledAt startedAt"
            )
            .populate("serviceId", "name code defaultDuration")
            .lean();

        res.json({
            counter: formatCounter(counter, activeToken)
        });
    } catch (error) {
        next(error);
    }
});

// --------------------------------------------------
// Counter administration
// --------------------------------------------------

const supportedServicesSchema = z.array(
    z.string()
        .regex(/^[a-fA-F0-9]{24}$/)
        .transform((id) => id.toLowerCase())
).min(1).refine(
    (ids) => new Set(ids).size === ids.length,
    { message: "Supported services must not contain duplicates" }
);

const createCounterSchema = z.strictObject({
    name: z.string()
        .trim()
        .regex(
            /^Counter [1-9]\d{0,5}$/,
            "Use a name such as Counter 6"
        ),

    supportedServices: supportedServicesSchema,

    isActive: z.boolean().default(true)
});

const updateCounterSchema = z.strictObject({
    supportedServices: supportedServicesSchema.optional(),
    isActive: z.boolean().optional()
}).refine(
    (data) => Object.keys(data).length > 0,
    { message: "At least one field is required" }
);

async function servicesExist(serviceIds) {
    const count = await Service.countDocuments({
        _id: { $in: serviceIds }
    });

    return count === serviceIds.length;
}

// POST /api/counters
router.post("/", async (req, res, next) => {
    try {
        const parsed = createCounterSchema.safeParse(req.body);

        if (!parsed.success) {
            return res.status(400).json({
                message: parsed.error.issues[0].message
            });
        }

        if (
            !(await servicesExist(
                parsed.data.supportedServices
            ))
        ) {
            return res.status(400).json({
                message: "One or more services do not exist"
            });
        }

        const counter = await Counter.create(parsed.data);

        res.status(201).json({
            counter: formatCounter(counter, null)
        });
    } catch (error) {
        next(error);
    }
});

// PATCH /api/counters/:id
router.patch("/:id", async (req, res, next) => {
    try {
        const { id } = req.params;

        if (!mongoose.isObjectIdOrHexString(id)) {
            return res.status(400).json({
                message: "Invalid counter ID"
            });
        }

        const parsed = updateCounterSchema.safeParse(req.body);

        if (!parsed.success) {
            return res.status(400).json({
                message: parsed.error.issues[0].message
            });
        }

        const counter = await Counter.findById(id).lean();

        if (!counter) {
            return res.status(404).json({
                message: "Counter not found"
            });
        }

        const changes = parsed.data;

        if (
            changes.supportedServices &&
            !(await servicesExist(changes.supportedServices))
        ) {
            return res.status(400).json({
                message: "One or more services do not exist"
            });
        }

        const activeToken = await Token.findOne({
            counterId: counter._id,
            status: { $in: ACTIVE_TOKEN_STATUSES }
        }).lean();

        const currentServices = counter.supportedServices
            .map(String)
            .sort();

        const capabilitiesChanged =
            changes.supportedServices !== undefined &&
            JSON.stringify(
                [...changes.supportedServices].sort()
            ) !== JSON.stringify(currentServices);

        const deactivating = changes.isActive === false;

        if (
            activeToken &&
            (capabilitiesChanged || deactivating)
        ) {
            return res.status(409).json({
                message:
                    "Cannot deactivate or reconfigure a counter with an active token"
            });
        }

        const updatedCounter =
            await Counter.findByIdAndUpdate(
                id,
                { $set: changes },
                {
                    returnDocument: "after",
                    runValidators: true
                }
            );

        if (!updatedCounter) {
            return res.status(404).json({
                message: "Counter not found"
            });
        }

        res.json({
            counter: formatCounter(
                updatedCounter,
                activeToken
            )
        });
    } catch (error) {
        next(error);
    }
});

export default router;
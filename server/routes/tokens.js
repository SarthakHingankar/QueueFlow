import express from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { rateLimit } from "express-rate-limit";

import {
    randomBytes,
    createHash,
    timingSafeEqual
} from "node:crypto";

import Token from "../models/Token.js";
import Service from "../models/Service.js";
import OfficeSettings from "../models/OfficeSettings.js";
import Counter from "../models/Counter.js";

import {
    getAvailabilityContext,
    getServiceAvailability
} from "../services/availability.js";

import { getTokenEstimate } from "../services/queueData.js";

const router = express.Router();

// Request validation
const createTokenSchema = z.strictObject({
    serviceId: z.string().regex(
        /^[a-fA-F0-9]{24}$/,
        "Invalid service ID"
    )
});

// Limit excessive token creation attempts.
const joinLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
        message: "Too many token requests. Please try again later."
    }
});

// Prevent caching of private token responses.
router.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
});

// Hash a private tracking key.
function hashTrackingKey(key) {
    return createHash("sha256")
        .update(key)
        .digest("hex");
}

// Generate a human-readable token number.
function formatTokenNumber(sequenceNumber) {
    return `Q-${String(sequenceNumber).padStart(6, "0")}`;
}

// Explicitly control which token fields are exposed.
function formatToken(token) {
    return {
        _id: token._id,
        tokenNumber: token.tokenNumber,
        serviceId: token.serviceId,
        counterId: token.counterId,
        status: token.status,
        createdAt: token.createdAt,
        calledAt: token.calledAt,
        startedAt: token.startedAt,
        completedAt: token.completedAt,
        cancelledAt: token.cancelledAt,
        noShowAt: token.noShowAt
    };
}

// Authenticate access to an individual token.
async function authenticateToken(req, res, next) {
    try {
        const { id } = req.params;

        if (!mongoose.isObjectIdOrHexString(id)) {
            return res.status(400).json({
                message: "Invalid token ID"
            });
        }

        const authorization = req.get("Authorization") || "";

        const match = authorization.match(
            /^Bearer ([A-Za-z0-9_-]{43})$/i
        );

        if (!match) {
            return res.status(404).json({
                message: "Token not found or invalid tracking key"
            });
        }

        const trackingKey = match[1];

        const token = await Token.findById(id)
            .select("+trackingKeyHash");

        if (!token) {
            return res.status(404).json({
                message: "Token not found or invalid tracking key"
            });
        }

        const suppliedHash = Buffer.from(
            hashTrackingKey(trackingKey),
            "hex"
        );

        const storedHash = Buffer.from(
            token.trackingKeyHash,
            "hex"
        );

        const valid =
            suppliedHash.length === storedHash.length &&
            timingSafeEqual(suppliedHash, storedHash);

        if (!valid) {
            return res.status(404).json({
                message: "Token not found or invalid tracking key"
            });
        }

        req.token = token;

        next();
    } catch (error) {
        next(error);
    }
}

// POST /api/tokens
router.post("/", joinLimiter, async (req, res, next) => {
    try {
        const result = createTokenSchema.safeParse(req.body);

        if (!result.success) {
            return res.status(400).json({
                message: "Invalid token request",
                errors: result.error.issues.map((issue) => ({
                    field: issue.path.join("."),
                    message: issue.message
                }))
            });
        }

        const { serviceId } = result.data;

        const service = await Service.findById(serviceId).lean();

        if (!service) {
            return res.status(404).json({
                message: "Service not found"
            });
        }

        const context = await getAvailabilityContext();

        const availability = getServiceAvailability(
            service,
            context
        );

        if (!availability.available) {
            return res.status(409).json({
                message: availability.unavailableReason
            });
        }

        // Atomically allocate the next sequence number.
        const office = await OfficeSettings.findOneAndUpdate(
            {
                _id: "office",
                acceptingTokens: true,
                lastTokenSequence: {
                    $lt: Number.MAX_SAFE_INTEGER
                }
            },
            {
                $inc: { lastTokenSequence: 1 }
            },
            {
                returnDocument: "after"
            }
        );

        if (!office) {
            const currentOffice =
                await OfficeSettings.findById("office").lean();

            if (!currentOffice) {
                return res.status(503).json({
                    message: "Office configuration is missing"
                });
            }

            if (!currentOffice.acceptingTokens) {
                return res.status(409).json({
                    message: "Office is not accepting new tokens"
                });
            }

            return res.status(503).json({
                message: "Unable to allocate a token sequence"
            });
        }

        const sequenceNumber = office.lastTokenSequence;

        // Generate private tracking credentials.
        const trackingKey = randomBytes(32).toString("base64url");

        const trackingKeyHash = hashTrackingKey(trackingKey);

        // Persist the token.
        const token = await Token.create({
            tokenNumber: formatTokenNumber(sequenceNumber),
            sequenceNumber,
            trackingKeyHash,
            serviceId: service._id,
            status: "WAITING"
        });

        res.status(201).json({
            token: formatToken(token),
            trackingKey
        });
    } catch (error) {
        next(error);
    }
});

// GET /api/tokens/:id
router.get(
    "/:id",
    authenticateToken,
    async (req, res, next) => {
        try {
            const token = req.token;

            const [service, counter, estimate] =
                await Promise.all([
                    Service.findById(token.serviceId)
                        .select(
                            "name code description defaultDuration"
                        )
                        .lean(),

                    token.counterId
                        ? Counter.findById(token.counterId)
                            .select("name")
                            .lean()
                        : Promise.resolve(null),

                    token.status === "WAITING"
                        ? getTokenEstimate(token._id)
                        : Promise.resolve(null)
                ]);

            res.json({
                token: formatToken(token),
                service,
                counter,
                estimate
            });
        } catch (error) {
            next(error);
        }
    }
);

// POST /api/tokens/:id/cancel
router.post(
    "/:id/cancel",
    authenticateToken,
    async (req, res, next) => {
        try {
            const token = await Token.findOneAndUpdate(
                {
                    _id: req.token._id,
                    status: {
                        $in: ["WAITING", "CALLED"]
                    }
                },
                {
                    $set: {
                        status: "CANCELLED",
                        cancelledAt: new Date()
                    }
                },
                {
                    returnDocument: "after",
                    runValidators: true
                }
            );

            if (!token) {
                return res.status(409).json({
                    message: "Only waiting or called tokens can be cancelled"
                });
            }

            res.json({
                token: formatToken(token)
            });
        } catch (error) {
            next(error);
        }
    }
);

function transitionToken({
    from,
    to,
    timestampField
}) {
    return async (req, res, next) => {
        try {
            const { id } = req.params;

            if (!mongoose.isObjectIdOrHexString(id)) {
                return res.status(400).json({
                    message: "Invalid token ID"
                });
            }

            const token = await Token.findOneAndUpdate(
                {
                    _id: id,
                    status: from,
                    counterId: { $type: "objectId" }
                },
                {
                    $set: {
                        status: to,
                        [timestampField]: new Date()
                    }
                },
                {
                    returnDocument: "after",
                    runValidators: true
                }
            );

            if (!token) {
                const existing = await Token.findById(id)
                    .select("status counterId")
                    .lean();

                if (!existing) {
                    return res.status(404).json({
                        message: "Token not found"
                    });
                }

                return res.status(409).json({
                    message: `Cannot transition token from ${existing.status} to ${to}`,
                    currentStatus: existing.status,
                    requiredStatus: from
                });
            }

            res.json({
                token: formatToken(token)
            });
        } catch (error) {
            next(error);
        }
    };
}

// POST /api/tokens/:id/start
router.post(
    "/:id/start",
    transitionToken({
        from: "CALLED",
        to: "SERVING",
        timestampField: "startedAt"
    })
);

// POST /api/tokens/:id/complete
router.post(
    "/:id/complete",
    transitionToken({
        from: "SERVING",
        to: "COMPLETED",
        timestampField: "completedAt"
    })
);

// POST /api/tokens/:id/no-show
router.post(
    "/:id/no-show",
    transitionToken({
        from: "CALLED",
        to: "NO_SHOW",
        timestampField: "noShowAt"
    })
);

export default router;
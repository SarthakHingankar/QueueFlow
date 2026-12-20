import express from "express";
import mongoose from "mongoose";
import { z } from "zod";

import Service from "../models/Service.js";

import {
    getAvailabilityContext,
    getServiceAvailability
} from "../services/availability.js";

const router = express.Router();

const serviceFields = {
    name: z.string().trim().min(1).max(120),
    description: z.string().trim().max(500),
    defaultDuration: z.number().int().min(1).max(86400),
    isActive: z.boolean()
};

const createServiceSchema = z.strictObject({
    ...serviceFields,
    code: z.string()
        .trim()
        .min(1)
        .max(12)
        .regex(/^[a-zA-Z0-9]+$/)
        .transform((value) => value.toUpperCase()),
    description: serviceFields.description.default(""),
    isActive: serviceFields.isActive.default(true)
});

const updateServiceSchema = z.strictObject(
    serviceFields
).partial().refine(
    (data) => Object.keys(data).length > 0,
    { message: "At least one field is required" }
);

function formatService(service, context) {
    return {
        _id: service._id,
        name: service.name,
        code: service.code,
        description: service.description,
        defaultDuration: service.defaultDuration,
        isActive: service.isActive,
        ...getServiceAvailability(service, context)
    };
}

router.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
});

// GET /api/services
router.get("/", async (req, res, next) => {
    try {
        const includeInactive =
            req.query.includeInactive === "true";

        const filter = includeInactive
            ? {}
            : { isActive: true };

        const [services, context] = await Promise.all([
            Service.find(filter)
                .sort({ name: 1 })
                .lean(),

            getAvailabilityContext()
        ]);

        res.json({
            services: services.map((service) =>
                formatService(service, context)
            )
        });
    } catch (error) {
        next(error);
    }
});

// GET /api/services/:id
router.get("/:id", async (req, res, next) => {
    try {
        const { id } = req.params;

        if (!mongoose.isObjectIdOrHexString(id)) {
            return res.status(400).json({
                message: "Invalid service ID"
            });
        }

        const service = await Service.findOne({
            _id: id,
            isActive: true
        }).lean();

        if (!service) {
            return res.status(404).json({
                message: "Service not found"
            });
        }

        const context = await getAvailabilityContext();

        res.json({
            service: formatService(service, context)
        });
    } catch (error) {
        next(error);
    }
});

// POST /api/services
router.post("/", async (req, res, next) => {
    try {
        const parsed = createServiceSchema.safeParse(req.body);

        if (!parsed.success) {
            return res.status(400).json({
                message: parsed.error.issues[0].message
            });
        }

        const context = await getAvailabilityContext();

        const service = await Service.create(parsed.data);

        res.status(201).json({
            service: formatService(service, context)
        });
    } catch (error) {
        next(error);
    }
});

// PATCH /api/services/:id
router.patch("/:id", async (req, res, next) => {
    try {
        const { id } = req.params;

        if (!mongoose.isObjectIdOrHexString(id)) {
            return res.status(400).json({
                message: "Invalid service ID"
            });
        }

        const parsed = updateServiceSchema.safeParse(req.body);

        if (!parsed.success) {
            return res.status(400).json({
                message: parsed.error.issues[0].message
            });
        }

        const context = await getAvailabilityContext();

        const service = await Service.findByIdAndUpdate(
            id,
            { $set: parsed.data },
            {
                returnDocument: "after",
                runValidators: true
            }
        );

        if (!service) {
            return res.status(404).json({
                message: "Service not found"
            });
        }

        res.json({
            service: formatService(service, context)
        });
    } catch (error) {
        next(error);
    }
});

export default router;
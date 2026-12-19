import express from "express";
import mongoose from "mongoose";

import Service from "../models/Service.js";

import {
    getAvailabilityContext,
    getServiceAvailability
} from "../availability.js";

const router = express.Router();

function formatService(service, context) {
    return {
        _id: service._id,
        name: service.name,
        code: service.code,
        description: service.description,
        defaultDuration: service.defaultDuration,
        ...getServiceAvailability(service, context)
    };
}

// GET /api/services
router.get("/", async (req, res, next) => {
    try {
        const [services, context] = await Promise.all([
            Service.find({ isActive: true })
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

export default router;
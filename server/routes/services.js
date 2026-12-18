import express from "express";
import mongoose from "mongoose";

import Service from "../models/Service.js";
import Counter from "../models/Counter.js";
import OfficeSettings from "../models/OfficeSettings.js";

const router = express.Router();

// Retrieve office settings and active counter capabilities.
async function getAvailabilityContext() {
    const [office, counters] = await Promise.all([
        OfficeSettings.findById("office").lean(),
        Counter.find({ isActive: true })
            .select("supportedServices")
            .lean()
    ]);

    if (!office) {
        const error = new Error("Office configuration is missing");
        error.status = 503;
        throw error;
    }

    const counterCounts = new Map();

    for (const counter of counters) {
        for (const serviceId of counter.supportedServices) {
            const id = String(serviceId);

            counterCounts.set(
                id,
                (counterCounts.get(id) ?? 0) + 1
            );
        }
    }

    return {
        acceptingTokens: office.acceptingTokens,
        counterCounts
    };
}

// Format the public service response.
function formatService(service, context) {
    const activeCounterCount =
        context.counterCounts.get(String(service._id)) ?? 0;

    const available =
        service.isActive &&
        context.acceptingTokens &&
        activeCounterCount > 0;

    let unavailableReason = null;

    if (!service.isActive) {
        unavailableReason = "Service is inactive";
    } else if (!context.acceptingTokens) {
        unavailableReason = "Office is not accepting new tokens";
    } else if (activeCounterCount === 0) {
        unavailableReason = "No active counters support this service";
    }

    return {
        _id: service._id,
        name: service.name,
        code: service.code,
        description: service.description,
        defaultDuration: service.defaultDuration,
        available,
        activeCounterCount,
        unavailableReason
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
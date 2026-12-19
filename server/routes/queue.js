import express from "express";
import mongoose from "mongoose";

import Service from "../models/Service.js";

import {
    getAvailabilityContext,
    getServiceAvailability
} from "../availability.js";

import {
    getQueueSnapshot,
    estimateNewToken
} from "../queueData.js";

const router = express.Router();

router.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
});

// Aggregate queue overview.
router.get("/", async (req, res, next) => {
    try {
        const snapshot = await getQueueSnapshot();

        const waitingByService = new Map();

        for (const token of snapshot.waitingTokens) {
            const serviceId = String(token.serviceId);

            waitingByService.set(
                serviceId,
                (waitingByService.get(serviceId) ?? 0) + 1
            );
        }

        const activeCounterIds = new Set(
            snapshot.counters.map(
                (counter) => String(counter._id)
            )
        );

        const occupiedCounterIds = new Set(
            snapshot.activeTokens
                .filter((token) =>
                    activeCounterIds.has(
                        String(token.counterId)
                    )
                )
                .map((token) => String(token.counterId))
        );

        res.json({
            totalWaiting: snapshot.waitingTokens.length,

            totalCalled: snapshot.activeTokens.filter(
                (token) => token.status === "CALLED"
            ).length,

            totalServing: snapshot.activeTokens.filter(
                (token) => token.status === "SERVING"
            ).length,

            activeCounters: snapshot.counters.length,

            availableCounters:
                snapshot.counters.length -
                occupiedCounterIds.size,

            waitingByService: snapshot.services.map(
                (service) => ({
                    serviceId: service._id,
                    waitingCount:
                        waitingByService.get(
                            String(service._id)
                        ) ?? 0
                })
            ),

            updatedAt:
                new Date(snapshot.now).toISOString()
        });
    } catch (error) {
        next(error);
    }
});

// Estimate waiting time before joining.
router.get(
    "/estimate/:serviceId",
    async (req, res, next) => {
        try {
            const { serviceId } = req.params;

            if (
                !mongoose.isObjectIdOrHexString(serviceId)
            ) {
                return res.status(400).json({
                    message: "Invalid service ID"
                });
            }

            const service = await Service.findById(
                serviceId
            ).lean();

            if (!service || !service.isActive) {
                return res.status(404).json({
                    message: "Service not found"
                });
            }

            const context =
                await getAvailabilityContext();

            const availability =
                getServiceAvailability(service, context);

            if (!availability.available) {
                return res.json({
                    serviceId: service._id,
                    available: false,
                    estimatedWaitSeconds: null,
                    peopleAhead: null,
                    unavailableReason:
                        availability.unavailableReason,
                    estimatedAt: new Date().toISOString()
                });
            }

            const estimate = await estimateNewToken(
                service._id
            );

            const available =
                estimate.estimatedWaitSeconds !== null;

            res.json({
                serviceId: service._id,
                available,
                ...estimate,
                unavailableReason: available
                    ? null
                    : "No active counters support this service"
            });
        } catch (error) {
            next(error);
        }
    }
);

export default router;
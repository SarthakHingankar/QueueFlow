import express from "express";
import mongoose from "mongoose";

import Service from "../models/Service.js";
import OfficeSettings from "../models/OfficeSettings.js";

import {
    getAvailabilityContext,
    getServiceAvailability
} from "../services/availability.js";

import {
    getQueueSnapshot,
    estimateNewToken,
    estimateNewTokenFromSnapshot
} from "../services/queueData.js";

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

// Batch service discovery and estimation.
router.get("/estimates", async (req, res, next) => {
    try {
        const [snapshot, office] = await Promise.all([
            getQueueSnapshot(),

            OfficeSettings.findById("office")
                .select("acceptingTokens")
                .lean()
        ]);

        if (!office) {
            return res.status(503).json({
                message: "Office settings are unavailable"
            });
        }

        // Derive availability from the same counter data
        // used by the estimation engine.
        const counterCounts = new Map();

        for (const counter of snapshot.counters) {
            for (const serviceId of counter.supportedServices) {
                const id = String(serviceId);

                counterCounts.set(
                    id,
                    (counterCounts.get(id) ?? 0) + 1
                );
            }
        }

        const context = {
            acceptingTokens: office.acceptingTokens,
            counterCounts
        };

        const estimatedAt =
            new Date(snapshot.now).toISOString();

        const services = snapshot.services
            .filter((service) => service.isActive)
            .sort((a, b) =>
                a.name.localeCompare(b.name)
            )
            .map((service) => {
                const availability =
                    getServiceAvailability(service, context);

                const serviceDetails = {
                    _id: service._id,
                    name: service.name,
                    code: service.code,
                    description: service.description,
                    defaultDuration: service.defaultDuration,
                    ...availability
                };

                if (!availability.available) {
                    return {
                        ...serviceDetails,
                        estimatedWaitSeconds: null,
                        peopleAhead: null,
                        estimatedAt
                    };
                }

                const estimate =
                    estimateNewTokenFromSnapshot(
                        service._id,
                        snapshot
                    );

                return {
                    ...serviceDetails,
                    ...estimate
                };
            });

        res.json({
            services,
            estimatedAt
        });
    } catch (error) {
        next(error);
    }
});

// Estimate waiting time for an individual service.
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
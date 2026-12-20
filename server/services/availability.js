import Counter from "../models/Counter.js";
import OfficeSettings from "../models/OfficeSettings.js";

export async function getAvailabilityContext() {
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

export function getServiceAvailability(service, context) {
    const activeCounterCount =
        context.counterCounts.get(String(service._id)) ?? 0;

    let unavailableReason = null;

    if (!service.isActive) {
        unavailableReason = "Service is inactive";
    } else if (!context.acceptingTokens) {
        unavailableReason = "Office is not accepting new tokens";
    } else if (activeCounterCount === 0) {
        unavailableReason = "No active counters support this service";
    }

    return {
        available: unavailableReason === null,
        activeCounterCount,
        unavailableReason
    };
}
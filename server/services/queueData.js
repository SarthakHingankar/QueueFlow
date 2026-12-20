import Token from "../models/Token.js";
import Counter from "../models/Counter.js";
import Service from "../models/Service.js";
import { estimateQueue } from "./queue.js";

export async function getQueueSnapshot() {
    const [
        queueTokens,
        counters,
        services
    ] = await Promise.all([
        Token.find({
            status: {
                $in: ["WAITING", "CALLED", "SERVING"]
            }
        })
            .select(
                "_id serviceId sequenceNumber counterId status calledAt startedAt"
            )
            .sort({ sequenceNumber: 1 })
            .lean(),

        Counter.find({
            isActive: true
        })
            .select("_id supportedServices isActive")
            .lean(),

        Service.find()
            .select(
                "_id name code description defaultDuration isActive"
            )
            .lean()
    ]);

    const waitingTokens = [];
    const activeTokens = [];

    for (const token of queueTokens) {
        if (token.status === "WAITING") {
            waitingTokens.push(token);
        } else {
            activeTokens.push(token);
        }
    }

    return {
        waitingTokens,
        activeTokens,
        counters,
        services,
        now: Date.now()
    };
}

export async function getQueueEstimates() {
    const snapshot = await getQueueSnapshot();

    const predictions = estimateQueue(snapshot);

    return {
        snapshot,
        predictions
    };
}

// Estimate a hypothetical token using existing queue data.
export function estimateNewTokenFromSnapshot(
    serviceId,
    snapshot
) {
    const hypotheticalTokenId = "__hypothetical__";

    const lastWaitingToken =
        snapshot.waitingTokens.at(-1);

    const lastSequenceNumber =
        lastWaitingToken?.sequenceNumber ?? 0;

    if (
        lastSequenceNumber >= Number.MAX_SAFE_INTEGER
    ) {
        const error = new Error(
            "Unable to estimate a new token"
        );

        error.status = 503;
        throw error;
    }

    const hypotheticalToken = {
        _id: hypotheticalTokenId,
        serviceId,
        sequenceNumber: lastSequenceNumber + 1
    };

    const predictions = estimateQueue({
        ...snapshot,
        waitingTokens: [
            ...snapshot.waitingTokens,
            hypotheticalToken
        ]
    });

    const prediction = predictions.get(
        hypotheticalTokenId
    );

    const peopleAhead = snapshot.waitingTokens.filter(
        (token) =>
            String(token.serviceId) === String(serviceId)
    ).length;

    return {
        estimatedWaitSeconds:
            prediction.estimatedWaitSeconds,

        peopleAhead,

        estimatedAt:
            new Date(snapshot.now).toISOString()
    };
}

// Preserve the existing individual estimation API.
export async function estimateNewToken(serviceId) {
    const snapshot = await getQueueSnapshot();

    return estimateNewTokenFromSnapshot(
        serviceId,
        snapshot
    );
}

export async function getTokenEstimate(tokenId) {
    const { snapshot, predictions } =
        await getQueueEstimates();

    const id = String(tokenId);

    const token = snapshot.waitingTokens.find(
        (waitingToken) =>
            String(waitingToken._id) === id
    );

    if (!token) {
        return null;
    }

    const prediction = predictions.get(id);

    let peopleAhead = 0;

    for (const waitingToken of snapshot.waitingTokens) {
        if (
            waitingToken.sequenceNumber >=
            token.sequenceNumber
        ) {
            break;
        }

        if (
            String(waitingToken.serviceId) ===
            String(token.serviceId)
        ) {
            peopleAhead += 1;
        }
    }

    return {
        estimatedWaitSeconds:
            prediction.estimatedWaitSeconds,

        peopleAhead,

        estimatedAt:
            new Date(snapshot.now).toISOString()
    };
}
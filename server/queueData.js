import Token from "./models/Token.js";
import Counter from "./models/Counter.js";
import Service from "./models/Service.js";
import { estimateQueue } from "./queue.js";

export async function getQueueSnapshot() {
    const [
        waitingTokens,
        activeTokens,
        counters,
        services
    ] = await Promise.all([
        Token.find({
            status: "WAITING"
        })
            .select("_id serviceId sequenceNumber")
            .sort({ sequenceNumber: 1 })
            .lean(),

        Token.find({
            status: { $in: ["CALLED", "SERVING"] }
        })
            .select(
                "_id counterId serviceId status calledAt startedAt"
            )
            .lean(),

        Counter.find({
            isActive: true
        })
            .select("_id supportedServices isActive")
            .lean(),

        Service.find()
            .select("_id defaultDuration")
            .lean()
    ]);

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

export async function estimateNewToken(serviceId) {
    const snapshot = await getQueueSnapshot();

    const hypotheticalTokenId = "__hypothetical__";

    const lastWaitingToken =
        snapshot.waitingTokens.at(-1);

    const lastSequenceNumber =
        lastWaitingToken?.sequenceNumber ?? 0;

    if (lastSequenceNumber >= Number.MAX_SAFE_INTEGER) {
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

export async function getTokenEstimate(tokenId) {
    const { snapshot, predictions } =
        await getQueueEstimates();

    const id = String(tokenId);

    const token = snapshot.waitingTokens.find(
        (waitingToken) =>
            String(waitingToken._id) === id
    );

    // Token may have changed status since the
    // authenticated token was initially retrieved.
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
export const EXPECTED_ARRIVAL_SECONDS = 60;
export const MIN_REMAINING_SERVICE_SECONDS = 60;

function elapsedSeconds(timestamp, now) {
    if (timestamp == null) {
        throw new Error("Missing lifecycle timestamp");
    }

    const timestampMs = new Date(timestamp).getTime();

    if (!Number.isFinite(timestampMs)) {
        throw new Error("Invalid lifecycle timestamp");
    }

    if (!Number.isFinite(now)) {
        throw new Error("Invalid simulation timestamp");
    }

    return Math.max(
        0,
        Math.floor((now - timestampMs) / 1000)
    );
}

export function getRemainingWorkload(
    activeToken,
    serviceDuration,
    now
) {
    if (!activeToken) {
        return 0;
    }

    if (
        !Number.isInteger(serviceDuration) ||
        serviceDuration <= 0
    ) {
        throw new Error(
            `Invalid service duration: ${serviceDuration}`
        );
    }

    if (activeToken.status === "CALLED") {
        const elapsed = elapsedSeconds(
            activeToken.calledAt,
            now
        );

        const remainingArrival = Math.max(
            0,
            EXPECTED_ARRIVAL_SECONDS - elapsed
        );

        return remainingArrival + serviceDuration;
    }

    if (activeToken.status === "SERVING") {
        const elapsed = elapsedSeconds(
            activeToken.startedAt,
            now
        );

        return Math.max(
            MIN_REMAINING_SERVICE_SECONDS,
            serviceDuration - elapsed
        );
    }

    throw new Error(
        `Unexpected active token status: ${activeToken.status}`
    );
}

export function estimateQueue({
    waitingTokens,
    counters,
    activeTokens,
    services,
    now = Date.now()
}) {
    const serviceDurations = new Map(
        services.map((service) => [
            String(service._id),
            service.defaultDuration
        ])
    );

    function getServiceDuration(serviceId) {
        const duration = serviceDurations.get(
            String(serviceId)
        );

        if (!Number.isInteger(duration) || duration <= 0) {
            throw new Error(
                `Invalid or missing duration for service ${serviceId}`
            );
        }

        return duration;
    }

    const activeTokenByCounter = new Map(
        activeTokens.map((token) => [
            String(token.counterId),
            token
        ])
    );

    // Temporary service-specific FIFO queues.
    const serviceQueues = new Map();

    // Predictions default to unavailable.
    const predictions = new Map();

    let previousSequenceNumber = 0;

    for (const token of waitingTokens) {
        // Validate the sorted-input contract without sorting again.
        if (
            !Number.isSafeInteger(token.sequenceNumber) ||
            token.sequenceNumber <= 0
        ) {
            throw new Error("Invalid token sequence number");
        }

        if (token.sequenceNumber <= previousSequenceNumber) {
            throw new Error(
                "Waiting tokens must be sorted by ascending sequence number"
            );
        }

        previousSequenceNumber = token.sequenceNumber;

        const serviceId = String(token.serviceId);
        const tokenId = String(token._id);

        if (!serviceQueues.has(serviceId)) {
            serviceQueues.set(serviceId, {
                tokens: [],
                head: 0
            });
        }

        serviceQueues.get(serviceId).tokens.push(token);

        predictions.set(tokenId, {
            tokenId,
            estimatedWaitSeconds: null,
            predictedCounterId: null
        });
    }

    // Build temporary counter availability states.
    const counterStates = counters
        .filter((counter) => counter.isActive)
        .map((counter) => {
            const counterId = String(counter._id);

            const activeToken =
                activeTokenByCounter.get(counterId);

            const availableAt = activeToken
                ? getRemainingWorkload(
                    activeToken,
                    getServiceDuration(activeToken.serviceId),
                    now
                )
                : 0;

            return {
                counterId,
                supportedServices:
                    counter.supportedServices.map(String),
                availableAt
            };
        });

    // Find the earliest compatible token by comparing
    // the heads of supported service queues.
    function findNextCompatibleToken(counter) {
        let candidate = null;

        for (const serviceId of counter.supportedServices) {
            const queue = serviceQueues.get(serviceId);

            if (!queue || queue.head >= queue.tokens.length) {
                continue;
            }

            const token = queue.tokens[queue.head];

            if (
                !candidate ||
                token.sequenceNumber <
                candidate.token.sequenceNumber
            ) {
                candidate = {
                    token,
                    queue
                };
            }
        }

        return candidate;
    }

    // Simulate assignments without modifying actual queue data.
    while (true) {
        let selectedCounter = null;
        let selectedCandidate = null;

        for (const counter of counterStates) {
            const candidate =
                findNextCompatibleToken(counter);

            if (!candidate) {
                continue;
            }

            const isEarlier =
                !selectedCounter ||
                counter.availableAt <
                selectedCounter.availableAt;

            const winsTie =
                selectedCounter &&
                counter.availableAt ===
                selectedCounter.availableAt &&
                counter.counterId <
                selectedCounter.counterId;

            if (isEarlier || winsTie) {
                selectedCounter = counter;
                selectedCandidate = candidate;
            }
        }

        // No remaining compatible assignments.
        if (!selectedCounter) {
            break;
        }

        const { token, queue } = selectedCandidate;

        const tokenId = String(token._id);

        predictions.set(tokenId, {
            tokenId,
            estimatedWaitSeconds:
                selectedCounter.availableAt,
            predictedCounterId:
                selectedCounter.counterId
        });

        // Future simulated citizens are assumed to arrive
        // immediately when called.
        selectedCounter.availableAt +=
            getServiceDuration(token.serviceId);

        // Constant-time FIFO advancement.
        queue.head += 1;
    }

    return predictions;
}
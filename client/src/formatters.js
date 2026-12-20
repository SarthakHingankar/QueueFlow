export function formatEstimatedWait(seconds) {
    if (
        typeof seconds !== "number" ||
        !Number.isFinite(seconds) ||
        seconds < 0
    ) {
        return "Estimate unavailable";
    }

    if (seconds === 0) {
        return "Expected shortly";
    }

    if (seconds < 60) {
        return "Less than 1 min";
    }

    const totalMinutes = Math.ceil(seconds / 60);

    if (totalMinutes < 60) {
        return `~${totalMinutes} min`;
    }

    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;

    if (minutes === 0) {
        return `~${hours} hr`;
    }

    return `~${hours} hr ${minutes} min`;
}

export function formatServiceDuration(seconds) {
    if (
        typeof seconds !== "number" ||
        !Number.isFinite(seconds) ||
        seconds <= 0
    ) {
        return "Unknown";
    }

    const minutes = Math.ceil(seconds / 60);

    if (minutes < 60) {
        return `${minutes} min`;
    }

    const hours = Math.floor(minutes / 60);
    const remainingMinutes = minutes % 60;

    if (remainingMinutes === 0) {
        return `${hours} hr`;
    }

    return `${hours} hr ${remainingMinutes} min`;
}

export function formatUpdatedAt(timestamp) {
    if (!timestamp) {
        return "Unknown";
    }

    const date = new Date(timestamp);

    if (!Number.isFinite(date.getTime())) {
        return "Unknown";
    }

    return date.toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
    });
}
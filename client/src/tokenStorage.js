const STORAGE_KEY = "queueflow.tokens";

export function getSavedTokens() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);

        if (!raw) {
            return [];
        }

        const tokens = JSON.parse(raw);

        if (!Array.isArray(tokens)) {
            return [];
        }

        return tokens.filter(
            (token) =>
                token &&
                typeof token.id === "string" &&
                /^[a-fA-F0-9]{24}$/.test(token.id) &&
                typeof token.trackingKey === "string" &&
                /^[A-Za-z0-9_-]{43}$/.test(token.trackingKey)
        );
    } catch {
        return [];
    }
}

export function getSavedToken(id) {
    return getSavedTokens().find(
        (token) => token.id === id
    );
}

export function saveToken(token, trackingKey, serviceName) {
    const tokens = getSavedTokens();

    const savedToken = {
        id: token._id,
        tokenNumber: token.tokenNumber,
        trackingKey,
        serviceName,
        status: token.status,
        createdAt: token.createdAt
    };

    const updatedTokens = [
        savedToken,
        ...tokens.filter(
            (existing) => existing.id !== token._id
        )
    ];

    try {
        localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify(updatedTokens)
        );

        return true;
    } catch {
        return false;
    }
}

export function removeSavedToken(id) {
    const tokens = getSavedTokens().filter(
        (token) => token.id !== id
    );

    try {
        localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify(tokens)
        );

        return true;
    } catch {
        return false;
    }
}

export function getTrackingPath(id, trackingKey) {
    return `/token/${encodeURIComponent(id)}#${trackingKey}`;
}

export function getTrackingUrl(id, trackingKey) {
    return `${window.location.origin}${getTrackingPath(
        id,
        trackingKey
    )}`;
}
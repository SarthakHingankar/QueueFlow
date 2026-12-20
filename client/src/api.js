const API_BASE_URL = "/api";

async function request(path, options = {}) {
    const response = await fetch(
        `${API_BASE_URL}${path}`,
        {
            ...options,
            headers: {
                "Content-Type": "application/json",
                ...options.headers
            }
        }
    );

    const data = await response.json().catch(() => null);

    if (!response.ok) {
        const error = new Error(
            data?.message || `Request failed (${response.status})`
        );

        error.status = response.status;

        throw error;
    }

    if (data === null) {
        throw new Error("Invalid server response");
    }

    return data;
}

export function getServices(signal) {
    return request("/services", { signal });
}

export function getService(id, signal) {
    return request(`/services/${encodeURIComponent(id)}`, {
        signal
    });
}

export function createToken(serviceId) {
    return request("/tokens", {
        method: "POST",
        body: JSON.stringify({ serviceId })
    });
}

export function getToken(id, trackingKey, signal) {
    return request(`/tokens/${encodeURIComponent(id)}`, {
        signal,
        headers: {
            Authorization: `Bearer ${trackingKey}`
        }
    });
}

export function cancelToken(id, trackingKey) {
    return request(
        `/tokens/${encodeURIComponent(id)}/cancel`,
        {
            method: "POST",
            headers: {
                Authorization: `Bearer ${trackingKey}`
            }
        }
    );
}

export function getCounter(name, signal) {
    return request(
        `/counters/${encodeURIComponent(name)}`,
        { signal }
    );
}

export function callNextToken(counterId) {
    return request(
        `/counters/${encodeURIComponent(counterId)}/call-next`,
        { method: "POST" }
    );
}

export function startService(tokenId) {
    return request(
        `/tokens/${encodeURIComponent(tokenId)}/start`,
        { method: "POST" }
    );
}

export function completeService(tokenId) {
    return request(
        `/tokens/${encodeURIComponent(tokenId)}/complete`,
        { method: "POST" }
    );
}

export function markNoShow(tokenId) {
    return request(
        `/tokens/${encodeURIComponent(tokenId)}/no-show`,
        { method: "POST" }
    );
}

export function getServiceEstimates(signal) {
    return request("/queue/estimates", {
        signal
    });
}

// --------------------------------------------------
// Administration API
// --------------------------------------------------

export function getOffice(signal) {
    return request("/office", { signal });
}

export function updateOffice(changes) {
    return request("/office", {
        method: "PATCH",
        body: JSON.stringify(changes)
    });
}

export function getAllServices(signal) {
    return request("/services?includeInactive=true", {
        signal
    });
}

export function createService(service) {
    return request("/services", {
        method: "POST",
        body: JSON.stringify(service)
    });
}

export function updateService(id, changes) {
    return request(
        `/services/${encodeURIComponent(id)}`,
        {
            method: "PATCH",
            body: JSON.stringify(changes)
        }
    );
}

export function getCounters(signal) {
    return request("/counters", { signal });
}

export function createCounter(counter) {
    return request("/counters", {
        method: "POST",
        body: JSON.stringify(counter)
    });
}

export function updateCounter(id, changes) {
    return request(
        `/counters/${encodeURIComponent(id)}`,
        {
            method: "PATCH",
            body: JSON.stringify(changes)
        }
    );
}

export function getQueueOverview(signal) {
    return request("/queue", { signal });
}
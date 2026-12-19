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
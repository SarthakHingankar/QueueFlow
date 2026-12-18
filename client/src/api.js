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
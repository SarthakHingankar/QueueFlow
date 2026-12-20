import {
    useEffect,
    useState,
    useRef,
    useCallback
} from "react";

import { getServiceEstimates } from "../api";
import { formatUpdatedAt } from "../formatters";
import ServiceCard from "../components/ServiceCard";

const POLLING_INTERVAL = 15000;

export default function Services() {
    const [services, setServices] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState(null);
    const [estimatedAt, setEstimatedAt] = useState(null);

    const activeRequest = useRef(null);

    const refreshServices = useCallback(async () => {
        // Prevent overlapping requests.
        if (activeRequest.current) {
            return;
        }

        const controller = new AbortController();

        activeRequest.current = controller;

        setRefreshing(true);

        try {
            const data = await getServiceEstimates(
                controller.signal
            );

            if (controller.signal.aborted) {
                return;
            }

            setServices(data.services);
            setEstimatedAt(data.estimatedAt);
            setError(null);
        } catch (error) {
            if (!controller.signal.aborted) {
                setError(
                    error.message ||
                    "Unable to refresh service estimates"
                );
            }
        } finally {
            if (
                activeRequest.current === controller
            ) {
                activeRequest.current = null;

                if (!controller.signal.aborted) {
                    setLoading(false);
                    setRefreshing(false);
                }
            }
        }
    }, []);

    useEffect(() => {
        const initialRefresh = setTimeout(
            refreshServices,
            0
        );

        const interval = setInterval(
            refreshServices,
            POLLING_INTERVAL
        );

        return () => {
            clearTimeout(initialRefresh);
            clearInterval(interval);

            activeRequest.current?.abort();
            activeRequest.current = null;
        };
    }, [refreshServices]);

    const hasPreviousData = estimatedAt !== null;

    return (
        <section className="space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold text-slate-900">
                        Available services
                    </h1>

                    <p className="mt-2 text-slate-600">
                        Choose a service and check its
                        estimated waiting time before
                        joining the queue.
                    </p>
                </div>

                <button
                    type="button"
                    onClick={refreshServices}
                    disabled={refreshing}
                    className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                    {refreshing
                        ? "Refreshing..."
                        : "Refresh estimates"}
                </button>
            </div>

            {hasPreviousData && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-500">
                    <span>
                        Last updated:{" "}
                        {formatUpdatedAt(estimatedAt)}
                    </span>

                    <span>
                        Automatically refreshes every
                        15 seconds
                    </span>
                </div>
            )}

            {error && (
                <div
                    role="alert"
                    className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"
                >
                    <p className="font-semibold">
                        {hasPreviousData
                            ? "Unable to refresh estimates"
                            : "Unable to load services"}
                    </p>

                    <p className="mt-1">
                        {error}
                    </p>

                    {hasPreviousData && (
                        <p className="mt-1">
                            Showing the last successful
                            update. Availability and
                            waiting times may have changed.
                            Refresh successfully before
                            joining a queue.
                        </p>
                    )}
                </div>
            )}

            {loading && (
                <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-slate-500">
                    Loading services and waiting
                    time estimates...
                </div>
            )}

            {!loading &&
                !error &&
                services.length === 0 && (
                    <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-slate-500">
                        No active services are
                        currently available.
                    </div>
                )}

            {!loading && services.length > 0 && (
                <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                    {services.map((service) => (
                        <ServiceCard
                            key={service._id}
                            service={service}
                            stale={Boolean(error)}
                        />
                    ))}
                </div>
            )}

            <p className="text-sm text-slate-500">
                Waiting times are approximate and may
                change depending on counter availability,
                service progress, and queue activity.
            </p>
        </section>
    );
}
import { useEffect, useState } from "react";

import { getServices } from "../api.js";
import ServiceCard from "../components/ServiceCard.jsx";

export default function Services() {
    const [services, setServices] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [refreshKey, setRefreshKey] = useState(0);

    useEffect(() => {
        const controller = new AbortController();

        async function loadServices() {
            setLoading(true);
            setError(null);

            try {
                const data = await getServices(controller.signal);

                if (!controller.signal.aborted) {
                    setServices(data.services);
                }
            } catch (error) {
                if (!controller.signal.aborted) {
                    setError(error.message);
                }
            } finally {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            }
        }

        loadServices();

        return () => controller.abort();
    }, [refreshKey]);

    function refresh() {
        setRefreshKey((previous) => previous + 1);
    }

    return (
        <section>
            <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold text-slate-900">
                        Available services
                    </h1>

                    <p className="mt-2 text-slate-600">
                        Browse services and check their current availability.
                    </p>
                </div>

                <button
                    onClick={refresh}
                    disabled={loading}
                    className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                    Refresh
                </button>
            </div>

            {loading ? (
                <p role="status" className="text-slate-600">
                    Loading services...
                </p>
            ) : error ? (
                <div
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 p-6"
                >
                    <h2 className="font-semibold text-red-800">
                        Unable to load services
                    </h2>

                    <p className="mt-2 text-sm text-red-700">
                        {error}
                    </p>

                    <button
                        onClick={refresh}
                        className="mt-4 rounded-lg bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800"
                    >
                        Try again
                    </button>
                </div>
            ) : services.length === 0 ? (
                <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
                    <h2 className="font-semibold text-slate-900">
                        No services found
                    </h2>

                    <p className="mt-2 text-sm text-slate-600">
                        There are currently no active services.
                    </p>
                </div>
            ) : (
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                    {services.map((service) => (
                        <ServiceCard
                            key={service._id}
                            service={service}
                        />
                    ))}
                </div>
            )}
        </section>
    );
}
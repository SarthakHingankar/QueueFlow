import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { getToken } from "../api.js";

import {
    getSavedTokens,
    saveToken,
    removeSavedToken,
    getTrackingPath
} from "../tokenStorage.js";

export default function MyTokens() {
    const [tokens, setTokens] = useState(getSavedTokens);
    const [loading, setLoading] = useState(true);
    const [refreshKey, setRefreshKey] = useState(0);
    const [error, setError] = useState(null);

    useEffect(() => {
        const controller = new AbortController();

        async function loadTokens() {
            const savedTokens = getSavedTokens();

            const results = await Promise.all(
                savedTokens.map(async (saved) => {
                    try {
                        const { token, service } = await getToken(
                            saved.id,
                            saved.trackingKey,
                            controller.signal
                        );

                        const serviceName =
                            service?.name || saved.serviceName;

                        if (!controller.signal.aborted) {
                            saveToken(
                                token,
                                saved.trackingKey,
                                serviceName
                            );
                        }

                        return {
                            ...saved,
                            tokenNumber: token.tokenNumber,
                            serviceName,
                            status: token.status,
                            createdAt: token.createdAt,
                            stale: false
                        };
                    } catch {
                        return {
                            ...saved,
                            stale: true
                        };
                    }
                })
            );

            if (!controller.signal.aborted) {
                setTokens(results);
                setLoading(false);
            }
        }

        loadTokens();

        return () => controller.abort();
    }, [refreshKey]);

    function refresh() {
        setLoading(true);
        setError(null);
        setRefreshKey((previous) => previous + 1);
    }

    function handleRemove(id) {
        const confirmed = window.confirm(
            "Remove this token from this device? This will not cancel your token. You will need its private tracking link to access it again."
        );

        if (!confirmed) {
            return;
        }

        if (!removeSavedToken(id)) {
            setError("Unable to remove the saved token.");
            return;
        }

        setError(null);

        setTokens((previous) =>
            previous.filter((token) => token.id !== id)
        );
    }

    return (
        <section>
            <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold text-slate-900">
                        My tokens
                    </h1>

                    <p className="mt-2 text-slate-600">
                        Tokens saved on this browser.
                    </p>
                </div>

                <button
                    onClick={refresh}
                    disabled={loading}
                    className="btn secondary"
                >
                    Refresh
                </button>
            </div>

            {error && (
                <p role="alert" className="mb-4 text-sm text-red-700">
                    {error}
                </p>
            )}

            {loading ? (
                <p role="status" className="loading">
                    Loading saved tokens...
                </p>
            ) : tokens.length === 0 ? (
                <div className="panel py-14 text-center">
                    <h2 className="text-lg font-semibold text-slate-900">
                        No saved tokens
                    </h2>

                    <p className="mt-2 text-sm text-slate-600">
                        Tokens you generate will appear here.
                    </p>

                    <Link
                        to="/services"
                        className="mt-6 btn primary"
                    >
                        Browse services
                    </Link>
                </div>
            ) : (
                <div className="panel divide-y divide-slate-200 py-0 sm:py-0">
                    {tokens.map((token) => (
                        <article
                            key={token.id}
                            className="grid items-center gap-x-5 gap-y-1 py-5 md:grid-cols-[1fr_auto]"
                        >
                            <div className="flex flex-wrap items-center gap-3">
                                <h2 className="text-2xl font-bold text-slate-900">
                                    {token.tokenNumber}
                                </h2>

                                <span className="badge" data-status={token.status}>
                                    {token.status?.replaceAll("_", " ")}
                                </span>
                            </div>

                            <p className="font-medium md:col-start-1">
                                {token.serviceName}
                            </p>

                            <p className="text-sm text-slate-500 md:col-start-1">
                                {new Date(token.createdAt).toLocaleString()}
                            </p>

                            {token.stale && (
                                <p className="mt-2 text-sm text-amber-700 md:col-start-1">
                                    Unable to verify current status. Showing
                                    last known information.
                                </p>
                            )}

                            <div className="mt-3 flex flex-wrap items-center gap-x-4 md:col-start-2 md:row-span-4 md:row-start-1 md:mt-0 md:flex-col">
                                <Link
                                    to={getTrackingPath(
                                        token.id,
                                        token.trackingKey
                                    )}
                                    className="btn primary"
                                >
                                    Track token
                                </Link>

                                <button
                                    onClick={() => handleRemove(token.id)}
                                    className="text-sm text-slate-500 hover:text-red-700"
                                >
                                    Remove from this device
                                </button>
                            </div>
                        </article>
                    ))}
                </div>
            )}
        </section>
    );
}
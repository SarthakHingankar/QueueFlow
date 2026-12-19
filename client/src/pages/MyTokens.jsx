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
                    className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium hover:bg-slate-100 disabled:opacity-50"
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
                <p role="status" className="text-slate-600">
                    Loading saved tokens...
                </p>
            ) : tokens.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
                    <h2 className="text-lg font-semibold text-slate-900">
                        No saved tokens
                    </h2>

                    <p className="mt-2 text-sm text-slate-600">
                        Tokens you generate will appear here.
                    </p>

                    <Link
                        to="/services"
                        className="mt-6 inline-block rounded-lg bg-blue-700 px-5 py-3 text-sm font-medium text-white"
                    >
                        Browse services
                    </Link>
                </div>
            ) : (
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                    {tokens.map((token) => (
                        <article
                            key={token.id}
                            className="flex flex-col rounded-xl border border-slate-200 bg-white p-6"
                        >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <h2 className="text-2xl font-bold text-slate-900">
                                    {token.tokenNumber}
                                </h2>

                                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
                                    {token.status?.replaceAll("_", " ")}
                                </span>
                            </div>

                            <p className="mt-4 font-medium text-slate-900">
                                {token.serviceName}
                            </p>

                            <p className="mt-2 text-sm text-slate-500">
                                {new Date(token.createdAt).toLocaleString()}
                            </p>

                            {token.stale && (
                                <p className="mt-3 text-sm text-amber-700">
                                    Unable to verify current status. Showing
                                    last known information.
                                </p>
                            )}

                            <div className="mt-auto pt-6">
                                <Link
                                    to={getTrackingPath(
                                        token.id,
                                        token.trackingKey
                                    )}
                                    className="block rounded-lg bg-blue-700 px-4 py-3 text-center text-sm font-medium text-white hover:bg-blue-800"
                                >
                                    Track token
                                </Link>

                                <button
                                    onClick={() => handleRemove(token.id)}
                                    className="mt-3 w-full text-sm text-slate-500 hover:text-red-700"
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
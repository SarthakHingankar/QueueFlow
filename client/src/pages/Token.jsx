import { useEffect, useState } from "react";

import {
    Link,
    useParams,
    useLocation
} from "react-router-dom";

import {
    getToken,
    cancelToken
} from "../api.js";

import {
    getSavedToken,
    saveToken,
    getTrackingUrl
} from "../tokenStorage.js";

const STATUS_LABELS = {
    WAITING: "Waiting",
    CALLED: "Called",
    SERVING: "Being served",
    COMPLETED: "Completed",
    CANCELLED: "Cancelled",
    NO_SHOW: "No-show"
};

const STATUS_MESSAGES = {
    WAITING: "Your token is in the queue.",
    CALLED: "Please proceed to your assigned counter.",
    SERVING: "Your service is currently in progress.",
    COMPLETED: "Your service has been completed.",
    CANCELLED: "You have cancelled this token.",
    NO_SHOW: "You were not present when your token was called."
};

export default function Token() {
    const { id } = useParams();
    const location = useLocation();

    const trackingKey =
        location.hash.slice(1) ||
        getSavedToken(id)?.trackingKey ||
        "";

    return (
        <TokenDetails
            key={`${id}:${trackingKey}`}
            id={id}
            trackingKey={trackingKey}
        />
    );
}

function TokenDetails({ id, trackingKey }) {
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    const [cancelling, setCancelling] = useState(false);
    const [cancelError, setCancelError] = useState(null);
    const [confirmCancel, setConfirmCancel] = useState(false);

    const [copyMessage, setCopyMessage] = useState("");
    const [storageFailed, setStorageFailed] = useState(false);

    const [refreshKey, setRefreshKey] = useState(0);

    useEffect(() => {
        const controller = new AbortController();

        async function loadToken() {
            try {
                if (!trackingKey) {
                    throw new Error(
                        "Tracking credentials are missing. Open your private tracking link."
                    );
                }

                const result = await getToken(
                    id,
                    trackingKey,
                    controller.signal
                );

                if (controller.signal.aborted) {
                    return;
                }

                setData(result);
                setError(null);

                const saved = saveToken(
                    result.token,
                    trackingKey,
                    result.service?.name || "Unknown service"
                );

                setStorageFailed(!saved);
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

        loadToken();

        return () => controller.abort();
    }, [id, trackingKey, refreshKey]);

    function refresh() {
        setLoading(true);
        setError(null);
        setRefreshKey((previous) => previous + 1);
    }

    async function handleCancel() {
        if (cancelling) {
            return;
        }

        setCancelling(true);
        setCancelError(null);

        try {
            const result = await cancelToken(id, trackingKey);

            setData((previous) => ({
                ...previous,
                token: result.token
            }));

            const saved = saveToken(
                result.token,
                trackingKey,
                data.service?.name || "Unknown service"
            );

            setStorageFailed(!saved);
            setConfirmCancel(false);
        } catch (error) {
            setCancelError(error.message);
        } finally {
            setCancelling(false);
        }
    }

    async function copyTrackingLink() {
        try {
            await navigator.clipboard.writeText(
                getTrackingUrl(id, trackingKey)
            );

            setCopyMessage("Tracking link copied.");
        } catch {
            setCopyMessage(
                "Unable to copy automatically. Copy the private link below."
            );
        }
    }

    if (loading) {
        return (
            <p role="status" className="text-slate-600">
                Loading token...
            </p>
        );
    }

    if (error) {
        return (
            <section className="mx-auto max-w-xl rounded-xl border border-red-200 bg-red-50 p-6">
                <h1 className="text-xl font-semibold text-red-800">
                    Unable to retrieve token
                </h1>

                <p role="alert" className="mt-3 text-sm text-red-700">
                    {error}
                </p>

                <button
                    onClick={refresh}
                    className="mt-5 rounded-lg bg-red-700 px-4 py-2 text-sm font-medium text-white"
                >
                    Try again
                </button>

                <Link
                    to="/my-tokens"
                    className="ml-4 text-sm font-medium text-blue-700"
                >
                    My tokens
                </Link>
            </section>
        );
    }

    if (!data) {
        return null;
    }

    const { token, service } = data;

    return (
        <section className="mx-auto max-w-xl">
            <div className="rounded-2xl border border-slate-200 bg-white p-8">
                <p className="text-center text-sm font-medium uppercase tracking-widest text-slate-500">
                    Your token number
                </p>

                <h1 className="mt-3 text-center text-5xl font-bold tracking-tight text-slate-900">
                    {token.tokenNumber}
                </h1>

                {["CALLED", "SERVING"].includes(token.status) &&
                    data.counter && (
                        <div className="mt-5 rounded-xl border border-blue-200 bg-blue-50 p-5 text-center">
                            <p className="text-sm font-medium text-blue-700">
                                {token.status === "CALLED"
                                    ? "Please proceed to"
                                    : "You are being served at"}
                            </p>

                            <p className="mt-2 text-3xl font-bold text-blue-900">
                                {data.counter.name}
                            </p>
                        </div>
                    )}

                <div className="mt-5 text-center">
                    <span
                        className={`rounded-full px-4 py-2 text-sm font-medium ${token.status === "CANCELLED" ||
                            token.status === "NO_SHOW"
                            ? "bg-red-50 text-red-700"
                            : token.status === "COMPLETED"
                                ? "bg-green-50 text-green-700"
                                : "bg-blue-50 text-blue-700"
                            }`}
                    >
                        {STATUS_LABELS[token.status] || token.status}
                    </span>
                </div>

                <p className="mt-5 text-center text-sm text-slate-600">
                    {STATUS_MESSAGES[token.status]}
                </p>

                <div className="mt-8 space-y-4 border-t border-slate-200 pt-6">
                    <div>
                        <p className="text-sm text-slate-500">
                            Selected service
                        </p>

                        <p className="mt-1 font-medium text-slate-900">
                            {service?.name || "Unknown service"}
                        </p>
                    </div>

                    <div>
                        <p className="text-sm text-slate-500">
                            Joined at
                        </p>

                        <p className="mt-1 font-medium text-slate-900">
                            {new Date(token.createdAt).toLocaleString()}
                        </p>
                    </div>

                    {token.cancelledAt && (
                        <div>
                            <p className="text-sm text-slate-500">
                                Cancelled at
                            </p>

                            <p className="mt-1 font-medium text-slate-900">
                                {new Date(token.cancelledAt).toLocaleString()}
                            </p>
                        </div>
                    )}
                </div>

                <button
                    onClick={refresh}
                    disabled={cancelling}
                    className="mt-6 w-full rounded-lg border border-slate-300 px-4 py-3 text-sm font-medium hover:bg-slate-50 disabled:opacity-50"
                >
                    Refresh status
                </button>

                {["WAITING", "CALLED"].includes(token.status) && (
                    <div className="mt-4">
                        {confirmCancel ? (
                            <div className="rounded-lg border border-red-200 bg-red-50 p-4">
                                <p className="text-sm font-medium text-red-800">
                                    Are you sure you want to cancel this token?
                                </p>

                                <p className="mt-2 text-sm text-red-700">
                                    You will lose your place in the queue.
                                </p>

                                <div className="mt-4 flex gap-3">
                                    <button
                                        onClick={handleCancel}
                                        disabled={cancelling}
                                        className="rounded-lg bg-red-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                                    >
                                        {cancelling ? "Cancelling..." : "Yes, cancel"}
                                    </button>

                                    <button
                                        onClick={() => setConfirmCancel(false)}
                                        disabled={cancelling}
                                        className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium disabled:opacity-50"
                                    >
                                        Keep token
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <button
                                onClick={() => setConfirmCancel(true)}
                                className="w-full rounded-lg border border-red-200 px-4 py-3 text-sm font-medium text-red-700 hover:bg-red-50"
                            >
                                Cancel token
                            </button>
                        )}
                    </div>
                )}

                {cancelError && (
                    <p role="alert" className="mt-4 text-sm text-red-700">
                        {cancelError}
                    </p>
                )}
            </div>

            <div className="mt-6 rounded-xl border border-slate-200 bg-white p-6">
                <h2 className="font-semibold text-slate-900">
                    Private tracking link
                </h2>

                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    Save this link to access your token from another
                    device. Anyone with this link can access your token,
                    so keep it private.
                </p>

                {storageFailed && (
                    <p role="alert" className="mt-3 text-sm text-amber-700">
                        Your browser could not save this token. Keep a
                        copy of the private link before leaving.
                    </p>
                )}

                <input
                    readOnly
                    aria-label="Private tracking link"
                    value={getTrackingUrl(id, trackingKey)}
                    onFocus={(event) => event.target.select()}
                    className="mt-4 w-full rounded-lg border border-slate-300 bg-slate-50 p-3 text-sm text-slate-600"
                />

                <button
                    onClick={copyTrackingLink}
                    className="mt-3 w-full rounded-lg bg-blue-700 px-4 py-3 text-sm font-medium text-white hover:bg-blue-800"
                >
                    Copy tracking link
                </button>

                {copyMessage && (
                    <p role="status" className="mt-3 text-sm text-slate-600">
                        {copyMessage}
                    </p>
                )}
            </div>

            <Link
                to="/my-tokens"
                className="mt-6 block text-center text-sm font-medium text-blue-700 hover:underline"
            >
                View my tokens
            </Link>
        </section>
    );
}
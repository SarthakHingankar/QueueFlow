import {
    useEffect,
    useState,
    useRef,
    useCallback
} from "react";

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

import {
    formatEstimatedWait,
    formatServiceDuration,
    formatUpdatedAt
} from "../formatters.js";

import ElapsedTimer from "../components/ElapsedTimer.jsx";

const POLLING_INTERVAL = 5000;

const TERMINAL_STATUSES = [
    "COMPLETED",
    "CANCELLED",
    "NO_SHOW"
];

const CANCELLABLE_STATUSES = [
    "WAITING",
    "CALLED"
];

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
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState(null);
    const [lastUpdatedAt, setLastUpdatedAt] = useState(null);

    const [cancelling, setCancelling] = useState(false);
    const [cancelError, setCancelError] = useState(null);
    const [confirmCancel, setConfirmCancel] = useState(false);

    const [copyMessage, setCopyMessage] = useState("");
    const [storageFailed, setStorageFailed] = useState(false);

    const activeRequest = useRef(null);
    const cancellationInProgress = useRef(false);
    const latestStatus = useRef(null);
    const mounted = useRef(false);

    const isTerminal = TERMINAL_STATUSES.includes(
        data?.token?.status
    );

    const refreshToken = useCallback(async () => {
        if (
            !mounted.current ||
            activeRequest.current ||
            cancellationInProgress.current
        ) {
            return;
        }

        if (!trackingKey) {
            setError(
                "Tracking credentials are missing. Open your private tracking link."
            );

            setLoading(false);
            return;
        }

        const controller = new AbortController();

        activeRequest.current = controller;

        setRefreshing(true);

        try {
            const result = await getToken(
                id,
                trackingKey,
                controller.signal
            );

            if (
                controller.signal.aborted ||
                !mounted.current ||
                activeRequest.current !== controller
            ) {
                return;
            }

            latestStatus.current = result.token.status;

            setData(result);
            setError(null);
            setLastUpdatedAt(new Date().toISOString());

            if (
                !CANCELLABLE_STATUSES.includes(
                    result.token.status
                )
            ) {
                setConfirmCancel(false);
            }

            const saved = saveToken(
                result.token,
                trackingKey,
                result.service?.name || "Unknown service"
            );

            setStorageFailed(!saved);
        } catch (error) {
            if (
                !controller.signal.aborted &&
                mounted.current &&
                activeRequest.current === controller
            ) {
                setError(
                    error.message ||
                    "Unable to refresh token status"
                );
            }
        } finally {
            if (activeRequest.current === controller) {
                activeRequest.current = null;

                if (
                    !controller.signal.aborted &&
                    mounted.current
                ) {
                    setLoading(false);
                    setRefreshing(false);
                }
            }
        }
    }, [id, trackingKey]);

    // Initial request and component cleanup.
    useEffect(() => {
        mounted.current = true;

        const initialRefresh = setTimeout(
            refreshToken,
            0
        );

        return () => {
            mounted.current = false;

            clearTimeout(initialRefresh);

            activeRequest.current?.abort();
            activeRequest.current = null;
        };
    }, [refreshToken]);

    // Automatic polling for non-terminal tokens.
    useEffect(() => {
        if (!trackingKey || isTerminal) {
            return;
        }

        const interval = setInterval(() => {
            if (
                !TERMINAL_STATUSES.includes(
                    latestStatus.current
                )
            ) {
                refreshToken();
            }
        }, POLLING_INTERVAL);

        return () => clearInterval(interval);
    }, [
        trackingKey,
        isTerminal,
        refreshToken
    ]);

    async function handleCancel() {
        if (
            cancellationInProgress.current ||
            !data ||
            !CANCELLABLE_STATUSES.includes(
                latestStatus.current
            )
        ) {
            return;
        }

        cancellationInProgress.current = true;

        // Abort any outstanding status request so an
        // older response cannot overwrite cancellation.
        activeRequest.current?.abort();
        activeRequest.current = null;

        setRefreshing(false);
        setCancelling(true);
        setCancelError(null);

        let cancellationSucceeded = false;

        try {
            const result = await cancelToken(
                id,
                trackingKey
            );

            cancellationSucceeded = true;

            // Preserve the cancelled token even if the
            // citizen navigates away during the request.
            const saved = saveToken(
                result.token,
                trackingKey,
                data.service?.name || "Unknown service"
            );

            if (!mounted.current) {
                return;
            }

            latestStatus.current = result.token.status;

            setData((previous) => ({
                ...previous,
                token: result.token,
                estimate: null
            }));

            setStorageFailed(!saved);
            setConfirmCancel(false);
            setError(null);
            setLastUpdatedAt(new Date().toISOString());
        } catch (error) {
            if (mounted.current) {
                setCancelError(
                    error.message ||
                    "Unable to cancel token"
                );
            }
        } finally {
            cancellationInProgress.current = false;

            if (mounted.current) {
                setCancelling(false);

                // A failed cancellation may mean that
                // another action changed the token status.
                if (!cancellationSucceeded) {
                    refreshToken();
                }
            }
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
            <p
                role="status"
                className="text-slate-600"
            >
                Loading token...
            </p>
        );
    }

    // Full-page error only when no successful response
    // has been received yet.
    if (error && !data) {
        return (
            <section className="mx-auto max-w-xl rounded-xl border border-red-200 bg-red-50 p-6">
                <h1 className="text-xl font-semibold text-red-800">
                    Unable to retrieve token
                </h1>

                <p
                    role="alert"
                    className="mt-3 text-sm text-red-700"
                >
                    {error}
                </p>

                <button
                    type="button"
                    onClick={refreshToken}
                    disabled={refreshing}
                    className="mt-5 rounded-lg bg-red-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                >
                    {refreshing
                        ? "Retrying..."
                        : "Try again"}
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

    const {
        token,
        service,
        counter,
        estimate
    } = data;

    const canCancel = CANCELLABLE_STATUSES.includes(
        token.status
    );

    const isStale = Boolean(error);

    return (
        <section className="mx-auto max-w-xl">
            {isStale && (
                <div
                    role="alert"
                    className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"
                >
                    <p className="font-semibold">
                        Unable to refresh token status
                    </p>

                    <p className="mt-1">
                        {error}
                    </p>

                    <p className="mt-1">
                        Showing the last successful update.
                        Your current queue status and waiting
                        time may have changed.
                    </p>
                </div>
            )}

            <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
                <p className="text-center text-sm font-medium uppercase tracking-widest text-slate-500">
                    Your token number
                </p>

                <h1 className="mt-3 text-center text-5xl font-bold tracking-tight text-slate-900">
                    {token.tokenNumber}
                </h1>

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
                        {STATUS_LABELS[token.status] ||
                            token.status}
                    </span>
                </div>

                <p className="mt-5 text-center text-sm text-slate-600">
                    {STATUS_MESSAGES[token.status]}
                </p>

                {/* WAITING: personal estimation */}

                {token.status === "WAITING" && (
                    <div className="mt-6 rounded-xl border border-blue-200 bg-blue-50 p-5">
                        <div className="text-center">
                            <p className="text-sm font-medium text-blue-700">
                                Estimated waiting time
                            </p>

                            <p className="mt-2 text-4xl font-bold text-blue-900">
                                {formatEstimatedWait(
                                    estimate?.estimatedWaitSeconds
                                )}
                            </p>

                            {isStale && (
                                <p className="mt-2 text-xs font-medium text-amber-700">
                                    Estimate may be outdated
                                </p>
                            )}
                        </div>

                        <div className="mt-5 grid grid-cols-2 gap-4 border-t border-blue-200 pt-4">
                            <div>
                                <p className="text-xs text-blue-700">
                                    People ahead
                                </p>

                                <p className="mt-1 text-2xl font-semibold text-blue-900">
                                    {estimate?.peopleAhead ?? "—"}
                                </p>

                                <p className="mt-1 text-xs text-blue-700">
                                    Same service only
                                </p>
                            </div>

                            <div>
                                <p className="text-xs text-blue-700">
                                    Typical service duration
                                </p>

                                <p className="mt-1 text-2xl font-semibold text-blue-900">
                                    {formatServiceDuration(
                                        service?.defaultDuration
                                    )}
                                </p>
                            </div>
                        </div>

                        {estimate?.estimatedAt && (
                            <p className="mt-4 text-xs text-blue-700">
                                Estimated at:{" "}
                                {formatUpdatedAt(
                                    estimate.estimatedAt
                                )}
                            </p>
                        )}

                        <p className="mt-3 text-xs leading-relaxed text-blue-700">
                            This estimate may increase or
                            decrease as queue conditions
                            change. It is not a guaranteed
                            service time.
                        </p>
                    </div>
                )}

                {/* CALLED / SERVING: counter assignment */}

                {["CALLED", "SERVING"].includes(
                    token.status
                ) && counter && (
                        <div className="mt-6 rounded-xl border border-blue-200 bg-blue-50 p-5 text-center">
                            <p className="text-sm font-medium text-blue-700">
                                {token.status === "CALLED"
                                    ? "Please proceed to"
                                    : "You are being served at"}
                            </p>

                            <p className="mt-2 text-3xl font-bold text-blue-900">
                                {counter.name}
                            </p>
                        </div>
                    )}

                {/* Status-specific elapsed timers */}

                {token.status === "WAITING" &&
                    token.createdAt && (
                        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                            <p className="text-sm font-medium text-slate-600">
                                Elapsed waiting time
                            </p>

                            <div className="mt-2">
                                <ElapsedTimer
                                    key={`${token._id}-waiting`}
                                    since={token.createdAt}
                                />
                            </div>
                        </div>
                    )}

                {token.status === "CALLED" &&
                    token.calledAt && (
                        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                            <p className="text-sm font-medium text-slate-600">
                                Time since called
                            </p>

                            <div className="mt-2">
                                <ElapsedTimer
                                    key={`${token._id}-called`}
                                    since={token.calledAt}
                                />
                            </div>
                        </div>
                    )}

                {token.status === "SERVING" &&
                    token.startedAt && (
                        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                            <p className="text-sm font-medium text-slate-600">
                                Elapsed service time
                            </p>

                            <div className="mt-2">
                                <ElapsedTimer
                                    key={`${token._id}-serving`}
                                    since={token.startedAt}
                                    expectedDuration={
                                        service?.defaultDuration
                                    }
                                />
                            </div>

                            <p className="mt-2 text-xs text-slate-500">
                                Typical service duration:{" "}
                                {formatServiceDuration(
                                    service?.defaultDuration
                                )}
                            </p>
                        </div>
                    )}

                {/* Token details */}

                <div className="mt-8 space-y-4 border-t border-slate-200 pt-6">
                    <div>
                        <p className="text-sm text-slate-500">
                            Selected service
                        </p>

                        <p className="mt-1 font-medium text-slate-900">
                            {service?.name ||
                                "Unknown service"}
                        </p>
                    </div>

                    <div>
                        <p className="text-sm text-slate-500">
                            Joined at
                        </p>

                        <p className="mt-1 font-medium text-slate-900">
                            {new Date(
                                token.createdAt
                            ).toLocaleString()}
                        </p>
                    </div>

                    {token.calledAt && (
                        <div>
                            <p className="text-sm text-slate-500">
                                Called at
                            </p>

                            <p className="mt-1 font-medium text-slate-900">
                                {new Date(
                                    token.calledAt
                                ).toLocaleString()}
                            </p>
                        </div>
                    )}

                    {token.startedAt && (
                        <div>
                            <p className="text-sm text-slate-500">
                                Service started at
                            </p>

                            <p className="mt-1 font-medium text-slate-900">
                                {new Date(
                                    token.startedAt
                                ).toLocaleString()}
                            </p>
                        </div>
                    )}

                    {token.completedAt && (
                        <div>
                            <p className="text-sm text-slate-500">
                                Completed at
                            </p>

                            <p className="mt-1 font-medium text-slate-900">
                                {new Date(
                                    token.completedAt
                                ).toLocaleString()}
                            </p>
                        </div>
                    )}

                    {token.cancelledAt && (
                        <div>
                            <p className="text-sm text-slate-500">
                                Cancelled at
                            </p>

                            <p className="mt-1 font-medium text-slate-900">
                                {new Date(
                                    token.cancelledAt
                                ).toLocaleString()}
                            </p>
                        </div>
                    )}

                    {token.noShowAt && (
                        <div>
                            <p className="text-sm text-slate-500">
                                Marked no-show at
                            </p>

                            <p className="mt-1 font-medium text-slate-900">
                                {new Date(
                                    token.noShowAt
                                ).toLocaleString()}
                            </p>
                        </div>
                    )}
                </div>

                {/* Refresh information */}

                <div className="mt-6 rounded-lg bg-slate-50 p-3 text-sm text-slate-500">
                    {lastUpdatedAt && (
                        <p>
                            Last updated:{" "}
                            {formatUpdatedAt(
                                lastUpdatedAt
                            )}
                        </p>
                    )}

                    <p className="mt-1">
                        {isTerminal
                            ? "Automatic updates stopped. This token is no longer active."
                            : "Automatically refreshes every 5 seconds."}
                    </p>
                </div>

                <button
                    type="button"
                    onClick={refreshToken}
                    disabled={cancelling || refreshing}
                    className="mt-4 w-full rounded-lg border border-slate-300 px-4 py-3 text-sm font-medium hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                    {refreshing
                        ? "Refreshing..."
                        : "Refresh status"}
                </button>

                {/* Cancellation */}

                {canCancel && (
                    <div className="mt-4">
                        {confirmCancel ? (
                            <div className="rounded-lg border border-red-200 bg-red-50 p-4">
                                <p className="text-sm font-medium text-red-800">
                                    Are you sure you want to
                                    cancel this token?
                                </p>

                                <p className="mt-2 text-sm text-red-700">
                                    You will lose your place
                                    in the queue.
                                </p>

                                <div className="mt-4 flex flex-wrap gap-3">
                                    <button
                                        type="button"
                                        onClick={handleCancel}
                                        disabled={cancelling}
                                        className="rounded-lg bg-red-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                                    >
                                        {cancelling
                                            ? "Cancelling..."
                                            : "Yes, cancel"}
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() =>
                                            setConfirmCancel(false)
                                        }
                                        disabled={cancelling}
                                        className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium disabled:opacity-50"
                                    >
                                        Keep token
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <button
                                type="button"
                                onClick={() =>
                                    setConfirmCancel(true)
                                }
                                className="w-full rounded-lg border border-red-200 px-4 py-3 text-sm font-medium text-red-700 hover:bg-red-50"
                            >
                                Cancel token
                            </button>
                        )}
                    </div>
                )}

                {cancelError && (
                    <p
                        role="alert"
                        className="mt-4 text-sm text-red-700"
                    >
                        {cancelError}
                    </p>
                )}
            </div>

            {/* Private tracking link */}

            <div className="mt-6 rounded-xl border border-slate-200 bg-white p-6">
                <h2 className="font-semibold text-slate-900">
                    Private tracking link
                </h2>

                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    Save this link to access your token
                    from another device that can reach
                    this application. Anyone with this
                    link can access your token, so keep
                    it private.
                </p>

                {storageFailed && (
                    <p
                        role="alert"
                        className="mt-3 text-sm text-amber-700"
                    >
                        Your browser could not save this
                        token. Keep a copy of the private
                        link before leaving.
                    </p>
                )}

                <input
                    readOnly
                    aria-label="Private tracking link"
                    value={getTrackingUrl(
                        id,
                        trackingKey
                    )}
                    onFocus={(event) =>
                        event.target.select()
                    }
                    className="mt-4 w-full rounded-lg border border-slate-300 bg-slate-50 p-3 text-sm text-slate-600"
                />

                <button
                    type="button"
                    onClick={copyTrackingLink}
                    className="mt-3 w-full rounded-lg bg-blue-700 px-4 py-3 text-sm font-medium text-white hover:bg-blue-800"
                >
                    Copy tracking link
                </button>

                {copyMessage && (
                    <p
                        role="status"
                        className="mt-3 text-sm text-slate-600"
                    >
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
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

const STAGES = ["WAITING", "CALLED", "SERVING", "COMPLETED"];

function TokenProgress({ status }) {
    const current = STAGES.indexOf(status);
    if (current < 0) return null;

    return (
        <ol className="progress" aria-label="Token progress">
            {STAGES.map((stage, index) => (
                <li
                    key={stage}
                    className={index <= current ? "reached" : ""}
                    aria-current={index === current ? "step" : undefined}
                >
                    {STATUS_LABELS[stage]}
                </li>
            ))}
        </ol>
    );
}

const STATUS_MESSAGES = {
    WAITING: "Keep this page open to see when you’re called.",
    CALLED: "It’s your turn. Go to your assigned counter now.",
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
                className="loading"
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
                    className="mt-5 btn secondary"
                >
                    {refreshing
                        ? "Retrying..."
                        : "Try again"}
                </button>

                <Link
                    to="/my-tokens"
                    className="ml-4 text-sm font-medium text-brand"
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

            <div className="panel sm:p-8" data-status={token.status}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="eyebrow">Your token</p>
                    <span className="badge text-sm" data-status={token.status} role="status">
                        {STATUS_LABELS[token.status] || token.status}
                    </span>
                </div>
                <h1 className="mt-3 text-5xl font-bold tracking-tight">
                    {token.tokenNumber}
                </h1>
                <p className="mt-2 text-lg font-semibold">
                    {service?.name || "Unknown service"}
                </p>
                <p className="mt-1 text-slate-600" aria-live="polite">
                    {STATUS_MESSAGES[token.status]}
                </p>
                <TokenProgress status={token.status} />

                {/* WAITING: personal estimation */}

                {token.status === "WAITING" && (
                    <div className="mt-6 border-y border-slate-200 py-5">
                        <div className="text-center">
                            <p className="text-sm font-medium text-brand">
                                Estimated waiting time
                            </p>

                            <p className="mt-1 text-3xl font-semibold text-brand-dark">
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

                        <div className="mt-5 grid grid-cols-2 gap-4 border-t border-slate-200 pt-4">
                            <div>
                                <p className="text-xs text-slate-600">
                                    People ahead
                                </p>

                                <p className="mt-1 text-2xl font-semibold text-brand-dark">
                                    {estimate?.peopleAhead ?? "—"}
                                </p>

                                <p className="mt-1 text-xs text-slate-600">
                                    Same service only
                                </p>
                            </div>

                            <div>
                                <p className="text-xs text-slate-600">
                                    Typical service duration
                                </p>

                                <p className="mt-1 text-2xl font-semibold text-brand-dark">
                                    {formatServiceDuration(
                                        service?.defaultDuration
                                    )}
                                </p>
                            </div>
                        </div>

                        {estimate?.estimatedAt && (
                            <p className="mt-4 text-xs text-slate-600">
                                Estimated at:{" "}
                                {formatUpdatedAt(
                                    estimate.estimatedAt
                                )}
                            </p>
                        )}

                        <p className="mt-3 text-xs leading-relaxed text-slate-600">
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
                        <div className="assignment">
                            <p className="text-sm font-medium">Assigned counter</p>

                            <p className="mt-1 text-3xl font-bold">
                                {counter.name}
                            </p>
                        </div>
                    )}

                {/* Status-specific elapsed timers */}

                {token.status === "WAITING" &&
                    token.createdAt && (
                        <div className="timer-row">
                            <p className="text-sm font-medium text-slate-600">
                                Elapsed waiting time
                            </p>

                            <div>
                                <ElapsedTimer
                                    key={`${token._id}-waiting`}
                                    since={token.createdAt}
                                />
                            </div>
                        </div>
                    )}

                {token.status === "CALLED" &&
                    token.calledAt && (
                        <div className="timer-row">
                            <p className="text-sm font-medium text-slate-600">
                                Time since called
                            </p>

                            <div>
                                <ElapsedTimer
                                    key={`${token._id}-called`}
                                    since={token.calledAt}
                                />
                            </div>
                        </div>
                    )}

                {token.status === "SERVING" &&
                    token.startedAt && (
                        <div className="timer-row">
                            <p className="text-sm font-medium text-slate-600">
                                Elapsed service time
                            </p>

                            <div>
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

                <div className="history">

                    <div>
                        <p className="text-sm text-slate-500">
                            Joined at
                        </p>

                        <p className="font-medium text-slate-900">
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

                            <p className="font-medium text-slate-900">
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

                            <p className="font-medium text-slate-900">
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

                            <p className="font-medium text-slate-900">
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

                            <p className="font-medium text-slate-900">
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

                            <p className="font-medium text-slate-900">
                                {new Date(
                                    token.noShowAt
                                ).toLocaleString()}
                            </p>
                        </div>
                    )}
                </div>

                {/* Refresh information */}

                <div className="border-t border-slate-200 pt-4 text-sm text-slate-500">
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
                    className="mt-4 w-full btn secondary refresh"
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
                                        className="btn danger"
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
                                        className="btn secondary"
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
                                className="w-full btn quiet-danger"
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

            <div className="mt-6 px-1">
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
                    className="mt-3 btn secondary"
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
                className="mt-6 block py-3 text-center text-sm font-medium text-brand hover:underline"
            >
                View my tokens
            </Link>
        </section>
    );
}
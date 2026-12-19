import {
    useState,
    useEffect,
    useRef,
    useCallback
} from "react";

import {
    useParams,
    useNavigate
} from "react-router-dom";

import {
    getCounter,
    callNextToken,
    startService,
    completeService,
    markNoShow
} from "../api";
import ElapsedTimer from "../components/ElapsedTimer";

const POLL_INTERVAL = 5000;

const STATUS_STYLES = {
    AVAILABLE: "bg-green-100 text-green-700",
    CALLING: "bg-amber-100 text-amber-700",
    BUSY: "bg-blue-100 text-blue-700",
    OFFLINE: "bg-slate-100 text-slate-600"
};

function CounterDetails({ counterName }) {
    const navigate = useNavigate();

    const [counter, setCounter] = useState(null);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState(null);
    const [actionError, setActionError] = useState(null);
    const [message, setMessage] = useState(null);
    const [pendingAction, setPendingAction] = useState(null);

    const actionInProgress = useRef(false);
    const activeRequest = useRef(null);

    const refreshCounter = useCallback(async () => {
        activeRequest.current?.abort();

        const controller = new AbortController();
        activeRequest.current = controller;

        try {
            const data = await getCounter(
                counterName,
                controller.signal
            );

            if (controller.signal.aborted) return;

            setCounter(data.counter);
            setLoadError(null);
        } catch (error) {
            if (controller.signal.aborted) return;

            setLoadError(error.message);
        } finally {
            if (!controller.signal.aborted) {
                setLoading(false);
            }
        }
    }, [counterName]);

    useEffect(() => {
        const initialRefresh = setTimeout(() => {
            refreshCounter();
        }, 0);

        const interval = setInterval(() => {
            if (!actionInProgress.current) {
                refreshCounter();
            }
        }, POLL_INTERVAL);

        return () => {
            clearTimeout(initialRefresh);
            clearInterval(interval);
            activeRequest.current?.abort();
        };
    }, [refreshCounter]);

    async function performAction(action) {
        if (
            actionInProgress.current ||
            !counter ||
            loadError
        ) {
            return;
        }

        if (
            action === "no-show" &&
            !window.confirm(
                "Mark this citizen as absent? This cannot be undone."
            )
        ) {
            return;
        }

        actionInProgress.current = true;
        activeRequest.current?.abort();

        setPendingAction(action);
        setActionError(null);
        setMessage(null);

        try {
            const tokenId = counter.activeToken?._id;

            switch (action) {
                case "call-next": {
                    const result = await callNextToken(counter._id);

                    setMessage(
                        result.token
                            ? `${result.token.tokenNumber} called successfully.`
                            : "No compatible waiting tokens."
                    );

                    break;
                }

                case "start":
                    await startService(tokenId);
                    setMessage("Service started.");
                    break;

                case "complete":
                    await completeService(tokenId);
                    setMessage("Service completed.");
                    break;

                case "no-show":
                    await markNoShow(tokenId);
                    setMessage("Token marked as no-show.");
                    break;

                default:
                    throw new Error("Unknown counter action.");
            }
        } catch (error) {
            setActionError(error.message);
        } finally {
            await refreshCounter();

            actionInProgress.current = false;
            setPendingAction(null);
        }
    }

    function exitCounter() {
        sessionStorage.removeItem("queueflow.counter");
        navigate("/counter");
    }

    if (loading) {
        return (
            <p className="py-12 text-center text-slate-500">
                Loading counter workspace...
            </p>
        );
    }

    if (!counter) {
        return (
            <section className="mx-auto max-w-lg py-12">
                <p role="alert" className="text-red-700">
                    {loadError || "Counter unavailable."}
                </p>

                <div className="mt-4 flex gap-4">
                    <button
                        onClick={refreshCounter}
                        className="rounded-lg bg-blue-600 px-4 py-2 text-white"
                    >
                        Retry
                    </button>

                    <button
                        onClick={exitCounter}
                        className="rounded-lg border px-4 py-2"
                    >
                        Back
                    </button>
                </div>
            </section>
        );
    }

    const { status, activeToken } = counter;

    const disabled =
        Boolean(pendingAction) || Boolean(loadError);

    return (
        <section className="mx-auto max-w-2xl py-10">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">

                <header className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                        <p className="text-sm text-slate-500">
                            Counter workspace
                        </p>

                        <h1 className="mt-1 text-3xl font-bold text-slate-900">
                            {counter.name}
                        </h1>
                    </div>

                    <span
                        className={`rounded-full px-3 py-1 text-sm font-medium ${STATUS_STYLES[status]}`}
                    >
                        {status}
                    </span>
                </header>

                {loadError && (
                    <div
                        role="alert"
                        className="mt-6 rounded-lg bg-amber-50 p-4 text-sm text-amber-800"
                    >
                        Connection or refresh failed. Counter information
                        may be outdated. Actions are disabled until the
                        connection is restored.

                        <p className="mt-1">{loadError}</p>
                    </div>
                )}

                <div className="mt-5">
                    <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                        Supported services
                    </p>

                    <div className="mt-2 flex flex-wrap gap-2">
                        {counter.supportedServices.map((service) => (
                            <span
                                key={service._id}
                                className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700"
                            >
                                {service.name}
                            </span>
                        ))}
                    </div>
                </div>

                <div className="mt-8 rounded-xl bg-slate-50 p-8 text-center">

                    {status === "OFFLINE" ? (
                        <>
                            <h2 className="text-xl font-semibold">
                                Counter offline
                            </h2>

                            <p className="mt-2 text-sm text-slate-500">
                                This counter is currently inactive.
                            </p>
                        </>
                    ) : activeToken ? (
                        <>
                            <p className="text-sm text-slate-500">
                                {status === "CALLING"
                                    ? "Currently called"
                                    : "Currently serving"}
                            </p>

                            <h2 className="mt-3 text-4xl font-bold tracking-tight text-slate-900">
                                {activeToken.tokenNumber}
                            </h2>
                            <p className="mt-2 text-lg font-medium text-slate-700">
                                {activeToken.serviceId?.name || "Unknown service"}
                            </p>

                            <p className="mt-3 text-sm text-slate-600">
                                {status === "CALLING"
                                    ? "Waiting for citizen to arrive"
                                    : "Service in progress"}
                            </p>
                            {status === "CALLING" && (
                                <ElapsedTimer
                                    key={`${activeToken._id}-calling`}
                                    since={activeToken.calledAt}
                                    label="Waiting for citizen"
                                />
                            )}

                            {status === "BUSY" && (
                                <ElapsedTimer
                                    key={`${activeToken._id}-serving`}
                                    since={activeToken.startedAt}
                                    label="Service elapsed time"
                                    expectedDuration={
                                        activeToken.serviceId?.defaultDuration
                                    }
                                />
                            )}
                        </>
                    ) : (
                        <>
                            <h2 className="text-xl font-semibold text-slate-900">
                                Ready for next citizen
                            </h2>

                            <p className="mt-2 text-sm text-slate-500">
                                No active token
                            </p>
                        </>
                    )}
                </div>

                <div className="mt-6">

                    {status === "AVAILABLE" && (
                        <button
                            disabled={disabled}
                            onClick={() => performAction("call-next")}
                            className="w-full rounded-lg bg-blue-600 px-4 py-3 font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                        >
                            {pendingAction === "call-next"
                                ? "Calling..."
                                : "Call next token"}
                        </button>
                    )}

                    {status === "CALLING" && (
                        <div className="grid grid-cols-2 gap-3">
                            <button
                                disabled={disabled}
                                onClick={() => performAction("start")}
                                className="rounded-lg bg-blue-600 px-4 py-3 font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                            >
                                {pendingAction === "start"
                                    ? "Starting..."
                                    : "Start service"}
                            </button>

                            <button
                                disabled={disabled}
                                onClick={() => performAction("no-show")}
                                className="rounded-lg border border-red-300 px-4 py-3 font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                            >
                                {pendingAction === "no-show"
                                    ? "Updating..."
                                    : "No-show"}
                            </button>
                        </div>
                    )}

                    {status === "BUSY" && (
                        <button
                            disabled={disabled}
                            onClick={() => performAction("complete")}
                            className="w-full rounded-lg bg-green-600 px-4 py-3 font-medium text-white hover:bg-green-700 disabled:opacity-50"
                        >
                            {pendingAction === "complete"
                                ? "Completing..."
                                : "Complete service"}
                        </button>
                    )}

                </div>

                {message && (
                    <p
                        role="status"
                        className="mt-4 rounded-lg bg-blue-50 p-3 text-sm text-blue-700"
                    >
                        {message}
                    </p>
                )}

                {actionError && (
                    <p
                        role="alert"
                        className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700"
                    >
                        {actionError}
                    </p>
                )}

                <footer className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5">
                    <p className="text-xs text-slate-500">
                        Automatically refreshed every 5 seconds
                    </p>

                    <div className="flex gap-4">
                        <button
                            onClick={refreshCounter}
                            disabled={Boolean(pendingAction)}
                            className="text-sm font-medium text-blue-600 disabled:opacity-50"
                        >
                            Refresh
                        </button>

                        <button
                            onClick={exitCounter}
                            disabled={Boolean(pendingAction)}
                            className="text-sm font-medium text-slate-600 disabled:opacity-50"
                        >
                            Exit counter
                        </button>
                    </div>
                </footer>

            </div>
        </section>
    );
}

export default function CounterWorkspace() {
    const { counterId } = useParams();

    return (
        <CounterDetails
            key={counterId}
            counterName={counterId}
        />
    );
}
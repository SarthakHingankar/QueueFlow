import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import { createToken } from "../api";

import {
    saveToken,
    getTrackingPath
} from "../tokenStorage";

import {
    formatEstimatedWait,
    formatServiceDuration
} from "../formatters";

export default function ServiceCard({
    service,
    stale = false
}) {
    const navigate = useNavigate();

    const [joining, setJoining] = useState(false);
    const [error, setError] = useState(null);

    const joiningRef = useRef(false);

    async function handleJoin() {
        if (
            joiningRef.current ||
            !service.available ||
            stale
        ) {
            return;
        }

        joiningRef.current = true;

        setJoining(true);
        setError(null);

        try {
            const { token, trackingKey } =
                await createToken(service._id);

            saveToken(
                token,
                trackingKey,
                service.name
            );

            navigate(
                getTrackingPath(
                    token._id,
                    trackingKey
                )
            );
        } catch (error) {
            setError(
                error.message ||
                "Unable to join the queue"
            );
        } finally {
            joiningRef.current = false;
            setJoining(false);
        }
    }

    const joinDisabled =
        !service.available ||
        joining ||
        stale;

    return (
        <article className="flex h-full flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between gap-3">
                <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                        {service.code}
                    </p>

                    <h2 className="mt-1 text-lg font-semibold text-slate-900">
                        {service.name}
                    </h2>
                </div>

                <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${stale
                            ? "bg-amber-100 text-amber-700"
                            : service.available
                                ? "bg-green-100 text-green-700"
                                : "bg-slate-100 text-slate-600"
                        }`}
                >
                    {stale
                        ? "Outdated"
                        : service.available
                            ? "Available"
                            : "Unavailable"}
                </span>
            </div>

            {service.description && (
                <p className="mt-3 text-sm leading-relaxed text-slate-600">
                    {service.description}
                </p>
            )}

            <div className="mt-5 rounded-lg bg-slate-50 p-4">
                <p className="text-sm font-medium text-slate-600">
                    Estimated waiting time
                </p>

                <p className="mt-1 text-2xl font-bold text-slate-900">
                    {formatEstimatedWait(
                        service.estimatedWaitSeconds
                    )}
                </p>

                {stale && (
                    <p className="mt-1 text-xs text-amber-700">
                        Based on the last successful
                        update
                    </p>
                )}
            </div>

            <dl className="mt-4 grid grid-cols-2 gap-4">
                <div>
                    <dt className="text-xs text-slate-500">
                        Waiting for this service
                    </dt>

                    <dd className="mt-1 text-lg font-semibold text-slate-900">
                        {service.peopleAhead ?? "—"}
                    </dd>
                </div>

                <div>
                    <dt className="text-xs text-slate-500">
                        Typical service duration
                    </dt>

                    <dd className="mt-1 text-lg font-semibold text-slate-900">
                        {formatServiceDuration(
                            service.defaultDuration
                        )}
                    </dd>
                </div>

                <div>
                    <dt className="text-xs text-slate-500">
                        Compatible active counters
                    </dt>

                    <dd className="mt-1 text-lg font-semibold text-slate-900">
                        {service.activeCounterCount}
                    </dd>
                </div>
            </dl>

            {!service.available &&
                service.unavailableReason && (
                    <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
                        {service.unavailableReason}
                    </p>
                )}

            {error && (
                <p
                    role="alert"
                    className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700"
                >
                    {error}
                </p>
            )}

            <div className="mt-auto pt-5">
                <button
                    type="button"
                    onClick={handleJoin}
                    disabled={joinDisabled}
                    className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
                >
                    {joining
                        ? "Joining..."
                        : stale
                            ? "Refresh required"
                            : service.available
                                ? "Join queue"
                                : "Unavailable"}
                </button>
            </div>
        </article>
    );
}
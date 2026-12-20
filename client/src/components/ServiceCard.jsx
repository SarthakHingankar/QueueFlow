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
        <article className="panel flex h-full flex-col">
            <div className="flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="eyebrow text-slate-500">{service.code}</p>
                    <span
                        className="badge shrink-0"
                        data-status={stale ? "STALE" : service.available ? "AVAILABLE" : "UNAVAILABLE"}
                    >
                        {stale
                            ? "Outdated"
                            : service.available
                                ? "Available"
                                : "Unavailable"}
                    </span>
                </div>
                <h2 className="mt-2 text-lg font-semibold leading-snug">
                    {service.name}
                </h2>
                {service.description && (
                    <p className="mt-2 text-sm leading-relaxed text-slate-600">
                        {service.description}
                    </p>
                )}
            </div>

            <div className="mt-5 border-t border-slate-200 pt-4">
                <p className="text-sm font-medium text-slate-600">
                    Estimated waiting time
                </p>

                <p className="mt-1 text-2xl font-semibold tracking-tight text-brand-dark">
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

            <dl className="facts">
                <div>
                    <dt>
                        People waiting
                    </dt>

                    <dd>
                        {service.peopleAhead ?? "—"}
                    </dd>
                </div>

                <div>
                    <dt>
                        Typical duration
                    </dt>

                    <dd>
                        {formatServiceDuration(
                            service.defaultDuration
                        )}
                    </dd>
                </div>

                <div>
                    <dt>
                        Active counters
                    </dt>

                    <dd>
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

            <div className="pt-5">
                <button
                    type="button"
                    onClick={handleJoin}
                    aria-label={service.available && !stale && !joining ? `Join queue for ${service.name}` : undefined}
                    disabled={joinDisabled}
                    className="w-full btn primary"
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
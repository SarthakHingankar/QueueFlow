import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import { createToken } from "../api.js";

import {
    saveToken,
    getTrackingPath
} from "../tokenStorage.js";

export default function ServiceCard({ service }) {
    const navigate = useNavigate();

    const [joining, setJoining] = useState(false);
    const [error, setError] = useState(null);

    const joiningRef = useRef(false);

    const durationMinutes = Math.ceil(
        service.defaultDuration / 60
    );

    async function handleJoin() {
        if (!service.available || joiningRef.current) {
            return;
        }

        joiningRef.current = true;
        setJoining(true);
        setError(null);

        try {
            const { token, trackingKey } = await createToken(
                service._id
            );

            saveToken(token, trackingKey, service.name);

            navigate(
                getTrackingPath(token._id, trackingKey)
            );
        } catch (error) {
            setError(error.message);
        } finally {
            joiningRef.current = false;
            setJoining(false);
        }
    }

    return (
        <article className="flex flex-col rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold tracking-wider text-slate-500">
                    {service.code}
                </span>

                <span
                    className={`rounded-full px-3 py-1 text-xs font-medium ${service.available
                            ? "bg-green-50 text-green-700"
                            : "bg-red-50 text-red-700"
                        }`}
                >
                    {service.available ? "Available" : "Unavailable"}
                </span>
            </div>

            <h2 className="mt-4 text-lg font-semibold text-slate-900">
                {service.name}
            </h2>

            <p className="mt-2 flex-1 text-sm leading-relaxed text-slate-600">
                {service.description}
            </p>

            <div className="mt-6 space-y-2 border-t border-slate-100 pt-4 text-sm">
                <div className="flex justify-between gap-3">
                    <span className="text-slate-500">
                        Typical service duration
                    </span>

                    <span className="font-medium text-slate-900">
                        {durationMinutes} min
                    </span>
                </div>

                <div className="flex justify-between gap-3">
                    <span className="text-slate-500">
                        Active counters
                    </span>

                    <span className="font-medium text-slate-900">
                        {service.activeCounterCount}
                    </span>
                </div>
            </div>

            {!service.available && (
                <p className="mt-4 text-sm text-red-700">
                    {service.unavailableReason}
                </p>
            )}

            {error && (
                <p role="alert" className="mt-4 text-sm text-red-700">
                    {error}
                </p>
            )}

            <button
                onClick={handleJoin}
                disabled={!service.available || joining}
                className="mt-6 w-full rounded-lg bg-blue-700 px-4 py-3 text-sm font-medium text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
                {joining ? "Joining queue..." : "Join queue"}
            </button>
        </article>
    );
}
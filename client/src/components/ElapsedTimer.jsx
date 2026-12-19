import { useEffect, useState } from "react";

function formatElapsed(seconds) {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const remainingSeconds = seconds % 60;

    const pad = (value) => String(value).padStart(2, "0");

    if (hours > 0) {
        return `${pad(hours)}:${pad(minutes)}:${pad(remainingSeconds)}`;
    }

    return `${pad(minutes)}:${pad(remainingSeconds)}`;
}

export default function ElapsedTimer({
    since,
    label,
    expectedDuration
}) {
    const [now, setNow] = useState(() => Date.now());

    useEffect(() => {
        const interval = setInterval(() => {
            setNow(Date.now());
        }, 1000);

        return () => clearInterval(interval);
    }, []);

    if (!since) return null;

    const elapsed = Math.max(
        0,
        Math.floor((now - new Date(since).getTime()) / 1000)
    );

    const overdue =
        Number.isFinite(expectedDuration) &&
        expectedDuration > 0 &&
        elapsed > expectedDuration;

    return (
        <div className="mt-5 border-t border-slate-200 pt-5">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                {label}
            </p>

            <p
                className={`mt-2 text-3xl font-semibold tabular-nums ${overdue ? "text-amber-700" : "text-slate-900"
                    }`}
            >
                {formatElapsed(elapsed)}
            </p>

            {Number.isFinite(expectedDuration) &&
                expectedDuration > 0 && (
                    <p className="mt-1 text-xs text-slate-500">
                        Expected duration: {formatElapsed(expectedDuration)}
                    </p>
                )}

            {overdue && (
                <p className="mt-2 text-xs font-medium text-amber-700">
                    Expected service duration exceeded
                </p>
            )}
        </div>
    );
}
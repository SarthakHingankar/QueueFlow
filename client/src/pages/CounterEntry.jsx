import { useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { getCounter } from "../api";

export default function CounterEntry() {
    const navigate = useNavigate();

    const [name, setName] = useState(
        () => sessionStorage.getItem("queueflow.counter") || ""
    );

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);

    const submitting = useRef(false);

    async function handleSubmit(event) {
        event.preventDefault();

        if (submitting.current) return;

        const counterName = name.trim().toUpperCase();

        if (!counterName) {
            setError("Please enter a counter ID.");
            return;
        }

        submitting.current = true;
        setLoading(true);
        setError(null);

        try {
            const { counter } = await getCounter(counterName);

            if (!counter.isActive) {
                setError("This counter is currently offline.");
                return;
            }

            if (!counter.name) {
                setError("Invalid counter name.");
                return;
            }

            const counterId = counter.name.replace(/^Counter\s+/i, "C");

            sessionStorage.setItem(
                "queueflow.counter",
                counterId
            );

            navigate(
                `/counter/${encodeURIComponent(counterId)}`
            );
        } catch (error) {
            setError(error.message);
        } finally {
            submitting.current = false;
            setLoading(false);
        }
    }

    return (
        <section className="mx-auto max-w-md py-12">
            <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
                <h1 className="text-2xl font-bold text-slate-900">
                    Counter workspace
                </h1>

                <p className="mt-2 text-sm text-slate-600">
                    Enter your assigned counter ID to continue.
                </p>

                <form
                    onSubmit={handleSubmit}
                    className="mt-8 space-y-5"
                >
                    <div>
                        <label
                            htmlFor="counter-name"
                            className="block text-sm font-medium text-slate-700"
                        >
                            Counter ID
                        </label>

                        <input
                            id="counter-name"
                            value={name}
                            onChange={(event) =>
                                setName(event.target.value)
                            }
                            placeholder="e.g. C1"
                            autoComplete="off"
                            maxLength={50}
                            required
                            disabled={loading}
                            className="mt-2 w-full rounded-lg border border-slate-300 px-4 py-3 uppercase outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                        />
                    </div>

                    {error && (
                        <p
                            role="alert"
                            className="rounded-lg bg-red-50 p-3 text-sm text-red-700"
                        >
                            {error}
                        </p>
                    )}

                    <button
                        type="submit"
                        disabled={loading}
                        className="w-full rounded-lg bg-blue-600 px-4 py-3 font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                        {loading ? "Checking counter..." : "Enter counter"}
                    </button>
                </form>

                <p className="mt-6 text-center text-xs text-slate-500">
                    QueueFlow · Citizen Service Centre
                </p>
            </div>
        </section>
    );
}
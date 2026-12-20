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
        <section className="mx-auto max-w-md sm:py-12">
            <div className="panel sm:p-8">
                <p className="eyebrow mb-3">Staff access</p>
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
                            className="mt-2 w-full rounded-lg border border-slate-300 px-4 py-3 uppercase"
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
                        className="w-full btn primary"
                    >
                        {loading ? "Checking counter..." : "Enter counter"}
                    </button>
                </form>
            </div>
        </section>
    );
}
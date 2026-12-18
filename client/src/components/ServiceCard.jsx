export default function ServiceCard({ service }) {
    const durationMinutes = Math.ceil(
        service.defaultDuration / 60
    );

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
        </article>
    );
}
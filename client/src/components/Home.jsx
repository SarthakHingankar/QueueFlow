import { Link } from "react-router-dom";

export default function Home() {
    return (
        <section className="py-12 sm:py-20">
            <p className="mb-4 text-sm font-semibold uppercase tracking-widest text-blue-700">
                Citizen Service Centre
            </p>

            <h1 className="max-w-3xl text-4xl font-bold tracking-tight text-slate-900 sm:text-6xl">
                Less waiting. Better service.
            </h1>

            <p className="mt-6 max-w-xl text-lg leading-relaxed text-slate-600">
                Browse citizen services and check their availability
                before visiting the service centre.
            </p>

            <Link
                to="/services"
                className="mt-8 inline-flex rounded-lg bg-blue-700 px-6 py-3 font-medium text-white hover:bg-blue-800"
            >
                Browse services
            </Link>

            <div className="mt-16 grid gap-6 sm:grid-cols-3">
                <div className="rounded-xl border border-slate-200 bg-white p-6">
                    <h2 className="font-semibold text-slate-900">
                        Choose a service
                    </h2>
                    <p className="mt-2 text-sm text-slate-600">
                        Find the assistance you need.
                    </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-6">
                    <h2 className="font-semibold text-slate-900">
                        Check availability
                    </h2>
                    <p className="mt-2 text-sm text-slate-600">
                        See which services are accepting citizens.
                    </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-6">
                    <h2 className="font-semibold text-slate-900">
                        Plan your visit
                    </h2>
                    <p className="mt-2 text-sm text-slate-600">
                        Check service information before travelling.
                    </p>
                </div>
            </div>
        </section>
    );
}
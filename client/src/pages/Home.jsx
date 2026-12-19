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
                Browse citizen services, join a queue remotely and
                track your token without creating an account.
            </p>

            <div className="mt-8 flex flex-wrap gap-3">
                <Link
                    to="/services"
                    className="rounded-lg bg-blue-700 px-6 py-3 font-medium text-white hover:bg-blue-800"
                >
                    Browse services
                </Link>

                <Link
                    to="/my-tokens"
                    className="rounded-lg border border-slate-300 bg-white px-6 py-3 font-medium text-slate-700 hover:bg-slate-100"
                >
                    My tokens
                </Link>
            </div>

            <div className="mt-16 grid gap-6 sm:grid-cols-3">
                <div className="rounded-xl border border-slate-200 bg-white p-6">
                    <h2 className="font-semibold text-slate-900">
                        Choose a service
                    </h2>

                    <p className="mt-2 text-sm text-slate-600">
                        Find the assistance you need and check availability.
                    </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-6">
                    <h2 className="font-semibold text-slate-900">
                        Join the queue
                    </h2>

                    <p className="mt-2 text-sm text-slate-600">
                        Generate your token remotely without registration.
                    </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-6">
                    <h2 className="font-semibold text-slate-900">
                        Track your token
                    </h2>

                    <p className="mt-2 text-sm text-slate-600">
                        Check your status and return to saved tokens at any time.
                    </p>
                </div>
            </div>
        </section>
    );
}
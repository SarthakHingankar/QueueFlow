import { Link, NavLink, Outlet } from "react-router-dom";

export default function Layout() {
    return (
        <div className="flex min-h-dvh flex-col">
            <button
                className="skip"
                onClick={() => document.getElementById("main").focus()}
            >
                Skip to content
            </button>
            <header className="border-b border-slate-200 bg-white">
                <nav className="shell navigation" aria-label="Main">
                    <Link to="/" className="brand">
                        <img src="/favicon.svg" alt="" width="34" height="34" />
                        QueueFlow
                    </Link>
                    <div className="citizen-links">
                        <NavLink to="/" end>Home</NavLink>
                        <NavLink to="/services">Services</NavLink>
                        <NavLink to="/my-tokens">My tokens</NavLink>
                    </div>
                    <div className="staff-links">
                        <NavLink to="/counter">Counter</NavLink>
                        <NavLink to="/admin">Admin</NavLink>
                    </div>
                </nav>
            </header>
            <main id="main" tabIndex={-1} className="shell flex-1 py-7 sm:py-10">
                <Outlet />
            </main>
            <footer className="border-t border-slate-200 text-sm text-slate-500">
                <div className="shell flex flex-wrap justify-between gap-2 py-5">
                    <span className="font-semibold">QueueFlow</span>
                    <span>Citizen Service Centre · Demo</span>
                </div>
            </footer>
        </div>
    );
}

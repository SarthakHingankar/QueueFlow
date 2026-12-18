import { Link, NavLink, Outlet } from "react-router-dom";

export default function Layout() {
    function navClass({ isActive }) {
        return isActive
            ? "font-medium text-blue-700"
            : "text-slate-600 hover:text-slate-900";
    }

    return (
        <div className="flex min-h-screen flex-col bg-slate-50">
            <header className="border-b border-slate-200 bg-white">
                <nav className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
                    <Link
                        to="/"
                        className="text-xl font-bold text-slate-900"
                    >
                        QueueFlow
                    </Link>

                    <div className="flex items-center gap-6 text-sm">
                        <NavLink to="/" end className={navClass}>
                            Home
                        </NavLink>

                        <NavLink to="/services" className={navClass}>
                            Services
                        </NavLink>
                    </div>
                </nav>
            </header>

            <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10">
                <Outlet />
            </main>

            <footer className="border-t border-slate-200 px-6 py-5 text-center text-sm text-slate-500">
                QueueFlow — Citizen Service Centre Demo
            </footer>
        </div>
    );
}
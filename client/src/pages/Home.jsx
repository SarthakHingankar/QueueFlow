import { Link } from "react-router-dom";

const steps = [
    ["Choose a service", "Check availability and compare estimated waiting times."],
    ["Get your token", "Join the queue and save your private tracking link."],
    ["Follow your turn", "Watch your status and go to your assigned counter when called."]
];

export default function Home() {
    return (
        <section>
            <div className="intro">
                <div>
                    <p className="eyebrow">Citizen Service Centre</p>
                    <h1>Join the queue<br /><span className="text-brand">before you arrive.</span></h1>
                    <p className="max-w-md text-lg leading-relaxed text-slate-600">
                        Check wait times, get a token and track your turn from anywhere. No account needed.
                    </p>
                    <div className="mt-7 flex flex-wrap gap-3">
                        <Link to="/services" className="btn primary">
                            Browse services
                            <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M4 12h16m-7-7 7 7-7 7"/>
                            </svg>
                        </Link>
                        <Link to="/my-tokens" className="btn secondary">My tokens</Link>
                    </div>
                </div>
                <img src="/centre.svg" alt="" width="560" height="360" />
            </div>
            <div className="border-t border-slate-200 pt-8 sm:pt-10">
                <h2 className="text-xl font-semibold">How it works</h2>
                <ol className="steps">
                    {steps.map(([title, body], index) => (
                        <li key={title}>
                            <span aria-hidden="true">{index + 1}</span>
                            <div>
                                <h3 className="font-semibold">{title}</h3>
                                <p className="mt-1 text-sm leading-relaxed text-slate-600">{body}</p>
                            </div>
                        </li>
                    ))}
                </ol>
            </div>
        </section>
    );
}

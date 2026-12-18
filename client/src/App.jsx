import { useEffect, useState } from "react";

export default function App() {
  const [status, setStatus] = useState("Checking connection...");

  useEffect(() => {
    fetch("/api/health")
      .then((response) => {
        if (!response.ok) {
          throw new Error("Backend unavailable");
        }

        return response.json();
      })
      .then((data) => {
        setStatus(`Database: ${data.database}`);
      })
      .catch(() => {
        setStatus("Connection failed");
      });
  }, []);

  return (
    <main className="min-h-screen flex items-center justify-center bg-slate-100">
      <div className="rounded-xl bg-white p-8 shadow-md">
        <h1 className="text-3xl font-bold">QueueFlow</h1>
        <p className="mt-2 text-slate-500">
          Government Citizen Service Centre
        </p>
        <p className="mt-6 font-medium">{status}</p>
      </div>
    </main>
  );
}
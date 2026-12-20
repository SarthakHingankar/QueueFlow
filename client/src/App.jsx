import {
  BrowserRouter,
  Routes,
  Route,
  Link
} from "react-router-dom";

import Layout from "./components/Layout.jsx";

import Home from "./pages/Home.jsx";
import Services from "./pages/Services.jsx";
import Token from "./pages/Token.jsx";
import MyTokens from "./pages/MyTokens.jsx";
import CounterEntry from "./pages/CounterEntry.jsx";
import CounterWorkspace from "./pages/CounterWorkspace.jsx";
import Admin from "./pages/Admin.jsx";

function NotFound() {
  return (
    <section className="py-20 text-center">
      <h1 className="text-4xl font-bold text-slate-900">
        404
      </h1>

      <p className="mt-4 text-slate-600">
        The requested page could not be found.
      </p>

      <Link
        to="/"
        className="mt-6 inline-block font-medium text-blue-700 hover:underline"
      >
        Return home
      </Link>
    </section>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route
            index
            element={<Home />}
          />

          <Route
            path="services"
            element={<Services />}
          />

          <Route
            path="token/:id"
            element={<Token />}
          />

          <Route
            path="my-tokens"
            element={<MyTokens />}
          />

          <Route
            path="counter"
            element={<CounterEntry />}
          />

          <Route
            path="counter/:counterId"
            element={<CounterWorkspace />}
          />

          <Route
            path="admin"
            element={<Admin />}
          />

          <Route
            path="*"
            element={<NotFound />}
          />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
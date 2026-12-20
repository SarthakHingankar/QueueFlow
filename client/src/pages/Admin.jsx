import {
    useEffect,
    useState,
    useRef,
    useCallback
} from "react";

import {
    getOffice,
    updateOffice,
    getAllServices,
    createService,
    updateService,
    getCounters,
    createCounter,
    updateCounter,
    getQueueOverview
} from "../api.js";

import {
    formatServiceDuration,
    formatUpdatedAt
} from "../formatters.js";

const INPUT_CLASS =
    "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-100";

const BUTTON_CLASS =
    "rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50";

const SECONDARY_BUTTON_CLASS =
    "rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50";

const PANEL_CLASS =
    "rounded-xl border border-slate-200 bg-white p-5 sm:p-6";

const LABEL_CLASS =
    "mb-1 block text-sm font-medium text-slate-700";

function StatusBadge({ status }) {
    const styles = {
        AVAILABLE: "bg-green-100 text-green-700",
        ACTIVE: "bg-green-100 text-green-700",
        CALLING: "bg-blue-100 text-blue-700",
        BUSY: "bg-amber-100 text-amber-700",
        OFFLINE: "bg-slate-100 text-slate-600",
        INACTIVE: "bg-slate-100 text-slate-600"
    };

    return (
        <span
            className={`inline-block rounded-full px-2.5 py-1 text-xs font-medium ${styles[status] ||
                "bg-slate-100 text-slate-600"
                }`}
        >
            {status}
        </span>
    );
}

function ErrorMessage({ error }) {
    if (!error) {
        return null;
    }

    return (
        <p
            role="alert"
            className="rounded-lg bg-red-50 p-3 text-sm text-red-700"
        >
            {error}
        </p>
    );
}

function OfficeForm({ office, onSave, disabled }) {
    const [officeName, setOfficeName] = useState(
        office.officeName
    );

    const [acceptingTokens, setAcceptingTokens] =
        useState(office.acceptingTokens);

    function handleSubmit(event) {
        event.preventDefault();

        onSave(
            () => updateOffice({
                officeName: officeName.trim(),
                acceptingTokens
            }),
            "Office configuration updated"
        );
    }

    return (
        <section className={PANEL_CLASS}>
            <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-xl font-semibold text-slate-900">
                    Office configuration
                </h2>

                <StatusBadge
                    status={
                        office.acceptingTokens
                            ? "ACTIVE"
                            : "INACTIVE"
                    }
                />
            </div>

            <form
                onSubmit={handleSubmit}
                className="mt-5 space-y-4"
            >
                <label className="block">
                    <span className={LABEL_CLASS}>
                        Office name
                    </span>

                    <input
                        required
                        maxLength={120}
                        value={officeName}
                        disabled={disabled}
                        onChange={(event) =>
                            setOfficeName(event.target.value)
                        }
                        className={INPUT_CLASS}
                    />
                </label>

                <label className="flex items-center gap-3 text-sm font-medium text-slate-700">
                    <input
                        type="checkbox"
                        checked={acceptingTokens}
                        disabled={disabled}
                        onChange={(event) =>
                            setAcceptingTokens(
                                event.target.checked
                            )
                        }
                        className="h-4 w-4 accent-blue-600"
                    />

                    Accept new tokens
                </label>

                <p className="text-sm text-slate-500">
                    Disabling new tokens does not interrupt
                    existing queues or services in progress.
                </p>

                <button
                    type="submit"
                    disabled={disabled}
                    className={BUTTON_CLASS}
                >
                    Save office settings
                </button>
            </form>
        </section>
    );
}

function ServiceForm({
    service,
    onSave,
    onClose,
    disabled
}) {
    const editing = Boolean(service);

    const [name, setName] = useState(
        service?.name ?? ""
    );

    const [code, setCode] = useState(
        service?.code ?? ""
    );

    const [description, setDescription] = useState(
        service?.description ?? ""
    );

    const [duration, setDuration] = useState(
        service?.defaultDuration ?? 300
    );

    const [isActive, setIsActive] = useState(
        service?.isActive ?? true
    );

    function handleSubmit(event) {
        event.preventDefault();

        const payload = {
            name: name.trim(),
            description: description.trim(),
            defaultDuration: Number(duration),
            isActive
        };

        if (!editing) {
            payload.code = code.trim().toUpperCase();
        }

        onSave(
            () => editing
                ? updateService(service._id, payload)
                : createService(payload),

            editing
                ? "Service updated"
                : "Service created",

            onClose
        );
    }

    return (
        <form
            onSubmit={handleSubmit}
            className="mt-5 space-y-4 rounded-xl border border-blue-200 bg-blue-50/50 p-4"
        >
            <h3 className="font-semibold text-slate-900">
                {editing
                    ? "Edit service"
                    : "Create service"}
            </h3>

            <div className="grid gap-4 sm:grid-cols-2">
                <label className="block">
                    <span className={LABEL_CLASS}>
                        Service name
                    </span>

                    <input
                        required
                        maxLength={120}
                        value={name}
                        disabled={disabled}
                        onChange={(event) =>
                            setName(event.target.value)
                        }
                        className={INPUT_CLASS}
                    />
                </label>

                <label className="block">
                    <span className={LABEL_CLASS}>
                        Service code
                    </span>

                    <input
                        required
                        maxLength={12}
                        pattern="[A-Za-z0-9]+"
                        value={code}
                        disabled={disabled || editing}
                        onChange={(event) =>
                            setCode(
                                event.target.value.toUpperCase()
                            )
                        }
                        className={INPUT_CLASS}
                    />
                </label>
            </div>

            <label className="block">
                <span className={LABEL_CLASS}>
                    Description
                </span>

                <textarea
                    rows={3}
                    maxLength={500}
                    value={description}
                    disabled={disabled}
                    onChange={(event) =>
                        setDescription(event.target.value)
                    }
                    className={INPUT_CLASS}
                />
            </label>

            <label className="block">
                <span className={LABEL_CLASS}>
                    Default service duration (seconds)
                </span>

                <input
                    type="number"
                    required
                    min={1}
                    max={86400}
                    step={1}
                    value={duration}
                    disabled={disabled}
                    onChange={(event) =>
                        setDuration(event.target.value)
                    }
                    className={INPUT_CLASS}
                />

                <span className="mt-1 block text-xs text-slate-500">
                    {formatServiceDuration(Number(duration))}
                </span>
            </label>

            <label className="flex items-center gap-3 text-sm font-medium text-slate-700">
                <input
                    type="checkbox"
                    checked={isActive}
                    disabled={disabled}
                    onChange={(event) =>
                        setIsActive(event.target.checked)
                    }
                    className="h-4 w-4 accent-blue-600"
                />

                Active service
            </label>

            <div className="flex flex-wrap gap-3">
                <button
                    type="submit"
                    disabled={disabled}
                    className={BUTTON_CLASS}
                >
                    {editing
                        ? "Save changes"
                        : "Create service"}
                </button>

                <button
                    type="button"
                    disabled={disabled}
                    onClick={onClose}
                    className={SECONDARY_BUTTON_CLASS}
                >
                    Cancel
                </button>
            </div>
        </form>
    );
}

function CounterForm({
    counter,
    services,
    onSave,
    onClose,
    disabled
}) {
    const editing = Boolean(counter);

    const [name, setName] = useState(
        counter?.name ?? ""
    );

    const [supportedServices, setSupportedServices] =
        useState(
            counter?.supportedServices.map(String) ?? []
        );

    const [isActive, setIsActive] = useState(
        counter?.isActive ?? true
    );

    function toggleService(id) {
        setSupportedServices((previous) =>
            previous.includes(id)
                ? previous.filter((item) => item !== id)
                : [...previous, id]
        );
    }

    function handleSubmit(event) {
        event.preventDefault();

        if (supportedServices.length === 0) {
            return;
        }

        const payload = {
            supportedServices,
            isActive
        };

        if (!editing) {
            payload.name = name.trim();
        }

        onSave(
            () => editing
                ? updateCounter(counter._id, payload)
                : createCounter(payload),

            editing
                ? "Counter updated"
                : "Counter created",

            onClose
        );
    }

    return (
        <form
            onSubmit={handleSubmit}
            className="mt-5 space-y-4 rounded-xl border border-blue-200 bg-blue-50/50 p-4"
        >
            <h3 className="font-semibold text-slate-900">
                {editing
                    ? "Edit counter"
                    : "Create counter"}
            </h3>

            <label className="block">
                <span className={LABEL_CLASS}>
                    Counter name
                </span>

                <input
                    required
                    placeholder="Counter 6"
                    pattern="Counter [1-9][0-9]{0,5}"
                    value={name}
                    disabled={disabled || editing}
                    onChange={(event) =>
                        setName(event.target.value)
                    }
                    className={INPUT_CLASS}
                />

                <span className="mt-1 block text-xs text-slate-500">
                    Use the format Counter 6, Counter 7, etc.
                </span>
            </label>

            <fieldset disabled={disabled}>
                <legend className={LABEL_CLASS}>
                    Supported services
                </legend>

                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    {services.map((service) => (
                        <label
                            key={service._id}
                            className="flex items-start gap-3 rounded-lg border border-slate-200 bg-white p-3 text-sm"
                        >
                            <input
                                type="checkbox"
                                checked={supportedServices.includes(
                                    service._id
                                )}
                                onChange={() =>
                                    toggleService(service._id)
                                }
                                className="mt-0.5 h-4 w-4 accent-blue-600"
                            />

                            <span>
                                <span className="font-medium text-slate-800">
                                    {service.code}
                                </span>

                                {" — "}
                                {service.name}

                                {!service.isActive && (
                                    <span className="block text-xs text-slate-500">
                                        Inactive service
                                    </span>
                                )}
                            </span>
                        </label>
                    ))}
                </div>
            </fieldset>

            {supportedServices.length === 0 && (
                <p className="text-sm text-amber-700">
                    Select at least one supported service.
                </p>
            )}

            <label className="flex items-center gap-3 text-sm font-medium text-slate-700">
                <input
                    type="checkbox"
                    checked={isActive}
                    disabled={disabled}
                    onChange={(event) =>
                        setIsActive(event.target.checked)
                    }
                    className="h-4 w-4 accent-blue-600"
                />

                Active counter
            </label>

            <div className="flex flex-wrap gap-3">
                <button
                    type="submit"
                    disabled={
                        disabled ||
                        supportedServices.length === 0
                    }
                    className={BUTTON_CLASS}
                >
                    {editing
                        ? "Save changes"
                        : "Create counter"}
                </button>

                <button
                    type="button"
                    disabled={disabled}
                    onClick={onClose}
                    className={SECONDARY_BUTTON_CLASS}
                >
                    Cancel
                </button>
            </div>
        </form>
    );
}

function StatCard({ label, value }) {
    return (
        <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-sm text-slate-500">
                {label}
            </p>

            <p className="mt-2 text-3xl font-bold text-slate-900">
                {value}
            </p>
        </div>
    );
}

export default function Admin() {
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [saving, setSaving] = useState(false);

    const [loadError, setLoadError] = useState(null);
    const [actionError, setActionError] = useState(null);
    const [message, setMessage] = useState("");

    const [updatedAt, setUpdatedAt] = useState(null);

    const [serviceEditor, setServiceEditor] =
        useState(null);

    const [counterEditor, setCounterEditor] =
        useState(null);

    const mounted = useRef(false);
    const activeRequest = useRef(null);
    const actionInProgress = useRef(false);

    const refreshAdmin = useCallback(async () => {
        if (
            !mounted.current ||
            activeRequest.current ||
            actionInProgress.current
        ) {
            return;
        }

        const controller = new AbortController();

        activeRequest.current = controller;

        setRefreshing(true);

        try {
            const [
                officeResult,
                serviceResult,
                counterResult,
                queueResult
            ] = await Promise.all([
                getOffice(controller.signal),
                getAllServices(controller.signal),
                getCounters(controller.signal),
                getQueueOverview(controller.signal)
            ]);

            if (
                controller.signal.aborted ||
                !mounted.current ||
                activeRequest.current !== controller
            ) {
                return;
            }

            setData({
                office: officeResult.office,
                services: serviceResult.services,
                counters: counterResult.counters,
                queue: queueResult
            });

            setUpdatedAt(new Date().toISOString());
            setLoadError(null);
        } catch (error) {
            if (
                !controller.signal.aborted &&
                mounted.current &&
                activeRequest.current === controller
            ) {
                setLoadError(
                    error.message ||
                    "Unable to load administration data"
                );

                // Stop remaining requests if one failed.
                controller.abort();
            }
        } finally {
            if (activeRequest.current === controller) {
                activeRequest.current = null;

                if (mounted.current) {
                    setLoading(false);
                    setRefreshing(false);
                }
            }
        }
    }, []);

    useEffect(() => {
        mounted.current = true;

        const initialRefresh = setTimeout(
            refreshAdmin,
            0
        );

        return () => {
            mounted.current = false;

            clearTimeout(initialRefresh);

            activeRequest.current?.abort();
            activeRequest.current = null;
        };
    }, [refreshAdmin]);

    async function runAction(
        action,
        successMessage,
        onSuccess
    ) {
        if (
            actionInProgress.current ||
            loadError
        ) {
            return;
        }

        actionInProgress.current = true;

        activeRequest.current?.abort();
        activeRequest.current = null;

        setRefreshing(false);
        setSaving(true);
        setActionError(null);
        setMessage("");

        try {
            await action();

            if (!mounted.current) {
                return;
            }

            setMessage(successMessage);

            onSuccess?.();
        } catch (error) {
            if (mounted.current) {
                setActionError(
                    error.message ||
                    "Unable to save changes"
                );
            }
        } finally {
            actionInProgress.current = false;

            if (mounted.current) {
                setSaving(false);

                await refreshAdmin();
            }
        }
    }

    if (loading) {
        return (
            <p role="status" className="text-slate-600">
                Loading administration dashboard...
            </p>
        );
    }

    if (!data) {
        return (
            <section className="mx-auto max-w-xl space-y-4">
                <h1 className="text-2xl font-bold text-slate-900">
                    Administration
                </h1>

                <ErrorMessage error={loadError} />

                <button
                    type="button"
                    onClick={refreshAdmin}
                    disabled={refreshing}
                    className={BUTTON_CLASS}
                >
                    {refreshing
                        ? "Loading..."
                        : "Try again"}
                </button>
            </section>
        );
    }

    const {
        office,
        services,
        counters,
        queue
    } = data;

    const disabled =
        saving ||
        refreshing ||
        Boolean(loadError);

    const serviceMap = new Map(
        services.map((service) => [
            service._id,
            service
        ])
    );

    return (
        <section className="space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold text-slate-900">
                        Administration
                    </h1>

                    <p className="mt-2 text-slate-600">
                        Manage office operations, services
                        and counter configurations.
                    </p>
                </div>

                <button
                    type="button"
                    onClick={refreshAdmin}
                    disabled={refreshing || saving}
                    className={SECONDARY_BUTTON_CLASS}
                >
                    {refreshing
                        ? "Refreshing..."
                        : "Refresh dashboard"}
                </button>
            </div>

            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                Demonstration environment. Administration
                endpoints are not authenticated.
                Do not expose this application publicly.
            </div>

            {updatedAt && (
                <p className="text-sm text-slate-500">
                    Last updated:{" "}
                    {formatUpdatedAt(updatedAt)}
                    {" — "}
                    Refresh manually to update operational
                    statistics.
                </p>
            )}

            {loadError && (
                <div className="space-y-2">
                    <ErrorMessage error={loadError} />

                    <p className="text-sm text-amber-700">
                        Showing previous data. Refresh
                        successfully before making changes.
                    </p>
                </div>
            )}

            <ErrorMessage error={actionError} />

            {message && (
                <p
                    role="status"
                    className="rounded-lg bg-green-50 p-3 text-sm text-green-700"
                >
                    {message}
                </p>
            )}

            {saving && (
                <p
                    role="status"
                    className="text-sm text-blue-700"
                >
                    Saving changes...
                </p>
            )}

            {/* Operational overview */}

            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <StatCard
                    label="Waiting tokens"
                    value={queue.totalWaiting ?? "—"}
                />

                <StatCard
                    label="Called tokens"
                    value={queue.totalCalled ?? "—"}
                />

                <StatCard
                    label="Being served"
                    value={queue.totalServing ?? "—"}
                />

                <StatCard
                    label="Active counters"
                    value={
                        counters.filter(
                            (counter) => counter.isActive
                        ).length
                    }
                />
            </div>

            {/* Office configuration */}

            <OfficeForm
                key={`${office.officeName}:${office.acceptingTokens}`}
                office={office}
                onSave={runAction}
                disabled={disabled}
            />

            {/* Service management */}

            <section className={PANEL_CLASS}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h2 className="text-xl font-semibold text-slate-900">
                            Services
                        </h2>

                        <p className="mt-1 text-sm text-slate-500">
                            {
                                services.filter(
                                    (service) => service.isActive
                                ).length
                            }{" "}
                            active of {services.length} total
                        </p>
                    </div>

                    <button
                        type="button"
                        disabled={disabled}
                        onClick={() =>
                            setServiceEditor("new")
                        }
                        className={BUTTON_CLASS}
                    >
                        Add service
                    </button>
                </div>

                {serviceEditor === "new" && (
                    <ServiceForm
                        key="new-service"
                        onSave={runAction}
                        onClose={() =>
                            setServiceEditor(null)
                        }
                        disabled={disabled}
                    />
                )}

                <div className="mt-4 divide-y divide-slate-200">
                    {services.length === 0 && (
                        <p className="py-4 text-sm text-slate-500">
                            No services configured.
                        </p>
                    )}

                    {services.map((service) => (
                        <div
                            key={service._id}
                            className="py-4"
                        >
                            <div className="flex flex-wrap items-center justify-between gap-4">
                                <div className="min-w-0 flex-1">
                                    <h3 className="font-medium text-slate-900">
                                        {service.name}
                                    </h3>

                                    <p className="mt-1 text-sm text-slate-500">
                                        {service.code}
                                        {" · "}
                                        {formatServiceDuration(
                                            service.defaultDuration
                                        )}
                                        {" · "}
                                        {service.activeCounterCount}
                                        {" active counters"}
                                    </p>

                                    {service.description && (
                                        <p className="mt-1 text-sm text-slate-600">
                                            {service.description}
                                        </p>
                                    )}
                                </div>

                                <StatusBadge
                                    status={
                                        service.isActive
                                            ? "ACTIVE"
                                            : "INACTIVE"
                                    }
                                />

                                <button
                                    type="button"
                                    disabled={disabled}
                                    onClick={() =>
                                        setServiceEditor(
                                            service._id
                                        )
                                    }
                                    className={SECONDARY_BUTTON_CLASS}
                                >
                                    Edit
                                </button>
                            </div>

                            {serviceEditor === service._id && (
                                <ServiceForm
                                    key={service._id}
                                    service={service}
                                    onSave={runAction}
                                    onClose={() =>
                                        setServiceEditor(null)
                                    }
                                    disabled={disabled}
                                />
                            )}
                        </div>
                    ))}
                </div>
            </section>

            {/* Counter management */}

            <section className={PANEL_CLASS}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h2 className="text-xl font-semibold text-slate-900">
                            Counters
                        </h2>

                        <p className="mt-1 text-sm text-slate-500">
                            Configure supported services
                            and counter availability.
                        </p>
                    </div>

                    <button
                        type="button"
                        disabled={disabled}
                        onClick={() =>
                            setCounterEditor("new")
                        }
                        className={BUTTON_CLASS}
                    >
                        Add counter
                    </button>
                </div>

                {counterEditor === "new" && (
                    <CounterForm
                        key="new-counter"
                        services={services}
                        onSave={runAction}
                        onClose={() =>
                            setCounterEditor(null)
                        }
                        disabled={disabled}
                    />
                )}

                <div className="mt-4 divide-y divide-slate-200">
                    {counters.length === 0 && (
                        <p className="py-4 text-sm text-slate-500">
                            No counters configured.
                        </p>
                    )}

                    {counters.map((counter) => {
                        const occupied = Boolean(
                            counter.activeToken
                        );

                        return (
                            <div
                                key={counter._id}
                                className="py-4"
                            >
                                <div className="flex flex-wrap items-center justify-between gap-4">
                                    <div className="min-w-0 flex-1">
                                        <h3 className="font-medium text-slate-900">
                                            {counter.name}
                                        </h3>

                                        <div className="mt-2 flex flex-wrap gap-1.5">
                                            {counter.supportedServices.map(
                                                (id) => (
                                                    <span
                                                        key={id}
                                                        className="rounded bg-slate-100 px-2 py-1 text-xs text-slate-600"
                                                    >
                                                        {
                                                            serviceMap.get(
                                                                id
                                                            )?.code ??
                                                            "Unknown"
                                                        }
                                                    </span>
                                                )
                                            )}
                                        </div>

                                        {occupied && (
                                            <p className="mt-2 text-sm text-slate-600">
                                                Active token:{" "}
                                                {
                                                    counter.activeToken
                                                        .tokenNumber
                                                }
                                            </p>
                                        )}
                                    </div>

                                    <StatusBadge
                                        status={counter.status}
                                    />

                                    <button
                                        type="button"
                                        disabled={
                                            disabled ||
                                            occupied
                                        }
                                        onClick={() =>
                                            setCounterEditor(
                                                counter._id
                                            )
                                        }
                                        className={SECONDARY_BUTTON_CLASS}
                                    >
                                        {occupied
                                            ? "Occupied"
                                            : "Edit"}
                                    </button>
                                </div>

                                {counterEditor === counter._id &&
                                    !occupied && (
                                        <CounterForm
                                            key={counter._id}
                                            counter={counter}
                                            services={services}
                                            onSave={runAction}
                                            onClose={() =>
                                                setCounterEditor(null)
                                            }
                                            disabled={disabled}
                                        />
                                    )}
                            </div>
                        );
                    })}
                </div>
            </section>
        </section>
    );
}
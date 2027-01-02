(() => {
    if (typeof window === "undefined") return;
    const LONGEST_WAIT_MS = 4000;
    const RELOADED_KEY = "jsengineIsolationReload";
    const WAITING_ATTRIBUTE = "data-waits-for-isolation";
    const WAITING_STYLE = `[${WAITING_ATTRIBUTE}] body > * { visibility: hidden !important; }`;
    const page = document.documentElement, ownScript = document.currentScript, workers = navigator.serviceWorker;
    const isFramed = window.top !== window;

    const hasReloaded = () => {
        try {
            const value = sessionStorage.getItem(RELOADED_KEY);
            sessionStorage.removeItem(RELOADED_KEY);
            return value !== null;
        } catch {
            return true;
        }
    };

    const noteReload = () => {
        try {
            sessionStorage.setItem(RELOADED_KEY, "once");
            return sessionStorage.getItem(RELOADED_KEY) !== null;
        } catch {
            return false;
        }
    };

    let letGameStart;
    const startGameOnceSettled = () => {
        const style = document.createElement("style");
        style.textContent = WAITING_STYLE;
        document.head.append(style);
        page.setAttribute(WAITING_ATTRIBUTE, "");
        window.jsengineIsolationSettled = new Promise(done => {
            letGameStart = () => {
                page.removeAttribute(WAITING_ATTRIBUTE);
                style.remove();
                done();
            };
        });
    };

    const reload = () => {
        if (letGameStart === undefined) startGameOnceSettled();
        location.reload();
    };

    window.coi = {quiet: true, ...window.coi, shouldRegister: () => false, coepDegrade: () => !isFramed, doReload: reload};

    const wasReloaded = hasReloaded();
    if (window.crossOriginIsolated !== false || !window.isSecureContext || !workers || isFramed || workers.controller || wasReloaded) return;

    const registered = workers.register(ownScript.src).then(() => workers.ready);
    if (ownScript.dataset.reload === "never") {
        registered.catch(() => undefined);
        return;
    }
    startGameOnceSettled();
    const tooLate = new Promise((_, giveUp) => setTimeout(giveUp, LONGEST_WAIT_MS));
    Promise.race([registered, tooLate]).then(() => noteReload() ? reload() : letGameStart(), letGameStart);
})();

import {WINDOW_CLOSE_REQUEST_EVENT} from "../../engine/hostWindow/desktopWindowRoutes";
import {connectWorldWorker} from "./worldWorkerPage";
import type {WorldDisplay} from "./worldDisplay";
import {projectPathsIn, siteFolderOf, takeDevDataAssetsChanges} from "./devReload";
import {requestedRasterWorkersFromQuery} from "./pageQueryParameters";
import {installDomInput} from "./domInput";
import {DomUiHost} from "./domUiHost";
import type {DomUiHostDisplay} from "./domUiHost";
import type {PageHostFeature} from "./pageHostFeature";

declare const JSENGINE_DEV_RELOAD: boolean;

export type PageDisplay = WorldDisplay & DomUiHostDisplay;

export type PageDisplayFactory = (container: HTMLElement, search: string) => PageDisplay;

const NO_PAGE_HOST_FEATURES: readonly PageHostFeature[] = [];

export function startWorldPage(workerUrl: string, name: string, createDisplay: PageDisplayFactory, features: readonly PageHostFeature[] = NO_PAGE_HOST_FEATURES): void {
    const play = document.getElementById("play")!;
    play.addEventListener("click", () => {
        play.remove();
        for (const feature of features) feature.unlock?.();
        start(workerUrl, name, createDisplay, features);
    }, {once: true});
}

function start(workerUrl: string, name: string, createDisplay: PageDisplayFactory, features: readonly PageHostFeature[]): void {
    const container = document.getElementById("terminal")!;
    const display = createDisplay(container, location.search);
    const uiHost = new DomUiHost(container, display);
    const worker = new Worker(workerUrl, {type: "module"});
    const page = connectWorldWorker(display, worker, {
        name,
        requestedRasterWorkers: requestedRasterWorkersFromQuery(location.search),
        query: location.search,
        onQuit: () => window.close(),
        uiHost,
    });
    installDomInput(container, {sink: page.input, cellArea: () => display.cellArea(), copyText: () => uiHost.copyText});
    const uninstalls: (() => void)[] = [];
    for (const feature of features) uninstalls.push(feature.install({container, page}));
    page.onClose(() => {
        for (const uninstall of uninstalls) uninstall();
    });
    window.addEventListener("pagehide", () => page.exit());
    window.addEventListener(WINDOW_CLOSE_REQUEST_EVENT, event => {
        if (page.requestQuit()) event.preventDefault();
    });
    if (typeof JSENGINE_DEV_RELOAD === "undefined" || !JSENGINE_DEV_RELOAD) return;
    const siteFolder = siteFolderOf(workerUrl, location.href);
    takeDevDataAssetsChanges(window, change => page.reloadDataAssets(projectPathsIn(siteFolder, change.paths)));
}

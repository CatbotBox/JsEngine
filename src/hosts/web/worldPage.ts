import {startsByItself} from "../../engine/project/pageAutostart";
import {WINDOW_CLOSE_REQUEST_EVENT} from "../../engine/hostWindow/desktopWindowRoutes";
import type {WindowCloseAnswer} from "../../engine/hostWindow/desktopWindowRoutes";
import type {LeaveConfirmation, QuitRequestAnswer} from "../../engine/platform/platform";
import {connectWorldWorker, displayBackendOf} from "./worldWorkerPage";
import type {WorldWorkerPage} from "./worldWorkerPage";
import type {WorldDisplay} from "./worldDisplay";
import {projectPathsIn, siteFolderOf, takeDevDataAssetsChanges} from "./devReload";
import {requestedRasterWorkersFromQuery} from "./pageQueryParameters";
import {canvasContentCheck} from "./canvasContentCheck";
import {installDomInput} from "./domInput";
import {DomUiHost} from "./domUiHost";
import type {DomUiHostDisplay} from "./domUiHost";
import {closeUnclaimedAudioContext, PLAY_ELEMENT_ID, takeEarlyClick} from "./earlyPageStart";
import {focusGameWithPage} from "./embeddedFocus";
import type {FocusContainer, FocusView} from "./embeddedFocus";
import {pageFileVersions, versionedUrl} from "./fileVersions";
import type {FileVersions} from "./fileVersions";
import {FirstFrameSignal} from "./firstFrameSignal";
import {forgetQueryParameter} from "./pageAddress";
import type {PageHostFeature} from "./pageHostFeature";
import {takeLaunchKey} from "./pageLaunchKey";
import {reloadOnceForUpdate, takeStartAgain} from "./pageUpdateReload";
import {PROJECT_ASSET_MANIFEST_FILE} from "./projectAssetManifest";
import {asksForPixelsBackend, gpuStartupFallbackNotice, pageSessionStorage, reloadWithPixelsBackend, showGpuDeviceLostNotice, takeGpuDeviceLostNotice} from "./gpuDeviceLostReload";

declare const JSENGINE_DEV_RELOAD: boolean;

export type PageDisplay = WorldDisplay & DomUiHostDisplay & {readonly canvas: HTMLCanvasElement; dispose(): void};

export type PageDisplayFactory = (container: HTMLElement, search: string) => PageDisplay;

export interface WorldPageLaunch {
    readonly workerUrl: string;
    readonly createDisplay: PageDisplayFactory;
}

const NO_PAGE_HOST_FEATURES: readonly PageHostFeature[] = [];
const NO_GPU_STARTUP_FALLBACK = undefined;
const PAGE_HIDE_EVENT = "pagehide";
const FOCUS_HINT_ELEMENT_ID = "focus-hint";

export const WORKER_ANSWER_WAIT_MS = 1000;
export const LEAVE_PROMPT_TEXT = "There are unsaved changes.";
const BEFORE_UNLOAD_EVENT = "beforeunload";

export interface LeavingEvent {
    readonly detail?: unknown;
    returnValue?: unknown;

    preventDefault(): void;
}

export interface LeavingWindow {
    addEventListener(type: string, listener: (event: LeavingEvent) => void): void;
    removeEventListener(type: string, listener: (event: LeavingEvent) => void): void;
    close(): void;
}

type LeavingPage = Pick<WorldWorkerPage, "requestQuit" | "onQuitAnswer" | "onLeaveConfirmation" | "onClose">;
type CloseAnswerCallback = (answer: WindowCloseAnswer) => void;

function noHostAnswer(): void {
}

function closeAnswerCallbackOf(event: LeavingEvent): CloseAnswerCallback {
    return typeof event.detail === "function" ? event.detail as CloseAnswerCallback : noHostAnswer;
}

export class PageLeaving {
    private pendingAnswer: CloseAnswerCallback | undefined;
    private answerWait: ReturnType<typeof setTimeout> | undefined;
    private guarding = false;
    private readonly guard = (event: LeavingEvent): void => {
        event.preventDefault();
        event.returnValue = LEAVE_PROMPT_TEXT;
    };

    public constructor(private readonly window: LeavingWindow, private readonly answerWaitMs: number = WORKER_ANSWER_WAIT_MS) {
    }

    public get guarded(): boolean {
        return this.guarding;
    }

    public follow(page: LeavingPage): () => void {
        const closeRequested = (event: LeavingEvent): void => this.closeRequested(event, page);
        this.window.addEventListener(WINDOW_CLOSE_REQUEST_EVENT, closeRequested);
        page.onQuitAnswer(answer => this.answered(answer));
        page.onLeaveConfirmation(confirmation => this.confirmLeaving(confirmation));
        page.onClose(() => this.confirmLeaving("allow"));
        return () => this.window.removeEventListener(WINDOW_CLOSE_REQUEST_EVENT, closeRequested);
    }

    public quit(): void {
        this.confirmLeaving("allow");
        if (this.pendingAnswer === undefined) this.window.close();
        else this.answer("close");
    }

    private closeRequested(event: LeavingEvent, page: LeavingPage): void {
        if (!page.requestQuit()) return;
        event.preventDefault();
        this.pendingAnswer = closeAnswerCallbackOf(event);
        this.stopWaiting();
        this.answerWait = setTimeout(() => this.answer("quitting"), this.answerWaitMs);
    }

    private answered(answer: QuitRequestAnswer): void {
        if (answer === "asking") this.stopWaiting();
        else this.answer(answer);
    }

    private answer(answer: WindowCloseAnswer): void {
        this.stopWaiting();
        const pending = this.pendingAnswer;
        this.pendingAnswer = undefined;
        pending?.(answer);
    }

    private stopWaiting(): void {
        if (this.answerWait !== undefined) clearTimeout(this.answerWait);
        this.answerWait = undefined;
    }

    private confirmLeaving(confirmation: LeaveConfirmation): void {
        const guarding = confirmation === "confirm";
        if (guarding === this.guarding) return;
        this.guarding = guarding;
        if (guarding) this.window.addEventListener(BEFORE_UNLOAD_EVENT, this.guard);
        else this.window.removeEventListener(BEFORE_UNLOAD_EVENT, this.guard);
    }
}

function watchesNoFrames(): void {
}

function keepsFocus(): void {
}

function warnOnConsole(notice: string): void {
    console.warn(notice);
}

type PageStart = "clicked" | "clickedEarly" | "autostarted";

interface WorldPageRun {
    readonly name: string;
    readonly features: readonly PageHostFeature[];
    readonly pageStart: PageStart;
    readonly firstFrame: FirstFrameSignal;
    readonly launchKeyOrNone: string | undefined;
    readonly fileVersions: FileVersions;
}

export function startWorldPage(
    workerUrl: string, name: string, createDisplay: PageDisplayFactory, features: readonly PageHostFeature[] = NO_PAGE_HOST_FEATURES, gpuStartupFallbackOrNone?: WorldPageLaunch,
): void {
    const play = document.getElementById(PLAY_ELEMENT_ID)!, keyAtLoadOrNone = takeLaunchKey(document);
    const startAs = (pageStart: PageStart): void => {
        play.remove();
        start({workerUrl, createDisplay}, {
            name,
            features,
            pageStart,
            firstFrame: new FirstFrameSignal(window),
            launchKeyOrNone: keyAtLoadOrNone ?? takeLaunchKey(document),
            fileVersions: pageFileVersions(document),
        }, gpuStartupFallbackOrNone);
    };
    const deviceLostNotice = takeGpuDeviceLostNotice(pageSessionStorage());
    const clickedEarly = takeEarlyClick(window), startsAgain = takeStartAgain(pageSessionStorage()), autostarted = startsAgain || startsByItself(location.search);
    if (autostarted || clickedEarly) {
        if (deviceLostNotice !== undefined) warnOnConsole(deviceLostNotice);
        if (autostarted) document.getElementById(FOCUS_HINT_ELEMENT_ID)?.remove();
        startAs(autostarted ? "autostarted" : "clickedEarly");
        return;
    }
    showGpuDeviceLostNotice(play, deviceLostNotice, warnOnConsole);
    play.addEventListener("click", () => startAs("clicked"), {once: true});
    play.focus();
}

function unlockFeatures({features, pageStart}: WorldPageRun): void {
    for (const feature of features) {
        if (pageStart === "clicked") feature.unlock?.();
        else feature.unlockOnceAllowed?.();
    }
    closeUnclaimedAudioContext(window);
}

function start(launch: WorldPageLaunch, run: WorldPageRun, gpuStartupFallbackOrNone: WorldPageLaunch | undefined): void {
    unlockFeatures(run);
    const container = document.getElementById("terminal")!;
    const display = launch.createDisplay(container, location.search);
    const uiHost = new DomUiHost(container, display);
    const worker = new Worker(versionedUrl(launch.workerUrl, run.fileVersions[launch.workerUrl]), {type: "module"});
    const leaving = new PageLeaving(window);
    const startFallback = (fallback: WorldPageLaunch, message: string): void => {
        warnOnConsole(gpuStartupFallbackNotice(message));
        tearDown();
        display.dispose();
        uiHost.dispose();
        start(fallback, run, NO_GPU_STARTUP_FALLBACK);
    };
    const gpuDeviceLost = (message: string): void => {
        if (run.launchKeyOrNone === undefined || gpuStartupFallbackOrNone === undefined) {
            reloadWithPixelsBackend(message, location, pageSessionStorage(), warnOnConsole);
            return;
        }
        page.stop();
        startFallback(gpuStartupFallbackOrNone, message);
    };
    let stopWatchingFrames = watchesNoFrames;
    const page = connectWorldWorker(display, worker, {
        name: run.name,
        requestedRasterWorkers: requestedRasterWorkersFromQuery(location.search),
        query: location.search,
        launchKeyOrNone: run.launchKeyOrNone,
        assetListVersionOrNone: run.fileVersions[PROJECT_ASSET_MANIFEST_FILE],
        onFramesSettled: () => stopWatchingFrames = run.firstFrame.sendOnceVisible(canvasContentCheck(display.canvas)),
        onQuit: () => leaving.quit(),
        onReloadForUpdate: version => void reloadOnceForUpdate(version, location, pageSessionStorage()),
        onForgetQueryParameter: name => forgetQueryParameter(window, name),
        ...(asksForPixelsBackend(location.search) ? {} : {onGpuDeviceLost: gpuDeviceLost}),
        ...(gpuStartupFallbackOrNone === undefined ? {} : {onGpuStartupFailure: (message: string) => startFallback(gpuStartupFallbackOrNone, message)}),
        uiHost,
    });
    const stopFollowing = leaving.follow(page);
    const uninstallInput = installDomInput(container, {sink: page.input, cellArea: () => display.cellArea(), copyText: () => uiHost.copyText});
    const stopFocusing = run.pageStart === "autostarted" ? focusGameWithPage(window as FocusView, container as FocusContainer, () => display.focus()) : keepsFocus;
    const exitOnPageHide = (): void => page.exit();
    const tearDown = (): void => {
        stopFollowing();
        uninstallInput();
        stopFocusing();
        window.removeEventListener(PAGE_HIDE_EVENT, exitOnPageHide);
    };
    const uninstalls: (() => void)[] = [];
    for (const feature of run.features) uninstalls.push(feature.install({container, page}));
    page.onClose(() => {
        stopWatchingFrames();
        for (const uninstall of uninstalls) uninstall();
    });
    window.addEventListener(PAGE_HIDE_EVENT, exitOnPageHide);
    document.documentElement.dataset.renderBackend = displayBackendOf(display);
    if (typeof JSENGINE_DEV_RELOAD === "undefined" || !JSENGINE_DEV_RELOAD) return;
    const siteFolder = siteFolderOf(launch.workerUrl, location.href);
    takeDevDataAssetsChanges(window, change => page.reloadDataAssets(projectPathsIn(siteFolder, change.paths)));
}

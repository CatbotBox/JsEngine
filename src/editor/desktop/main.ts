import {app, BrowserWindow, crashReporter, dialog, Menu, protocol, screen, session, shell} from "electron";
import type {Details, GPUFeatureStatus, NativeImage} from "electron";
import {existsSync, mkdtempSync, readdirSync, readFileSync, rmSync} from "fs";
import {access, mkdtemp, readdir, readFile, rm, stat, writeFile} from "fs/promises";
import {tmpdir} from "os";
import {isAbsolute, join, relative, sep} from "path";
import {contentTypeOf, distFileFor, ISOLATION_HEADERS, respondToSaveData} from "../../hosts/desktop";
import {isDesktopSaveDataPath} from "../../engine/saveData";
import {DESKTOP_FULLSCREEN_PATH} from "../../engine/hostWindow";
import {MS_PER_SECOND} from "../../engine/math/units";
import {quitGracefullyOnClose, rememberGameWindowPlacement, respondToFullscreen, restoredGameWindowPlacement, toggleFullscreenOnShortcut} from "./gameWindowHost";
import type {GameWindowPlacement} from "../project/gameWindowPlacement";
import {FINGERPRINT_PARAMETER} from "../project/projectServerApi";
import {certificateFingerprint, sameFingerprint} from "./certificateFingerprints";
import {createProjectServer, SharedBuilds} from "./projectServer";
import {distSiteResponder} from "./projectShareListener";
import {
    DEFAULT_SHARE_HOST,
    LaterPairingCodes,
    SHARE_BUILDS_FLAG,
    SHARE_HOST_FLAG,
    SHARE_PAGE_FLAG,
    SHARE_PORT_FLAG,
    SHARE_PROJECT_FLAG,
    SHARE_TLS_CERT_FLAG,
    SHARE_TLS_KEY_FLAG,
    startProjectSharing,
} from "./projectSharing";
import type {ProjectSharingSettings, ShareTlsFiles} from "./projectSharing";
import {locateBun} from "./projectToolchain";
import {renderBackendMatches, requestedRenderBackend} from "./smokeBackend";
import {editorSmokeFlows, recoverEditor} from "./editorSmokeFlows";
import {runSmokeFlows, selectFlows, smokeFlowsPassed} from "./smokeFlowRunner";
import type {SmokeFile, SmokeFlow, SmokeFlowResult, SmokeHost, SmokeRegion, SmokeViewport} from "./smokeFlows";
import type {SmokeClock} from "./smokeUi";
import {nextZoomFactor, storedZoomFactor, WINDOW_ZOOM_PATH, ZOOM_FACTORS, zoomCommandOf, zoomFactorOfText, zoomSettingsText} from "../project/windowZoom";
import {boundsOfDockWindowFeatures, clampedScreenBounds, DOCK_WINDOW_BACKGROUND, DOCK_WINDOW_URL, isDockWindowName} from "../project/dockWindows";
import type {DockBounds} from "../../engine/ui/dock/dockLayout";
import {EDITOR_VIEWPORT_HOOK, hookSelector} from "../project/editorUiHooks";
import {BITMAP_BYTES_PER_PIXEL, bitmapWidthPx, drawnCoverageIn, drawnPixelsIn, pixelHashIn, scaledRect, subRect} from "./capturedViews";
import type {CapturedRect, DrawnCoverage} from "./capturedViews";
import {smokePageOf, smokeWindowPageOf} from "./electronSmokePages";
import {positionedSmokeStepsOf, runPositionedSmokeSteps} from "./positionedSmokeSteps";
import {changeDevicePixelRatio} from "./devicePixelRatioSmoke";
import type {DevicePixelRatioChange} from "./devicePixelRatioSmoke";
import {webGpuSwitchesFor} from "./webGpuSwitches";

const SCHEME = "app";
const HOST = "bundle";
const SMOKE_SETTLE_MS = 3000;
const EDITOR_READY_TIMEOUT_MS = 120_000;
const EDITOR_READY_POLL_MS = 250;
const RENDER_BACKEND_SCRIPT_TIMEOUT_MS = 10_000;
const RENDER_BACKEND_SCRIPT_POLL_MS = 50;
const EDITOR_LOADING_STATE = "loading";
const EDITOR_READY_STATE = "ready";
const MIN_WINDOW_WIDTH_PX = 1280;
const MIN_WINDOW_HEIGHT_PX = 800;
const WINDOW_WORK_AREA_FRACTION = 0.8;
const HTTP_NOT_FOUND = 404;
const HTTP_BAD_REQUEST = 400;
const HTTP_PUT = "PUT";
const JSON_CONTENT_TYPE = "application/json";
const ARGV_APP_ARGS_START_UNPACKAGED = 2;
const ARGV_APP_ARGS_START_PACKAGED = 1;
const AS_USER_GESTURE = true;
const WINDOW_SETTINGS_FILE = "window-settings.json";
const SAVES_FOLDER = "save";
const LEAVE_PAGE_BUTTONS = ["Leave", "Stay"];
const LEAVE_PAGE_INDEX = 0;
const STAY_ON_PAGE_INDEX = 1;
const LEAVE_PAGE_TITLE = "Unsaved changes";
const LEAVE_PAGE_MESSAGE = "This page has unsaved changes. Leave and lose them?";
const SMOKE_PROFILE_FOLDER = "jsengine-smoke-profile";
const CERTIFICATE_TRUSTED = 0;
const CERTIFICATE_CHROMIUM_DECIDES = -3;
const IPV6_BRACKETS = /^\[|\]$/g;
const SMOKE_PROFILE_PREFIX = "jsengine-smoke-profile-";
const SMOKE_PROJECT_PREFIX = "jsengine-smoke-project-";
const SMOKE_FLOW_BUDGET_MS = 60_000;
const SMOKE_WAIT_TIMEOUT_MS = 10_000;
const SMOKE_POLL_MS = 50;
const SMOKE_REMOVE_RETRIES = 5;
const FLOW_LIST_SEPARATOR = ",";
const NO_FLOWS = "none";
const FLOW_SELECTION = "flowSelection";
const NO_DURATION_MS = 0;
const RECURSIVE_REMOVAL = {recursive: true, force: true, maxRetries: SMOKE_REMOVE_RETRIES};
const SMOKE_PASSED_EXIT_CODE = 0;
const SMOKE_FAILED_EXIT_CODE = 1;
const SMOKE_FAILURE_REPORT_DELAY_MS = 1000;
const SMOKE_CRASH_DUMPS_FOLDER = "jsengine-smoke-crashes";
const CRASH_DUMP_EXTENSION = ".dmp";
const CLEAN_EXIT_REASON = "clean-exit";
const RENDERER_CONSOLE_LINES = 50;
const FLOATING_VIEWPORT_SUFFIX = " (floating)";
const DISABLED_FEATURES_SWITCH = "disable-features";
const NATIVE_WINDOW_OCCLUSION_FEATURE = "CalculateNativeWinOcclusion";
const MUTE_AUDIO_SWITCH = "mute-audio";
const LINUX_PLATFORM = "linux";
const OFFSCREEN_WINDOW_ORIGIN_PX = -20_000;
const LISTED_RECURSIVELY = {recursive: true, encoding: "utf8"} as const;
const LISTED_ENTRIES_RECURSIVELY = {recursive: true, withFileTypes: true} as const;
const HIDDEN_NAME_PREFIX = ".";
const UNLISTED_FOLDERS: readonly string[] = ["node_modules"];
const TEXT_ENCODING = "utf8";
const FULLSCREEN_BY_DEFAULT = true;
const FIRST_FRAME_TIMEOUT_MS = 30_000;
const FIRST_FRAME_POLL_MS = 20;
const FIRST_FRAME_SCRIPT = `(() => {
    const status = document.getElementById("status");
    return document.getElementById("play") === null && status !== null && status.hidden;
})()`;

interface SmokeFailure {
    readonly rendererGone?: string;
    readonly exitCode?: number;
    readonly error?: string;
}

interface CrashEvidence {
    readonly crashDumps: readonly string[];
    readonly gpuFeatureStatus: GPUFeatureStatus;
}

interface ViewportReport extends CapturedRect {
    readonly id: string;
    readonly canvas: boolean;
}

interface ElementRectReport extends CapturedRect {
    readonly cssWidthPx: number;
}

interface WindowViewports {
    readonly cssWidthPx: number;
    readonly viewports: readonly ViewportReport[];
}

interface PageReport {
    readonly crossOriginIsolated: boolean;
    readonly canvas: boolean;
    readonly renderBackend: string | undefined;
}

export interface PackagedLaunch {
    readonly page: string;
    readonly title: string;
    readonly iconFile: string;
}

interface PreventableEvent {
    preventDefault(): void;
}

const args = process.argv.slice(process.defaultApp ? ARGV_APP_ARGS_START_UNPACKAGED : ARGV_APP_ARGS_START_PACKAGED);
const flagValue = (name: string): string | undefined => {
    const prefix = `--${name}=`;
    return args.find(arg => arg.startsWith(prefix))?.slice(prefix.length);
};

function packagedLaunch(): PackagedLaunch | undefined {
    const path = join(app.getAppPath(), "launch.json");
    return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) as PackagedLaunch : undefined;
}

const distDirectory = flagValue("dist") ?? join(app.getAppPath(), "web");
const launch = packagedLaunch();
const page = flagValue("page") ?? launch?.page ?? "index.html";
const smoke = args.includes("--smoke");
const screenshotPath = flagValue("screenshot");
const MIN_DRAWN_PIXELS = 256;
const DISPLAY_CANVAS_SELECTOR = "#terminal canvas, #viewport canvas, [data-editor-viewport] canvas";
const EDITOR_VIEWPORT_SELECTOR = hookSelector(EDITOR_VIEWPORT_HOOK);
const VIEWPORT_EDGE_INSET_PX = 4;
const VIEWPORTS_SCRIPT = `(() => {
    const sized = canvas => canvas.width > 0 && canvas.height > 0 && canvas.style.display !== "none";
    const inset = ${VIEWPORT_EDGE_INSET_PX};
    return {
        cssWidthPx: window.innerWidth,
        viewports: [...document.querySelectorAll(${JSON.stringify(EDITOR_VIEWPORT_SELECTOR)})].map(viewport => {
            const bounds = viewport.getBoundingClientRect();
            return {
                id: viewport.getAttribute(${JSON.stringify(EDITOR_VIEWPORT_HOOK)}),
                canvas: [...viewport.querySelectorAll("canvas")].some(sized),
                left: bounds.left + inset, top: bounds.top + inset, width: Math.max(0, bounds.width - inset - inset), height: Math.max(0, bounds.height - inset - inset),
            };
        }),
    };
})()`;
const repoRoot = flagValue("repo");
const remotePage = flagValue("remote-page");
const pinnedFingerprint = flagValue(FINGERPRINT_PARAMETER);
const requestedFlows = flagValue("flows");
const devicePixelRatioChange = flagValue("device-pixel-ratio");
const requestedSmokeSteps = flagValue("smoke-steps");
const smokeFolderAnswers: string[] = [];
const smokeTempFolders: string[] = [];
const goneChildProcesses: Details[] = [];
const rendererConsole: string[] = [];
const smokeCrashDumps = join(tmpdir(), SMOKE_CRASH_DUMPS_FOLDER);
const dockWindows = new Set<BrowserWindow>();
let crashDumpsBeforeSmoke: ReadonlySet<string> = new Set();
let mainWindow: BrowserWindow | undefined;
let pendingSmokeFailure: SmokeFailure | undefined;

function isolatedSmokeProfile(): string {
    const fixed = join(tmpdir(), SMOKE_PROFILE_FOLDER);
    try {
        rmSync(fixed, RECURSIVE_REMOVAL);
        return fixed;
    } catch {
        return mkdtempSync(join(tmpdir(), SMOKE_PROFILE_PREFIX));
    }
}

function crashDumpFiles(): string[] {
    if (!existsSync(smokeCrashDumps)) return [];
    return readdirSync(smokeCrashDumps, LISTED_RECURSIVELY).filter(name => name.endsWith(CRASH_DUMP_EXTENSION)).map(name => join(smokeCrashDumps, name));
}

function crashed(reason: string | undefined): boolean {
    return reason !== undefined && reason !== CLEAN_EXIT_REASON;
}

function crashEvidence(): CrashEvidence | undefined {
    const crashSeen = crashed(pendingSmokeFailure?.rendererGone) || goneChildProcesses.some(details => crashed(details.reason));
    if (!crashSeen) return undefined;
    return {crashDumps: crashDumpFiles().filter(path => !crashDumpsBeforeSmoke.has(path)), gpuFeatureStatus: app.getGPUFeatureStatus()};
}

function keepRendererConsoleLine(line: string): void {
    rendererConsole.push(line);
    if (rendererConsole.length > RENDERER_CONSOLE_LINES) rendererConsole.shift();
}

for (const chromiumSwitch of webGpuSwitchesFor(process.platform)) app.commandLine.appendSwitch(chromiumSwitch.name, chromiumSwitch.value);

if (smoke) {
    app.commandLine.appendSwitch(DISABLED_FEATURES_SWITCH, NATIVE_WINDOW_OCCLUSION_FEATURE);
    app.commandLine.appendSwitch(MUTE_AUDIO_SWITCH);
    app.setPath("userData", isolatedSmokeProfile());
    app.setPath("crashDumps", smokeCrashDumps);
    crashReporter.start({uploadToServer: false});
    crashDumpsBeforeSmoke = new Set(crashDumpFiles());
    app.on("child-process-gone", (_event, details) => goneChildProcesses.push(details));
}

const projectServer = createProjectServer({
    repoRoot,
    bun: locateBun(flagValue("bun")),
    browse: false,
    pickFolder: async () => {
        if (smoke) return smokeFolderAnswers.shift() ?? null;
        const options = {title: "Open a JsEngine project folder", properties: ["openDirectory" as const, "createDirectory" as const]};
        const result = mainWindow === undefined ? await dialog.showOpenDialog(options) : await dialog.showOpenDialog(mainWindow, options);
        return result.canceled || result.filePaths.length === 0 ? null : result.filePaths[0];
    },
    showInFolder: async path => shell.showItemInFolder(path),
});

protocol.registerSchemesAsPrivileged([
    {scheme: SCHEME, privileges: {standard: true, secure: true, supportFetchAPI: true}},
]);

async function respond(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === WINDOW_ZOOM_PATH) return await respondToWindowZoom(request);
    if (url.pathname === DESKTOP_FULLSCREEN_PATH) return await respondToFullscreen(request, mainWindow, !smoke);
    if (isDesktopSaveDataPath(url.pathname)) return await respondToSaveData(request, join(app.getPath("userData"), SAVES_FOLDER));
    if (projectServer.handles(url)) return await projectServer.handle(request);
    const path = distFileFor(distDirectory, url.pathname);
    if (path === undefined) return new Response("Not found", {status: HTTP_NOT_FOUND, headers: ISOLATION_HEADERS});
    return new Response(new Uint8Array(await readFile(path)), {
        headers: {...ISOLATION_HEADERS, "Content-Type": contentTypeOf(path)},
    });
}

function drawnPixelCount(bitmap: Buffer): number {
    let drawn = 0;
    for (let offset = 0; offset < bitmap.length; offset += BITMAP_BYTES_PER_PIXEL) {
        if (bitmap[offset] !== bitmap[0] || bitmap[offset + 1] !== bitmap[1] || bitmap[offset + 2] !== bitmap[2]) drawn++;
    }
    return drawn;
}

function sleep(ms: number): Promise<void> {
    return new Promise(done => setTimeout(done, ms));
}

async function editorStateOf(window: BrowserWindow): Promise<string | undefined> {
    return await window.webContents.executeJavaScript("document.documentElement.dataset.editorState") as string | undefined;
}

async function waitWhileEditorLoads(window: BrowserWindow): Promise<void> {
    const deadline = Date.now() + EDITOR_READY_TIMEOUT_MS;
    while (await editorStateOf(window) === EDITOR_LOADING_STATE && Date.now() < deadline) await sleep(EDITOR_READY_POLL_MS);
}

async function viewportsIn(window: BrowserWindow, captured?: NativeImage): Promise<SmokeViewport[]> {
    const report = await window.webContents.executeJavaScript(VIEWPORTS_SCRIPT) as WindowViewports;
    if (report.viewports.length === 0) return [];
    const image = captured ?? await window.webContents.capturePage();
    const bitmap = image.toBitmap();
    const widthPx = bitmapWidthPx(bitmap.length, image.getSize());
    const pxPerCssPx = report.cssWidthPx > 0 ? widthPx / report.cssWidthPx : 0;
    const floating = window !== mainWindow;
    return report.viewports.map(viewport => {
        const rect = scaledRect(viewport, pxPerCssPx);
        return {id: viewport.id, windowId: window.id, floating, canvas: viewport.canvas, drawnPixels: drawnPixelsIn(bitmap, widthPx, rect), pixelHash: pixelHashIn(bitmap, widthPx, rect)};
    });
}

async function editorViewports(mainImage?: NativeImage): Promise<SmokeViewport[]> {
    const found = await Promise.all(editorWindows().map(window => viewportsIn(window, window === mainWindow ? mainImage : undefined)));
    return found.flat();
}

function elementRectScript(selector: string): string {
    return `(() => {
        const element = document.querySelector(${JSON.stringify(selector)});
        if (element === null) return null;
        const bounds = element.getBoundingClientRect();
        return {cssWidthPx: window.innerWidth, left: bounds.left, top: bounds.top, width: bounds.width, height: bounds.height};
    })()`;
}

async function drawnCoverageInMainWindow(selector: string, region: SmokeRegion): Promise<DrawnCoverage | undefined> {
    const window = mainWindow;
    if (window === undefined || window.isDestroyed()) return undefined;
    const element = await window.webContents.executeJavaScript(elementRectScript(selector)) as ElementRectReport | null;
    if (element === null) return undefined;
    const image = await window.webContents.capturePage();
    const bitmap = image.toBitmap();
    const widthPx = bitmapWidthPx(bitmap.length, image.getSize());
    const pxPerCssPx = element.cssWidthPx > 0 ? widthPx / element.cssWidthPx : 0;
    return drawnCoverageIn(bitmap, widthPx, scaledRect(subRect(element, region.left, region.top, region.right, region.bottom), pxPerCssPx));
}

function reloadMainWindow(): Promise<void> {
    const contents = mainWindow?.webContents;
    if (contents === undefined) return Promise.resolve();
    return new Promise(resolve => {
        contents.once("did-finish-load", () => resolve());
        contents.reload();
    });
}

function listedSegment(segment: string): boolean {
    return !segment.startsWith(HIDDEN_NAME_PREFIX) && !UNLISTED_FOLDERS.includes(segment);
}

async function smokeFilesIn(folder: string): Promise<SmokeFile[]> {
    const entries = await readdir(folder, LISTED_ENTRIES_RECURSIVELY);
    const paths = entries.filter(entry => entry.isFile()).map(entry => relative(folder, join(entry.parentPath, entry.name)));
    const listed = paths.filter(path => path.split(sep).every(listedSegment)).sort();
    return await Promise.all(listed.map(async path => ({path: path.split(sep).join("/"), bytes: (await stat(join(folder, path))).size})));
}

function smokeProjectFolder(projectPath: string): string {
    return isAbsolute(projectPath) ? projectPath : join(repoRoot ?? process.cwd(), projectPath);
}

const smokeClock: SmokeClock = {now: () => Date.now(), sleep};

const smokeHost: SmokeHost = {
    createTempFolder: async () => {
        const folder = await mkdtemp(join(tmpdir(), SMOKE_PROJECT_PREFIX));
        smokeTempFolders.push(folder);
        return folder;
    },
    answerFolderPick: path => {
        smokeFolderAnswers.push(path);
    },
    fileExists: path => access(path).then(() => true, () => false),
    writeFile: (path, text) => writeFile(path, text),
    readTextFile: path => readFile(path, TEXT_ENCODING),
    filesIn: smokeFilesIn,
    projectFolder: smokeProjectFolder,
    floatingWindows: () => [...dockWindows].filter(window => !window.isDestroyed()).map(smokeWindowPageOf),
    reloadPage: reloadMainWindow,
    viewports: () => editorViewports(),
    drawnCoverageIn: drawnCoverageInMainWindow,
};

function flowNames(): readonly string[] | undefined {
    if (requestedFlows === undefined) return undefined;
    return requestedFlows === NO_FLOWS ? [] : requestedFlows.split(FLOW_LIST_SEPARATOR).map(name => name.trim()).filter(name => name.length > 0);
}

async function runEditorFlows(window: BrowserWindow, pageErrors: readonly string[]): Promise<SmokeFlowResult[]> {
    let flows: SmokeFlow[];
    try {
        flows = selectFlows(editorSmokeFlows(), flowNames());
    } catch (error) {
        return [{name: FLOW_SELECTION, passed: false, durationMs: NO_DURATION_MS, reason: error instanceof Error ? error.message : String(error)}];
    }
    window.webContents.focus();
    const results = await runSmokeFlows(flows, {
        page: smokePageOf(window),
        clock: smokeClock,
        host: smokeHost,
        defaultBudgetMs: SMOKE_FLOW_BUDGET_MS,
        waitTimeoutMs: SMOKE_WAIT_TIMEOUT_MS,
        pollMs: SMOKE_POLL_MS,
        pageErrors: () => pageErrors,
        recover: recoverEditor,
    });
    await Promise.all(smokeTempFolders.splice(0).map(folder => rm(folder, RECURSIVE_REMOVAL).catch(() => undefined)));
    return results;
}

async function firstFrameMsOrUndefined(window: BrowserWindow): Promise<number | undefined> {
    if (await editorStateOf(window) !== undefined) return undefined;
    const deadline = Date.now() + FIRST_FRAME_TIMEOUT_MS;
    while (Date.now() < deadline) {
        if (await window.webContents.executeJavaScript(FIRST_FRAME_SCRIPT) === true) return Math.round(process.uptime() * MS_PER_SECOND);
        await sleep(FIRST_FRAME_POLL_MS);
    }
    return undefined;
}

async function smokeTest(window: BrowserWindow, pageErrors: string[]): Promise<void> {
    await waitWhileEditorLoads(window);
    const firstFrameMs = await firstFrameMsOrUndefined(window);
    await sleep(SMOKE_SETTLE_MS);
    const editorState = await editorStateOf(window);
    const report = await window.webContents.executeJavaScript(`(() => {
        const sized = canvas => canvas instanceof HTMLCanvasElement && canvas.width > 0 && canvas.height > 0 && canvas.style.display !== "none";
        return {
            crossOriginIsolated,
            canvas: sized(document.querySelector(${JSON.stringify(DISPLAY_CANVAS_SELECTOR)})),
            renderBackend: document.documentElement.dataset.renderBackend,
        };
    })()`) as PageReport;
    const image = await window.webContents.capturePage();
    if (screenshotPath !== undefined) await writeFile(screenshotPath, image.toPNG());
    const drawnPixels = drawnPixelCount(image.toBitmap());
    const viewports = await editorViewports(image);
    const viewportDrawnPixels = Object.fromEntries(viewports.map(viewport => [viewport.floating ? `${viewport.id}${FLOATING_VIEWPORT_SUFFIX}` : viewport.id, viewport.drawnPixels]));
    const canvas = viewports.length > 0 ? viewports.every(viewport => viewport.canvas) : report.canvas;
    const editorReady = editorState === undefined || editorState === EDITOR_READY_STATE;
    const requestedBackend = requestedRenderBackend(page);
    const backendMatches = renderBackendMatches(requestedBackend, report.renderBackend);
    const pagePassed = report.crossOriginIsolated && canvas && editorReady && backendMatches && drawnPixels >= MIN_DRAWN_PIXELS && pageErrors.length === 0;
    const loadErrors = [...pageErrors];
    const flows = pagePassed && editorState !== undefined ? await runEditorFlows(window, pageErrors) : [];
    const ratioChange = pagePassed && devicePixelRatioChange !== undefined ? await checkDevicePixelRatioChange(window, Number(devicePixelRatioChange)) : undefined;
    const stepsError = pagePassed && requestedSmokeSteps !== undefined ? await smokeStepsErrorOrNone(window) : undefined;
    const passed = pagePassed && smokeFlowsPassed(flows) && (ratioChange?.passed ?? true) && stepsError === undefined;
    if (pendingSmokeFailure !== undefined) return;
    const {crossOriginIsolated, renderBackend} = report;
    console.log(JSON.stringify({page, crossOriginIsolated, canvas, renderBackend, requestedBackend, editorState, firstFrameMs, drawnPixels, viewportDrawnPixels, pageErrors: loadErrors, flows, ratioChange, ...(stepsError === undefined ? {} : {stepsError}), childProcessesGone: goneChildProcesses, ...crashEvidence(), ...(passed ? {} : {rendererConsole}), passed}));
    app.exit(passed ? SMOKE_PASSED_EXIT_CODE : SMOKE_FAILED_EXIT_CODE);
}

async function smokeStepsErrorOrNone(window: BrowserWindow): Promise<string | undefined> {
    const page = smokePageOf(window);
    try {
        await runPositionedSmokeSteps(positionedSmokeStepsOf(requestedSmokeSteps), {
            sendInput: event => page.sendInput(event),
            sleep,
            capture: async path => writeFile(path, (await window.webContents.capturePage()).toPNG()),
        });
        return undefined;
    } catch (error) {
        return error instanceof Error ? error.message : String(error);
    }
}

async function checkDevicePixelRatioChange(window: BrowserWindow, toRatio: number): Promise<DevicePixelRatioChange & {readonly drawnPixels: number}> {
    const change = await changeDevicePixelRatio(window, toRatio);
    const drawnPixels = drawnPixelCount((await window.webContents.capturePage()).toBitmap());
    return {...change, drawnPixels, passed: change.passed && drawnPixels >= MIN_DRAWN_PIXELS};
}

function failSmoke(failure: SmokeFailure): void {
    const reportScheduled = pendingSmokeFailure !== undefined;
    pendingSmokeFailure = {...pendingSmokeFailure, ...failure};
    if (reportScheduled) return;
    setTimeout(() => {
        console.log(JSON.stringify({page, ...pendingSmokeFailure, childProcessesGone: goneChildProcesses, ...crashEvidence(), rendererConsole, passed: false}));
        app.exit(SMOKE_FAILED_EXIT_CODE);
    }, SMOKE_FAILURE_REPORT_DELAY_MS);
}

function failWhenTheRendererDies(window: BrowserWindow): void {
    window.webContents.on("render-process-gone", (_event, details) => failSmoke({rendererGone: details.reason, exitCode: details.exitCode}));
}

async function renderBackendScriptPending(window: BrowserWindow): Promise<boolean> {
    return await window.webContents.executeJavaScript(
        `document.getElementById("play") !== null && document.documentElement.dataset.renderBackend === undefined`) as boolean;
}

async function waitForRenderBackendScript(window: BrowserWindow): Promise<void> {
    const deadline = Date.now() + RENDER_BACKEND_SCRIPT_TIMEOUT_MS;
    while (await renderBackendScriptPending(window) && Date.now() < deadline) await sleep(RENDER_BACKEND_SCRIPT_POLL_MS);
}

async function pressPlay(window: BrowserWindow): Promise<void> {
    await waitForRenderBackendScript(window);
    await window.webContents.executeJavaScript(`document.getElementById("play")?.click()`, AS_USER_GESTURE);
}

function initialWindowSize(): {readonly width: number, readonly height: number} {
    const workArea = screen.getPrimaryDisplay().workAreaSize;
    const fitted = (minimum: number, available: number): number => Math.min(available, Math.max(minimum, Math.round(available * WINDOW_WORK_AREA_FRACTION)));
    return {width: fitted(MIN_WINDOW_WIDTH_PX, workArea.width), height: fitted(MIN_WINDOW_HEIGHT_PX, workArea.height)};
}

function windowSettingsPath(): string {
    return join(app.getPath("userData"), WINDOW_SETTINGS_FILE);
}

function loadZoomFactor(): number {
    const path = windowSettingsPath();
    return storedZoomFactor(existsSync(path) ? readFileSync(path, "utf8") : undefined);
}

function editorWindows(): BrowserWindow[] {
    return [...(mainWindow === undefined ? [] : [mainWindow]), ...dockWindows].filter(window => !window.isDestroyed());
}

function applyZoomFactor(zoomFactor: number): void {
    for (const window of editorWindows()) window.webContents.setZoomFactor(zoomFactor);
    void writeFile(windowSettingsPath(), zoomSettingsText(zoomFactor));
}

function handleZoomShortcuts(window: BrowserWindow): void {
    window.webContents.on("before-input-event", (event, input) => {
        const command = zoomCommandOf(input);
        if (command === undefined) return;
        event.preventDefault();
        applyZoomFactor(nextZoomFactor(window.webContents.getZoomFactor(), command));
    });
}

function visibleDockWindowBounds(features: string): Partial<DockBounds> {
    const requested = boundsOfDockWindowFeatures(features);
    return requested === undefined ? {} : clampedScreenBounds(requested, screen.getDisplayMatching(requested).workArea);
}

function allowDockWindows(window: BrowserWindow, pageErrors: string[]): void {
    window.webContents.setWindowOpenHandler(details => {
        if (details.url !== DOCK_WINDOW_URL || !isDockWindowName(details.frameName)) return {action: "deny"};
        return {
            action: "allow",
            overrideBrowserWindowOptions: {
                ...visibleDockWindowBounds(details.features),
                parent: window,
                show: false,
                backgroundColor: DOCK_WINDOW_BACKGROUND,
                autoHideMenuBar: true,
                webPreferences: {zoomFactor: window.webContents.getZoomFactor()},
            },
        };
    });
    window.webContents.on("did-create-window", child => {
        dockWindows.add(child);
        child.on("closed", () => dockWindows.delete(child));
        handleZoomShortcuts(child);
        child.webContents.on("console-message", event => {
            if (event.level === "error") pageErrors.push(event.message);
            if (smoke) keepRendererConsoleLine(`floating window ${event.level}: ${event.message}`);
        });
        if (!smoke) child.show();
    });
}

async function respondToWindowZoom(request: Request): Promise<Response> {
    const window = mainWindow;
    if (window === undefined) return new Response("No window to zoom", {status: HTTP_NOT_FOUND, headers: ISOLATION_HEADERS});
    if (request.method === HTTP_PUT) {
        const zoomFactor = zoomFactorOfText(await request.text());
        if (zoomFactor === undefined) return new Response(`Send {"zoomFactor": n} with n from ${ZOOM_FACTORS[0]} to ${ZOOM_FACTORS[ZOOM_FACTORS.length - 1]}`, {status: HTTP_BAD_REQUEST, headers: ISOLATION_HEADERS});
        applyZoomFactor(zoomFactor);
    }
    return new Response(zoomSettingsText(window.webContents.getZoomFactor()), {headers: {...ISOLATION_HEADERS, "Content-Type": JSON_CONTENT_TYPE}});
}

function confirmLeavingUnsavedPages(window: BrowserWindow): void {
    window.webContents.on("will-prevent-unload", event => {
        if (smoke) {
            event.preventDefault();
            return;
        }
        const choice = dialog.showMessageBoxSync(window, {
            type: "question",
            buttons: LEAVE_PAGE_BUTTONS,
            defaultId: STAY_ON_PAGE_INDEX,
            cancelId: STAY_ON_PAGE_INDEX,
            title: LEAVE_PAGE_TITLE,
            message: LEAVE_PAGE_MESSAGE,
        });
        if (choice === LEAVE_PAGE_INDEX) event.preventDefault();
    });
}

function showSmokeWindowOffscreen(window: BrowserWindow): void {
    const {width, height} = window.getBounds();
    window.setBounds({x: OFFSCREEN_WINDOW_ORIGIN_PX, y: OFFSCREEN_WINDOW_ORIGIN_PX, width, height});
    window.showInactive();
}

function gameWindowPlacementOrUndefined(): GameWindowPlacement | undefined {
    return launch === undefined || smoke ? undefined : restoredGameWindowPlacement(app.getPath("userData"), FULLSCREEN_BY_DEFAULT);
}

function showGameWindow(window: BrowserWindow, placement: GameWindowPlacement | undefined): void {
    if (placement === undefined) return;
    if (placement.maximized && !placement.fullscreen) window.maximize();
    window.show();
}

async function openWindow(): Promise<void> {
    protocol.handle(SCHEME, respond);
    Menu.setApplicationMenu(null);
    const placement = gameWindowPlacementOrUndefined();
    const window = new BrowserWindow({
        ...(placement?.bounds ?? initialWindowSize()),
        center: placement === undefined,
        fullscreen: placement?.fullscreen,
        backgroundColor: "#000000",
        show: !smoke && launch === undefined,
        title: launch?.title,
        icon: launch === undefined ? undefined : join(app.getAppPath(), launch.iconFile),
        webPreferences: {zoomFactor: smoke || launch !== undefined ? undefined : loadZoomFactor(), devTools: launch === undefined},
    });
    mainWindow = window;
    if (launch === undefined) handleZoomShortcuts(window);
    toggleFullscreenOnShortcut(window);
    quitGracefullyOnClose(window);
    if (placement !== undefined) rememberGameWindowPlacement(window, app.getPath("userData"));
    confirmLeavingUnsavedPages(window);
    if (launch !== undefined) window.on("page-title-updated", (event: PreventableEvent) => event.preventDefault());
    const pageErrors: string[] = [];
    window.webContents.on("console-message", event => {
        if (event.level === "error") pageErrors.push(event.message);
        if (smoke) keepRendererConsoleLine(`${event.level}: ${event.message}`);
    });
    allowDockWindows(window, pageErrors);
    if (smoke && process.platform === LINUX_PLATFORM) showSmokeWindowOffscreen(window);
    if (smoke) failWhenTheRendererDies(window);
    await window.loadURL(remotePage ?? `${SCHEME}://${HOST}/${page}`);
    await pressPlay(window);
    showGameWindow(window, placement);
    if (smoke) await smokeTest(window, pageErrors);
}

function shareTlsOrUndefined(): ShareTlsFiles | undefined {
    const certificatePath = flagValue(SHARE_TLS_CERT_FLAG);
    const privateKeyPath = flagValue(SHARE_TLS_KEY_FLAG);
    return certificatePath === undefined || privateKeyPath === undefined ? undefined : {certificatePath, privateKeyPath};
}

function sharingOrUndefined(): ProjectSharingSettings | undefined {
    const port = flagValue(SHARE_PORT_FLAG);
    const projectFolder = flagValue(SHARE_PROJECT_FLAG);
    if (port === undefined || projectFolder === undefined) return undefined;
    const builds = args.includes(`--${SHARE_BUILDS_FLAG}`) ? SharedBuilds.Allowed : SharedBuilds.Refused;
    const tlsOrNone = shareTlsOrUndefined();
    return {host: flagValue(SHARE_HOST_FLAG) ?? DEFAULT_SHARE_HOST, port: Number(port), builds, projectFolder, pagePathOrNone: flagValue(SHARE_PAGE_FLAG), ...(tlsOrNone === undefined ? {} : {tlsOrNone})};
}

function matchesPin(certificatePem: string, fingerprint: string): boolean {
    try {
        return sameFingerprint(certificateFingerprint(certificatePem), fingerprint);
    } catch {
        return false;
    }
}

function bareHostname(hostname: string): string {
    return hostname.replace(IPV6_BRACKETS, "");
}

function pinRemoteCertificate(page: string, fingerprint: string): void {
    const pinnedHost = bareHostname(new URL(page).hostname);
    session.defaultSession.setCertificateVerifyProc((request, verified) => {
        const pinned = bareHostname(request.hostname) === pinnedHost && matchesPin(request.certificate.data, fingerprint);
        verified(pinned ? CERTIFICATE_TRUSTED : CERTIFICATE_CHROMIUM_DECIDES);
    });
}

async function shareProject(sharing: ProjectSharingSettings): Promise<void> {
    try {
        const started = await startProjectSharing(projectServer, sharing, distSiteResponder(distDirectory), {print: line => console.log(line), laterCodes: LaterPairingCodes.Printed});
        app.on("will-quit", () => started.listener.close());
    } catch (error) {
        console.error(`could not share on ${sharing.host} port ${sharing.port}: ${error instanceof Error ? error.message : String(error)}; free the port or pass --port <n>`);
    }
}

async function openWindowSharing(): Promise<void> {
    const sharing = sharingOrUndefined();
    if (sharing !== undefined) await shareProject(sharing);
    if (remotePage !== undefined && pinnedFingerprint !== undefined) pinRemoteCertificate(remotePage, pinnedFingerprint);
    await openWindow();
}

app.on("window-all-closed", () => app.quit());
app.on("will-quit", () => projectServer.close());
void app.whenReady().then(openWindowSharing).catch((error: unknown) => {
    if (!smoke) throw error;
    failSmoke({error: error instanceof Error ? error.message : String(error)});
});

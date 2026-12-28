import {app, BrowserWindow, crashReporter, dialog, Menu, protocol, screen, session, shell} from "electron";
import type {Details, GPUFeatureStatus} from "electron";
import {existsSync, mkdtempSync, readdirSync, readFileSync, rmSync} from "fs";
import {readFile, writeFile} from "fs/promises";
import {tmpdir} from "os";
import {join, resolve} from "path";
import {contentTypeOf, distFileFor, ISOLATION_HEADERS, respondToSaveData} from "../../hosts/desktop";
import {isDesktopSaveDataPath} from "../../engine/saveData";
import {DESKTOP_FULLSCREEN_PATH} from "../../engine/hostWindow";
import {MS_PER_SECOND} from "../../engine/math/units";
import {gameServerOfFlags} from "./gameServerFiles";
import type {GameServerFiles} from "./gameServerFiles";
import {GameServerOutput, startGameServerProcess, stopGameServerWithItsPage} from "./gameServerProcess";
import {isGameServerRoute, respondToGameServer} from "./gameServerRoute";
import {quitGracefullyOnClose, rememberGameWindowPlacement, respondToFullscreen, restoredGameWindowPlacement, toggleFullscreenOnShortcut} from "./gameWindowHost";
import type {GameWindowPlacement} from "../project/gameWindowPlacement";
import {FINGERPRINT_PARAMETER, NESTED_PROJECT_PARAMETER} from "../project/projectServerApi";
import {certificateFingerprint, sameFingerprint} from "./certificateFingerprints";
import {keptOthersWrites} from "./othersWrites";
import {ownerKeyScript} from "./ownerKey";
import {createProjectServer} from "./projectServer";
import {distSiteResponder} from "./projectShareListener";
import {LaterPairingCodes, shareAndPrint} from "./projectSharing";
import {ProjectSharingControl} from "./projectSharingControl";
import {sharingOfFlags} from "./shareTerms";
import type {EditorSharing} from "./shareTerms";
import {locateBun} from "./projectToolchain";
import {renderBackendMatches, requestedRenderBackend} from "./pageBackend";
import {nextZoomFactor, storedZoomFactor, WINDOW_ZOOM_PATH, ZOOM_FACTORS, zoomCommandOf, zoomFactorOfText, zoomSettingsText} from "../project/windowZoom";
import {positionedSmokeStepsOf, runPositionedSmokeSteps} from "./positionedSmokeSteps";
import {changeDevicePixelRatio} from "./devicePixelRatioSmoke";
import type {DevicePixelRatioChange} from "./devicePixelRatioSmoke";
import {webGpuSwitchesFor} from "./webGpuSwitches";
import {WindowGameServer} from "./windowGameServer";
import {startPageOnEveryLoad, pageStartedByItsWindow} from "./windowStartedPage";

const SCHEME = "app";
const HOST = "bundle";
const PAGE_ORIGIN = `${SCHEME}://${HOST}`;
const GAME_SERVER_NAME = "Game server";
const SMOKE_SETTLE_MS = 3000;
const SMOKE_TITLE_TIMEOUT_MS = 120_000;
const SMOKE_TITLE_POLL_MS = 250;
const RENDER_BACKEND_SCRIPT_TIMEOUT_MS = 10_000;
const RENDER_BACKEND_SCRIPT_POLL_MS = 50;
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
const SMOKE_REMOVE_RETRIES = 5;
const RECURSIVE_REMOVAL = {recursive: true, force: true, maxRetries: SMOKE_REMOVE_RETRIES};
const SMOKE_PASSED_EXIT_CODE = 0;
const SMOKE_FAILED_EXIT_CODE = 1;
const SMOKE_FAILURE_REPORT_DELAY_MS = 1000;
const SMOKE_CRASH_DUMPS_FOLDER = "jsengine-smoke-crashes";
const CRASH_DUMP_EXTENSION = ".dmp";
const CLEAN_EXIT_REASON = "clean-exit";
const RENDERER_CONSOLE_LINES = 50;
const DISABLED_FEATURES_SWITCH = "disable-features";
const NATIVE_WINDOW_OCCLUSION_FEATURE = "CalculateNativeWinOcclusion";
const MUTE_AUDIO_SWITCH = "mute-audio";
const LINUX_PLATFORM = "linux";
const OFFSCREEN_WINDOW_ORIGIN_PX = -20_000;
const LISTED_RECURSIVELY = {recursive: true, encoding: "utf8"} as const;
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

interface PageReport {
    readonly crossOriginIsolated: boolean;
    readonly canvas: boolean;
    readonly renderBackend: string | undefined;
    readonly title: string;
}

export interface PackagedLaunch {
    readonly page: string;
    readonly title: string;
    readonly iconFile: string;
    readonly gameServer?: GameServerFiles;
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

function gameServerOrNone(): WindowGameServer | undefined {
    const files = launch?.gameServer ?? gameServerOfFlags(flagValue);
    if (files === undefined) return undefined;
    const inApp = (path: string): string => resolve(app.getAppPath(), path);
    const output = launch === undefined ? GameServerOutput.Shown : GameServerOutput.Dropped;
    return new WindowGameServer({
        dataDirectory: inApp(files.dataDirectory),
        startProcess: () => startGameServerProcess({script: inApp(files.script), name: GAME_SERVER_NAME, output}),
    });
}

const distDirectory = flagValue("dist") ?? join(app.getAppPath(), "web");
const launch = packagedLaunch();
const page = flagValue("page") ?? launch?.page ?? "index.html";
const smoke = args.includes("--smoke");
const screenshotPath = flagValue("screenshot");
const MIN_DRAWN_PIXELS = 256;
const BITMAP_BYTES_PER_PIXEL = 4;
const DISPLAY_CANVAS_SELECTOR = "#terminal canvas";
const repoRoot = flagValue("repo");
const remotePage = flagValue("remote-page");
const editorSharing = remotePage === undefined ? sharingOfFlags(flagValue) : undefined;
const pinnedFingerprint = flagValue(FINGERPRINT_PARAMETER);
const devicePixelRatioChange = flagValue("device-pixel-ratio");
const requestedSmokeSteps = flagValue("smoke-steps");
const smokeTitle = flagValue("smoke-title");
const goneChildProcesses: Details[] = [];
const rendererConsole: string[] = [];
const smokeCrashDumps = join(tmpdir(), SMOKE_CRASH_DUMPS_FOLDER);
let crashDumpsBeforeSmoke: ReadonlySet<string> = new Set();
const gameServer = gameServerOrNone();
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
        if (smoke) return null;
        const options = {title: "Open a JsEngine project folder", properties: ["openDirectory" as const, "createDirectory" as const]};
        const result = mainWindow === undefined ? await dialog.showOpenDialog(options) : await dialog.showOpenDialog(mainWindow, options);
        return result.canceled || result.filePaths.length === 0 ? null : result.filePaths[0];
    },
    showInFolder: async path => shell.showItemInFolder(path),
    nestedProjectOrNone: flagValue(NESTED_PROJECT_PARAMETER),
    othersWrites: keptOthersWrites(),
});

protocol.registerSchemesAsPrivileged([
    {scheme: SCHEME, privileges: {standard: true, secure: true, supportFetchAPI: true}},
]);

async function respond(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === WINDOW_ZOOM_PATH) return await respondToWindowZoom(request);
    if (url.pathname === DESKTOP_FULLSCREEN_PATH) return await respondToFullscreen(request, mainWindow, !smoke);
    if (isDesktopSaveDataPath(url.pathname)) return await respondToSaveData(request, join(app.getPath("userData"), SAVES_FOLDER));
    if (isGameServerRoute(url.pathname)) return await respondToGameServer(request, gameServer);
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

async function firstFrameMsOrUndefined(window: BrowserWindow): Promise<number | undefined> {
    const deadline = Date.now() + FIRST_FRAME_TIMEOUT_MS;
    while (Date.now() < deadline) {
        if (await window.webContents.executeJavaScript(FIRST_FRAME_SCRIPT) === true) return Math.round(process.uptime() * MS_PER_SECOND);
        await sleep(FIRST_FRAME_POLL_MS);
    }
    return undefined;
}

async function waitForSmokeTitle(window: BrowserWindow, title: string): Promise<void> {
    const deadline = Date.now() + SMOKE_TITLE_TIMEOUT_MS;
    while (!window.webContents.getTitle().includes(title) && Date.now() < deadline) await sleep(SMOKE_TITLE_POLL_MS);
}

async function smokeTest(window: BrowserWindow, pageErrors: string[]): Promise<void> {
    const firstFrameMs = await firstFrameMsOrUndefined(window);
    if (smokeTitle !== undefined) await waitForSmokeTitle(window, smokeTitle);
    await sleep(SMOKE_SETTLE_MS);
    const report = await window.webContents.executeJavaScript(`(() => {
        const sized = canvas => canvas instanceof HTMLCanvasElement && canvas.width > 0 && canvas.height > 0 && canvas.style.display !== "none";
        return {
            crossOriginIsolated,
            canvas: sized(document.querySelector(${JSON.stringify(DISPLAY_CANVAS_SELECTOR)})),
            renderBackend: document.documentElement.dataset.renderBackend,
            title: document.title,
        };
    })()`) as PageReport;
    const image = await window.webContents.capturePage();
    if (screenshotPath !== undefined) await writeFile(screenshotPath, image.toPNG());
    const drawnPixels = drawnPixelCount(image.toBitmap());
    const requestedBackend = requestedRenderBackend(page);
    const backendMatches = renderBackendMatches(requestedBackend, report.renderBackend);
    const titleMatches = smokeTitle === undefined || report.title.includes(smokeTitle);
    const pagePassed = report.crossOriginIsolated && report.canvas && titleMatches && backendMatches && drawnPixels >= MIN_DRAWN_PIXELS && pageErrors.length === 0;
    const ratioChange = pagePassed && devicePixelRatioChange !== undefined ? await checkDevicePixelRatioChange(window, Number(devicePixelRatioChange)) : undefined;
    const stepsError = pagePassed && requestedSmokeSteps !== undefined ? await smokeStepsErrorOrNone(window) : undefined;
    const passed = pagePassed && (ratioChange?.passed ?? true) && stepsError === undefined && pageErrors.length === 0;
    if (pendingSmokeFailure !== undefined) return;
    console.log(JSON.stringify({page, ...report, requestedBackend, firstFrameMs, drawnPixels, pageErrors, ratioChange, ...(stepsError === undefined ? {} : {stepsError}), childProcessesGone: goneChildProcesses, ...crashEvidence(), ...(passed ? {} : {rendererConsole}), passed}));
    app.exit(passed ? SMOKE_PASSED_EXIT_CODE : SMOKE_FAILED_EXIT_CODE);
}

async function smokeStepsErrorOrNone(window: BrowserWindow): Promise<string | undefined> {
    window.webContents.focus();
    try {
        await runPositionedSmokeSteps(positionedSmokeStepsOf(requestedSmokeSteps), {
            sendInput: event => window.webContents.sendInputEvent(event),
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

function applyZoomFactor(zoomFactor: number): void {
    mainWindow?.webContents.setZoomFactor(zoomFactor);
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
    if (gameServer !== undefined) stopGameServerWithItsPage(gameServer, window);
    if (placement !== undefined) rememberGameWindowPlacement(window, app.getPath("userData"));
    confirmLeavingUnsavedPages(window);
    if (launch !== undefined) window.on("page-title-updated", (event: PreventableEvent) => event.preventDefault());
    const pageErrors: string[] = [];
    window.webContents.on("console-message", event => {
        if (event.level === "error") pageErrors.push(event.message);
        if (smoke) keepRendererConsoleLine(`${event.level}: ${event.message}`);
    });
    window.webContents.setWindowOpenHandler(() => ({action: "deny"}));
    if (editorSharing !== undefined) giveOwnerKey(window);
    if (smoke && process.platform === LINUX_PLATFORM) showSmokeWindowOffscreen(window);
    if (smoke) failWhenTheRendererDies(window);
    const started = startPageOnEveryLoad(window.webContents, () => pressPlay(window));
    await window.loadURL(remotePage ?? `${PAGE_ORIGIN}/${pageStartedByItsWindow(page)}`);
    await started;
    showGameWindow(window, placement);
    if (smoke) await smokeTest(window, pageErrors);
}

function giveOwnerKey(window: BrowserWindow): void {
    window.webContents.on("dom-ready", () => {
        if (window.webContents.getURL().startsWith(`${PAGE_ORIGIN}/`)) void window.webContents.executeJavaScript(ownerKeyScript(projectServer.ownerKey));
    });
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

async function offerSharing({terms, sharedFolderOrNone}: EditorSharing): Promise<void> {
    const control = new ProjectSharingControl({server: projectServer, terms, respondToSite: distSiteResponder(distDirectory)});
    projectServer.offerSharing(control);
    app.on("will-quit", () => void control.stop());
    if (sharedFolderOrNone === undefined) return;
    try {
        await shareAndPrint(control, sharedFolderOrNone, {print: line => console.log(line), laterCodes: LaterPairingCodes.Printed});
    } catch (error) {
        console.error(`could not share on ${terms.host} port ${terms.port}: ${error instanceof Error ? error.message : String(error)}; free the port or pass --port <n>`);
    }
}

async function openWindowSharing(): Promise<void> {
    if (editorSharing !== undefined) await offerSharing(editorSharing);
    if (remotePage !== undefined && pinnedFingerprint !== undefined) pinRemoteCertificate(remotePage, pinnedFingerprint);
    await openWindow();
}

app.on("window-all-closed", () => app.quit());
app.on("will-quit", () => projectServer.close());
app.on("will-quit", event => {
    if (gameServer?.isRunning !== true) return;
    event.preventDefault();
    void gameServer.stop().then(() => app.quit());
});
void app.whenReady().then(openWindowSharing).catch((error: unknown) => {
    if (!smoke) throw error;
    failSmoke({error: error instanceof Error ? error.message : String(error)});
});

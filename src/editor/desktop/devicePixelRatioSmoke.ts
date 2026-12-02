import type {BrowserWindow} from "electron";

const FIT_TIMEOUT_MS = 5000;
const FIT_POLL_MS = 100;
const DRAWING_SETTLE_MS = 1000;
const RATIO_TOLERANCE = 0.001;
const REPORTED_CONSOLE_LEVELS: ReadonlySet<string> = new Set(["warning", "error"]);
const CONSOLE_MESSAGE = "console-message";

export interface CanvasFitReport {
    readonly widthPx: number;
    readonly heightPx: number;
    readonly fittedWidthPx: number;
    readonly fittedHeightPx: number;
}

export interface RatioReport {
    readonly devicePixelRatio: number;
    readonly canvases: readonly CanvasFitReport[];
}

export interface DevicePixelRatioChange {
    readonly fromRatio: number;
    readonly toRatio: number;
    readonly before: RatioReport;
    readonly after: RatioReport;
    readonly consoleLines: readonly string[];
    readonly passed: boolean;
}

interface ConsoleMessage {
    readonly level: string;
    readonly message: string;
}

const RATIO_REPORT_SCRIPT = `(() => {
    const ratio = window.devicePixelRatio;
    const shown = canvas => canvas.width > 0 && canvas.height > 0 && canvas.style.display !== "none" && canvas.parentElement !== null && canvas.parentElement.getBoundingClientRect().width > 0;
    const canvases = [...document.querySelectorAll("#terminal canvas, [data-editor-viewport] canvas")].filter(shown).map(canvas => {
        const container = canvas.parentElement.getBoundingClientRect();
        const scale = Math.max(1, Math.round(parseFloat(canvas.style.width) * ratio / canvas.width));
        return {
            widthPx: canvas.width,
            heightPx: canvas.height,
            fittedWidthPx: Math.floor(container.width * ratio / scale),
            fittedHeightPx: Math.floor(container.height * ratio / scale),
        };
    });
    return {devicePixelRatio: ratio, canvases};
})()`;

function sleep(ms: number): Promise<void> {
    return new Promise(done => setTimeout(done, ms));
}

function ratioReportOf(window: BrowserWindow): Promise<RatioReport> {
    return window.webContents.executeJavaScript(RATIO_REPORT_SCRIPT) as Promise<RatioReport>;
}

function canvasFits(canvas: CanvasFitReport): boolean {
    return canvas.widthPx === canvas.fittedWidthPx && canvas.heightPx === canvas.fittedHeightPx;
}

function settledAt(report: RatioReport, ratio: number): boolean {
    return Math.abs(report.devicePixelRatio - ratio) < RATIO_TOLERANCE && report.canvases.length > 0 && report.canvases.every(canvasFits);
}

async function waitForFit(window: BrowserWindow, ratio: number): Promise<void> {
    const deadline = Date.now() + FIT_TIMEOUT_MS;
    while (!settledAt(await ratioReportOf(window), ratio) && Date.now() < deadline) await sleep(FIT_POLL_MS);
}

export async function changeDevicePixelRatio(window: BrowserWindow, toRatio: number): Promise<DevicePixelRatioChange> {
    const contents = window.webContents;
    const consoleLines: string[] = [];
    const keepConsoleLine = (event: ConsoleMessage): void => {
        if (REPORTED_CONSOLE_LEVELS.has(event.level)) consoleLines.push(`${event.level}: ${event.message}`);
    };
    const zoomBefore = contents.getZoomFactor();
    const before = await ratioReportOf(window);
    contents.on(CONSOLE_MESSAGE, keepConsoleLine);
    contents.setZoomFactor(zoomBefore * toRatio / before.devicePixelRatio);
    try {
        await waitForFit(window, toRatio);
        await sleep(DRAWING_SETTLE_MS);
        const after = await ratioReportOf(window);
        const passed = settledAt(after, toRatio) && consoleLines.length === 0;
        return {fromRatio: before.devicePixelRatio, toRatio, before, after, consoleLines, passed};
    } finally {
        contents.off(CONSOLE_MESSAGE, keepConsoleLine);
        contents.setZoomFactor(zoomBefore);
    }
}

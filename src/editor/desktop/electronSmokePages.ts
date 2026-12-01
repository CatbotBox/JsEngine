import type {BrowserWindow, WebContents} from "electron";
import type {SmokeWindowPage} from "./smokeFlows";
import type {SmokeInputEvent} from "./smokeInput";
import type {SmokePage} from "./smokeUi";

const SMOKE_EVALUATE_TIMEOUT_MS = 15_000;
let lastSmokeInput: WebContents | undefined;

function withTimeout<T>(work: Promise<T>, timeoutMs: number, what: string): Promise<T> {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`${what} did not finish within ${timeoutMs} ms`)), timeoutMs);
        work.then(value => {
            clearTimeout(timer);
            resolve(value);
        }, error => {
            clearTimeout(timer);
            reject(error);
        });
    });
}

function focusForSmokeInput(contents: WebContents): void {
    if (lastSmokeInput === contents) return;
    lastSmokeInput = contents;
    contents.focus();
}

export function smokePageOf(window: BrowserWindow): SmokePage {
    const contents = window.webContents;
    return {
        evaluate: <T>(script: string) => withTimeout(contents.executeJavaScript(script) as Promise<T>, SMOKE_EVALUATE_TIMEOUT_MS, "the page script"),
        sendInput: (event: SmokeInputEvent) => {
            focusForSmokeInput(contents);
            contents.sendInputEvent(event);
        },
        insertText: text => {
            focusForSmokeInput(contents);
            return contents.insertText(text);
        },
        zoomFactor: () => contents.getZoomFactor(),
    };
}

export function smokeWindowPageOf(window: BrowserWindow): SmokeWindowPage {
    return {
        ...smokePageOf(window),
        id: window.id,
        bounds: () => window.getBounds(),
        setBounds: bounds => window.setBounds(bounds),
        minimize: () => window.minimize(),
        showInactive: () => window.showInactive(),
        close: () => window.close(),
    };
}

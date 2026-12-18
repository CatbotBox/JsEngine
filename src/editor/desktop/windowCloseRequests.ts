import {WINDOW_CLOSE_REQUEST_EVENT} from "../../engine/hostWindow";
import type {WindowCloseAnswer} from "../../engine/hostWindow";

export const CLOSE_GRACE_MS = 3000;

const CLOSE_NOW: WindowCloseAnswer = "close";
const QUITTING: WindowCloseAnswer = "quitting";
const DECLINED: WindowCloseAnswer = "declined";

export const CLOSE_REQUEST_SCRIPT = `new Promise(answer => {
    if (dispatchEvent(new CustomEvent(${JSON.stringify(WINDOW_CLOSE_REQUEST_EVENT)}, {cancelable: true, detail: answer}))) answer(${JSON.stringify(CLOSE_NOW)});
})`;

export interface CloseEvent {
    preventDefault(): void;
}

export interface CloseRequestedWindow {
    readonly webContents: {executeJavaScript(code: string): Promise<unknown>};

    on(event: "close", listener: (event: CloseEvent) => void): unknown;
    isDestroyed(): boolean;
    close(): void;
    destroy(): void;
}

type CloseState = "open" | "asked" | "closing";

export function askPageBeforeClosing(window: CloseRequestedWindow, graceMs: number = CLOSE_GRACE_MS): void {
    let state: CloseState = "open";
    const destroy = (): void => {
        if (!window.isDestroyed()) window.destroy();
    };
    const answered = (answer: unknown): void => {
        if (window.isDestroyed()) return;
        if (answer === DECLINED) {
            state = "open";
            return;
        }
        state = "closing";
        if (answer === QUITTING) setTimeout(destroy, graceMs);
        else window.close();
    };
    window.on("close", event => {
        if (state === "closing") return;
        event.preventDefault();
        if (state === "asked") return;
        state = "asked";
        window.webContents.executeJavaScript(CLOSE_REQUEST_SCRIPT).then(answered, destroy);
    });
}

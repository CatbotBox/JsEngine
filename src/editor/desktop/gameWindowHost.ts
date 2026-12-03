import {screen} from "electron";
import type {BrowserWindow} from "electron";
import {existsSync, readFileSync, writeFileSync} from "fs";
import {join} from "path";
import {ISOLATION_HEADERS} from "../../hosts/desktop";
import {desktopFullscreenStateOfText, desktopFullscreenStateText, WINDOW_CLOSE_REQUEST_EVENT} from "../../engine/hostWindow";
import {clampedScreenBounds} from "../project/dockWindows";
import {defaultWindowedBounds, GAME_WINDOW_FILE, isFullscreenShortcut, placementOfText, placementText} from "../project/gameWindowPlacement";
import type {GameWindowPlacement} from "../project/gameWindowPlacement";

const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;
const HTTP_PUT = "PUT";
const JSON_CONTENT_TYPE = "application/json";
const TEXT_ENCODING = "utf8";
const CLOSE_GRACE_MS = 3000;
const CLOSE_REQUEST_SCRIPT = `!dispatchEvent(new Event(${JSON.stringify(WINDOW_CLOSE_REQUEST_EVENT)}, {cancelable: true}))`;

function placementPath(userDataDirectory: string): string {
    return join(userDataDirectory, GAME_WINDOW_FILE);
}

export function restoredGameWindowPlacement(userDataDirectory: string, fullscreenByDefault: boolean): GameWindowPlacement {
    const path = placementPath(userDataDirectory);
    const stored = placementOfText(existsSync(path) ? readFileSync(path, TEXT_ENCODING) : undefined);
    if (stored === undefined) return {fullscreen: fullscreenByDefault, maximized: false, bounds: defaultWindowedBounds(screen.getPrimaryDisplay().workArea)};
    return {...stored, bounds: clampedScreenBounds(stored.bounds, screen.getDisplayMatching(stored.bounds).workArea)};
}

export function rememberGameWindowPlacement(window: BrowserWindow, userDataDirectory: string): void {
    const remember = (): void => {
        if (window.isDestroyed()) return;
        const placement: GameWindowPlacement = {fullscreen: window.isFullScreen(), maximized: window.isMaximized(), bounds: window.getNormalBounds()};
        try {
            writeFileSync(placementPath(userDataDirectory), placementText(placement));
        } catch (error) {
            console.warn(`The window placement could not be saved: ${error instanceof Error ? error.message : String(error)}`);
        }
    };
    window.on("enter-full-screen", remember);
    window.on("leave-full-screen", remember);
    window.on("close", remember);
}

export function toggleFullscreenOnShortcut(window: BrowserWindow): void {
    window.webContents.on("before-input-event", (event, input) => {
        if (!isFullscreenShortcut(input)) return;
        event.preventDefault();
        window.setFullScreen(!window.isFullScreen());
    });
}

export function quitGracefullyOnClose(window: BrowserWindow): void {
    let pageAsked = false;
    window.on("close", event => {
        if (pageAsked) return;
        pageAsked = true;
        event.preventDefault();
        window.webContents.executeJavaScript(CLOSE_REQUEST_SCRIPT).then(pageQuits => {
            if (pageQuits !== true) window.close();
            else setTimeout(() => window.isDestroyed() || window.destroy(), CLOSE_GRACE_MS);
        }, () => window.destroy());
    });
}

function fullscreenResponse(window: BrowserWindow): Response {
    return new Response(desktopFullscreenStateText(window.isFullScreen()), {headers: {...ISOLATION_HEADERS, "Content-Type": JSON_CONTENT_TYPE}});
}

export async function respondToFullscreen(request: Request, windowOrUndefined: BrowserWindow | undefined, switchingAllowed: boolean): Promise<Response> {
    if (windowOrUndefined === undefined || windowOrUndefined.isDestroyed()) return new Response("No window", {status: HTTP_NOT_FOUND, headers: ISOLATION_HEADERS});
    if (request.method !== HTTP_PUT) return fullscreenResponse(windowOrUndefined);
    const state = desktopFullscreenStateOfText(await request.text());
    if (state === undefined) return new Response(`Send ${desktopFullscreenStateText(true)} or ${desktopFullscreenStateText(false)}`, {status: HTTP_BAD_REQUEST, headers: ISOLATION_HEADERS});
    if (switchingAllowed) windowOrUndefined.setFullScreen(state.fullscreen);
    return fullscreenResponse(windowOrUndefined);
}

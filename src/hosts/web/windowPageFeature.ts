import {DESKTOP_FULLSCREEN_PATH, desktopFullscreenStateOfText, desktopFullscreenStateText} from "../../engine/hostWindow/desktopWindowRoutes";
import {HOST_WINDOW_CHANNEL_NAME} from "../../engine/hostWindow/hostWindowCommands";
import {readHostWindowCommand} from "../../engine/hostWindow/hostWindowCommandDecoding";
import {DESKTOP_APP_PROTOCOL} from "../../engine/saveData/desktopSaveDataRoutes";
import {browserFullscreenSwitch} from "./browserFullscreenSwitch";
import {keyboardLockOf, lockEscapeInFullscreen} from "./fullscreenEscapeLock";
import {hostCommandRouterOf} from "./hostCommandRouter";
import {HostWindowPage} from "./hostWindowPage";
import type {FullscreenSwitch, PointerVisibility, WindowTitle} from "./hostWindowPage";
import type {PageHostContext, PageHostFeature} from "./pageHostFeature";
import {screenOrientationOf, uninstallScreenOrientation} from "./screenOrientationOfPage";
import {screenWakeLockOf, uninstallScreenWakeLock} from "./screenWakeLockOfPage";

export interface WindowStateResponse {
    readonly ok: boolean;
    readonly status: number;
    text(): Promise<string>;
}

export type WindowStateFetch = (url: string, init?: {readonly method: string, readonly body: string}) => Promise<WindowStateResponse>;

export interface ResizeEvents {
    addEventListener(type: "resize", listener: () => void): void;
    removeEventListener(type: "resize", listener: () => void): void;
}

const PUT = "PUT";
const RESIZE = "resize";
const POINTER_HIDDEN_CLASS = "jsengine-pointer-hidden";
const POINTER_HIDDEN_RULE = `.${POINTER_HIDDEN_CLASS}, .${POINTER_HIDDEN_CLASS} * { cursor: none !important; }`;

async function fullscreenOf(response: WindowStateResponse): Promise<boolean> {
    if (!response.ok) throw new Error(`the desktop app answered ${response.status} about fullscreen`);
    const state = desktopFullscreenStateOfText(await response.text());
    if (state === undefined) throw new Error("the desktop app sent a fullscreen state this page cannot read");
    return state.fullscreen;
}

export function desktopFullscreenSwitch(fetchState: WindowStateFetch, view: ResizeEvents): FullscreenSwitch {
    return {
        switchable: true,
        needsPlayerAction: false,
        current: async () => await fullscreenOf(await fetchState(DESKTOP_FULLSCREEN_PATH)),
        set: async fullscreen => {
            await fullscreenOf(await fetchState(DESKTOP_FULLSCREEN_PATH, {method: PUT, body: desktopFullscreenStateText(fullscreen)}));
        },
        onChange: listener => {
            view.addEventListener(RESIZE, listener);
            return () => view.removeEventListener(RESIZE, listener);
        },
    };
}

function domPointerVisibility(container: HTMLElement): PointerVisibility {
    const page = container.ownerDocument;
    const style = page.createElement("style");
    style.textContent = POINTER_HIDDEN_RULE;
    page.head.append(style);
    return {setHidden: hidden => container.classList.toggle(POINTER_HIDDEN_CLASS, hidden)};
}

export function pageTitle(page: Pick<Document, "title">): WindowTitle {
    const original = page.title;
    return {
        show: title => {
            page.title = title;
        },
        restore: () => {
            page.title = original;
        },
    };
}

function installWindowPageFeature(context: PageHostContext): () => void {
    const page = context.container.ownerDocument;
    const view = page.defaultView ?? window;
    const fullscreen = view.location.protocol === DESKTOP_APP_PROTOCOL
        ? desktopFullscreenSwitch((url, init) => view.fetch(url, init), view)
        : browserFullscreenSwitch(page, view);
    const releaseEscape = lockEscapeInFullscreen(fullscreen, fullscreen.needsPlayerAction ? keyboardLockOf(view.navigator) : undefined);
    const hostWindow = new HostWindowPage(context.page.input, fullscreen, domPointerVisibility(context.container), pageTitle(page), screenWakeLockOf(context), screenOrientationOf(context));
    const unhandle = hostCommandRouterOf(context.page).handle(HOST_WINDOW_CHANNEL_NAME, reader => hostWindow.play(readHostWindowCommand(reader)));
    return () => {
        unhandle();
        releaseEscape();
        hostWindow.uninstall();
        uninstallScreenWakeLock(context);
        uninstallScreenOrientation(context);
    };
}

export const WINDOW_PAGE_FEATURE: PageHostFeature = {install: installWindowPageFeature};

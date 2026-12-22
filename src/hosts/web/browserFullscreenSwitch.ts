import type {FullscreenSwitch} from "./hostWindowPage";

const FULLSCREEN_CHANGE = "fullscreenchange";

export interface FullscreenPage {
    readonly fullscreenEnabled?: boolean;
    readonly fullscreenElement: unknown;
    readonly documentElement: {requestFullscreen(): Promise<void>};
    exitFullscreen(): Promise<void>;
    addEventListener(type: typeof FULLSCREEN_CHANGE, listener: () => void): void;
    removeEventListener(type: typeof FULLSCREEN_CHANGE, listener: () => void): void;
}

export interface PageFrame {
    readonly ownerDocument: FullscreenPage;
}

export interface FramedView {
    readonly frameElement: PageFrame | null;
}

function sameOriginFrameOf(view: FramedView): PageFrame | undefined {
    try {
        return view.frameElement ?? undefined;
    } catch {
        return undefined;
    }
}

export function browserFullscreenSwitch(page: FullscreenPage, view: FramedView): FullscreenSwitch {
    const frame = sameOriginFrameOf(view);
    const pages = frame === undefined ? [page] : [page, frame.ownerDocument];
    const pageIsFullscreen = (): boolean => (page.fullscreenElement ?? null) !== null;
    const frameIsFullscreen = (): boolean => frame !== undefined && frame.ownerDocument.fullscreenElement === frame;
    const isFullscreen = (): boolean => pageIsFullscreen() || frameIsFullscreen();
    const enter = async (): Promise<void> => {
        if (!isFullscreen()) await page.documentElement.requestFullscreen();
    };
    const leave = async (): Promise<void> => {
        if (pageIsFullscreen()) await page.exitFullscreen();
        if (frameIsFullscreen()) await frame?.ownerDocument.exitFullscreen();
    };
    return {
        get switchable() {
            return page.fullscreenEnabled === true;
        },
        needsPlayerAction: true,
        current: () => Promise.resolve(isFullscreen()),
        set: fullscreen => fullscreen ? enter() : leave(),
        onChange: listener => {
            for (const watched of pages) watched.addEventListener(FULLSCREEN_CHANGE, listener);
            return () => {
                for (const watched of pages) watched.removeEventListener(FULLSCREEN_CHANGE, listener);
            };
        },
    };
}

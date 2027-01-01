const SCREEN_LOCK = "screen";
const VISIBLE = "visible";
const RELEASE = "release";
const VISIBILITY_CHANGE = "visibilitychange";
const PRESS_EVENTS = ["pointerdown", "keydown"] as const;
const DURING_CAPTURE = true;

export interface WakeLockSentinelHandle {
    readonly released: boolean;
    release(): Promise<void>;
    addEventListener(type: typeof RELEASE, listener: () => void): void;
}

export interface WakeLockRequester {
    request(type: typeof SCREEN_LOCK): Promise<WakeLockSentinelHandle>;
}

export type WakeLockPageEvent = typeof VISIBILITY_CHANGE | typeof PRESS_EVENTS[number];

export interface WakeLockPage {
    readonly visibilityState: string;
    addEventListener(type: WakeLockPageEvent, listener: () => void, useCapture: boolean): void;
    removeEventListener(type: WakeLockPageEvent, listener: () => void, useCapture: boolean): void;
}

export type WakeLockWarning = (message: string, error: unknown) => void;

const CONSOLE_WARNING: WakeLockWarning = (message, error) => console.warn(message, error);

export class ScreenWakeLock {
    private _wanted = false;
    private _uninstalled = false;
    private _requesting = false;
    private _momentPassedWhileRequesting = false;
    private _refusalLogged = false;
    private _held: WakeLockSentinelHandle | undefined = undefined;

    public constructor(private readonly _page: WakeLockPage, private readonly _requesterOrNone: WakeLockRequester | undefined, private readonly _warn: WakeLockWarning = CONSOLE_WARNING) {
        this._page.addEventListener(VISIBILITY_CHANGE, this.naturalMoment, DURING_CAPTURE);
        for (const press of PRESS_EVENTS) this._page.addEventListener(press, this.naturalMoment, DURING_CAPTURE);
    }

    public get supported(): boolean {
        return this._requesterOrNone !== undefined;
    }

    public get wanted(): boolean {
        return this._wanted;
    }

    public setWanted(wanted: boolean): void {
        if (this._uninstalled || wanted === this._wanted) return;
        this._wanted = wanted;
        if (wanted) this.acquire();
        else this.letGo();
    }

    public uninstall(): void {
        if (this._uninstalled) return;
        this._uninstalled = true;
        this._page.removeEventListener(VISIBILITY_CHANGE, this.naturalMoment, DURING_CAPTURE);
        for (const press of PRESS_EVENTS) this._page.removeEventListener(press, this.naturalMoment, DURING_CAPTURE);
        this.letGo();
    }

    private get needed(): boolean {
        return this._wanted && !this._uninstalled;
    }

    private readonly naturalMoment = (): void => {
        if (this._requesting) this._momentPassedWhileRequesting = true;
        else this.acquire();
    };

    private acquire(): void {
        const requester = this._requesterOrNone;
        if (requester === undefined || !this.needed || this._requesting || this._page.visibilityState !== VISIBLE) return;
        if (this._held !== undefined && !this._held.released) return;
        this._requesting = true;
        this._momentPassedWhileRequesting = false;
        void this.request(requester);
    }

    private async request(requester: WakeLockRequester): Promise<void> {
        let sentinel: WakeLockSentinelHandle;
        try {
            sentinel = await requester.request(SCREEN_LOCK);
        } catch (error) {
            this._requesting = false;
            this.logFirstRefusal(error);
            if (this._momentPassedWhileRequesting) this.acquire();
            return;
        }
        this._requesting = false;
        this.hold(sentinel);
    }

    private hold(sentinel: WakeLockSentinelHandle): void {
        if (!this.needed) {
            this.releaseQuietly(sentinel);
            return;
        }
        if (sentinel.released) {
            if (this._momentPassedWhileRequesting) this.acquire();
            return;
        }
        this._held = sentinel;
        sentinel.addEventListener(RELEASE, () => {
            if (this._held === sentinel) this._held = undefined;
        });
    }

    private letGo(): void {
        const held = this._held;
        this._held = undefined;
        if (held !== undefined && !held.released) this.releaseQuietly(held);
    }

    private releaseQuietly(sentinel: WakeLockSentinelHandle): void {
        void (async () => sentinel.release())().catch(error => this._warn("The screen wake lock could not be released", error));
    }

    private logFirstRefusal(error: unknown): void {
        if (this._refusalLogged) return;
        this._refusalLogged = true;
        this._warn("The browser refused to keep the screen on; asking again when the page is shown or pressed", error);
    }
}

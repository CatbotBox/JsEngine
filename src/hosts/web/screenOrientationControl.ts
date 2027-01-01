import {DEFAULT_GAME_ORIENTATION} from "../../engine/project/gameOrientation";
import type {GameOrientation} from "../../engine/project/gameOrientation";
import type {FullscreenSwitch} from "./hostWindowPage";

export type HeldOrientation = Exclude<GameOrientation, "any">;

const ANY = "any";
const ABORTED = "AbortError";
const UNSUPPORTED = "NotSupportedError";
const ENTER_FULLSCREEN = true;

export interface OrientationLocker {
    lock(orientation: GameOrientation): Promise<void>;
    unlock(): void;
}

export interface OrientationNoticeOffer {
    readonly orientation: HeldOrientation;
    readonly goFullscreenOrNone: (() => void) | undefined;
    dismiss(): void;
}

export interface OrientationPage {
    readonly lockerOrNone: OrientationLocker | undefined;
    readonly fullscreen: FullscreenSwitch;
    isHomeScreenApp(): boolean;
    isPhone(): boolean;
    isHeldAgainst(orientation: HeldOrientation): boolean;
    showNotice(offer: OrientationNoticeOffer): () => void;
    onViewChange(listener: () => void): () => void;
    onShownAgain(listener: () => void): () => void;
}

export type OrientationWarning = (message: string, error: unknown) => void;

const CONSOLE_WARNING: OrientationWarning = (message, error) => console.warn(message, error);

interface ShownNotice {
    readonly orientation: HeldOrientation;
    readonly offersFullscreen: boolean;
    readonly remove: () => void;
}

function errorNameOf(error: unknown): string | undefined {
    return (error as {readonly name?: string} | undefined)?.name;
}

export class ScreenOrientationControl {
    private _wanted: GameOrientation = DEFAULT_GAME_ORIENTATION;
    private _projectOrientation: GameOrientation = DEFAULT_GAME_ORIENTATION;
    private _dismissed = false;
    private _lockUnsupported = false;
    private _warned = false;
    private _uninstalled = false;
    private _notice: ShownNotice | undefined = undefined;
    private readonly _stopListening: readonly (() => void)[];

    public constructor(private readonly _page: OrientationPage, private readonly _warn: OrientationWarning = CONSOLE_WARNING) {
        this._stopListening = [
            _page.fullscreen.onChange(() => {
                void this.lockWhereAllowed();
                this.refreshNotice();
            }),
            _page.onShownAgain(() => void this.lockWhereAllowed()),
            _page.onViewChange(() => this.refreshNotice()),
        ];
    }

    public get wanted(): GameOrientation {
        return this._wanted;
    }

    public useProjectOrientation(orientation: GameOrientation): void {
        this._projectOrientation = orientation;
        this.setWanted(orientation);
    }

    public setWanted(wanted: GameOrientation): void {
        if (this._uninstalled || wanted === this._wanted) return;
        this._wanted = wanted;
        this._dismissed = false;
        if (wanted === ANY) this.release();
        else void this.lockWhereAllowed();
        this.refreshNotice();
    }

    public uninstall(): void {
        if (this._uninstalled) return;
        this._uninstalled = true;
        for (const stop of this._stopListening) stop();
        this.removeNotice();
        if (this._wanted !== ANY) this.unlock();
    }

    private release(): void {
        this.unlock();
        if (this._projectOrientation !== ANY && this._page.isHomeScreenApp()) void this.lock(ANY);
    }

    private async lockWhereAllowed(): Promise<void> {
        const wanted = this._wanted;
        if (wanted === ANY || this._uninstalled) return;
        const fullscreen = await this._page.fullscreen.current().catch(() => false);
        if (this._uninstalled || wanted !== this._wanted || !(fullscreen || this._page.isHomeScreenApp())) return;
        await this.lock(wanted);
    }

    private async lock(orientation: GameOrientation): Promise<void> {
        const locker = this._page.lockerOrNone;
        if (locker === undefined || this._lockUnsupported) return;
        try {
            await locker.lock(orientation);
        } catch (error) {
            this.refused(error);
            return;
        }
        if (this._uninstalled) this.unlock();
    }

    private unlock(): void {
        try {
            this._page.lockerOrNone?.unlock();
        } catch (error) {
            this.refused(error);
        }
    }

    private refused(error: unknown): void {
        const name = errorNameOf(error);
        if (name === ABORTED) return;
        if (name === UNSUPPORTED) {
            this._lockUnsupported = true;
            this.refreshNotice();
        }
        this.warnOnce("The browser would not set the screen orientation", error);
    }

    private warnOnce(message: string, error: unknown): void {
        if (this._warned) return;
        this._warned = true;
        this._warn(message, error);
    }

    private canGoFullscreenAndLock(): boolean {
        return this._page.lockerOrNone !== undefined && !this._lockUnsupported && this._page.fullscreen.switchable && !this._page.isHomeScreenApp();
    }

    private refreshNotice(): void {
        const wanted = this._wanted;
        if (this._uninstalled || wanted === ANY || this._dismissed || !this._page.isPhone() || !this._page.isHeldAgainst(wanted)) {
            this.removeNotice();
            return;
        }
        const offersFullscreen = this.canGoFullscreenAndLock();
        if (this._notice !== undefined && this._notice.orientation === wanted && this._notice.offersFullscreen === offersFullscreen) return;
        this.removeNotice();
        const remove = this._page.showNotice({
            orientation: wanted,
            goFullscreenOrNone: offersFullscreen ? () => this.goFullscreen() : undefined,
            dismiss: () => {
                this._dismissed = true;
                this.removeNotice();
            },
        });
        this._notice = {orientation: wanted, offersFullscreen, remove};
    }

    private removeNotice(): void {
        this._notice?.remove();
        this._notice = undefined;
    }

    private goFullscreen(): void {
        this._page.fullscreen.set(ENTER_FULLSCREEN).then(() => this.lockWhereAllowed(), error => this.warnOnce("The browser would not go fullscreen", error));
    }
}

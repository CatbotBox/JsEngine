import type {HostWindowCommand} from "../../engine/hostWindow/hostWindowCommandDecoding";
import type {InputEventSink} from "../../engine/input/inputEvent";

export interface FullscreenSwitch {
    readonly switchable: boolean;
    readonly needsPlayerAction: boolean;
    current(): Promise<boolean>;
    set(fullscreen: boolean): Promise<void>;
    onChange(listener: () => void): () => void;
}

export interface PointerVisibility {
    setHidden(hidden: boolean): void;
}

export interface WindowTitle {
    show(title: string): void;
    restore(): void;
}

const NOT_REPORTED = undefined;
const FORCED = true;
const ON_CHANGE = false;

export class HostWindowPage {
    private _reportedFullscreen: boolean | undefined = NOT_REPORTED;
    private _uninstalled = false;
    private readonly _stopWatching: () => void;

    public constructor(private readonly _sink: InputEventSink, private readonly _fullscreen: FullscreenSwitch, private readonly _pointer: PointerVisibility, private readonly _title: WindowTitle) {
        this._stopWatching = _fullscreen.onChange(() => this.report(ON_CHANGE));
    }

    public play(command: HostWindowCommand): void {
        switch (command.kind) {
            case "reportState":
                this.report(FORCED);
                return;
            case "setFullscreen":
                if (this._fullscreen.switchable) void this._fullscreen.set(command.fullscreen).then(() => this.report(ON_CHANGE), () => this.report(FORCED));
                return;
            case "setPointerHidden":
                this._pointer.setHidden(command.hidden);
                return;
            case "setTitle":
                this._title.show(command.title);
                return;
        }
    }

    public uninstall(): void {
        this._uninstalled = true;
        this._stopWatching();
        this._pointer.setHidden(false);
        this._title.restore();
    }

    private report(forced: boolean): void {
        void this._fullscreen.current().catch(() => false).then(fullscreen => {
            if (this._uninstalled || (!forced && fullscreen === this._reportedFullscreen)) return;
            this._reportedFullscreen = fullscreen;
            this._sink.enqueue({type: "windowState", fullscreen, fullscreenSwitchable: this._fullscreen.switchable, fullscreenNeedsPlayerAction: this._fullscreen.needsPlayerAction});
        });
    }
}

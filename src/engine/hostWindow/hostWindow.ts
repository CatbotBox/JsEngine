import {Resource} from "../core/resource";
import type {HostCommands} from "../hostCommands/hostCommands";
import type {InputEvent, ScreenStateEvent, WindowStateEvent} from "../input/inputEvent";
import {DEFAULT_GAME_ORIENTATION, GAME_ORIENTATIONS} from "../project/gameOrientation";
import type {GameOrientation} from "../project/gameOrientation";
import {fieldOfFlag, HOST_WINDOW_CHANNEL_NAME, HOST_WINDOW_OPCODES} from "./hostWindowCommands";

const NO_CHANNEL = -1;
const NO_TITLE = "";
const KEPT_ON_BY_DEFAULT = true;

export class HostWindow extends Resource {
    private _reported = false;
    private _fullscreen = false;
    private _fullscreenSwitchable = false;
    private _fullscreenNeedsPlayerAction = false;
    private _fullscreenChanged = false;
    private _fullscreenRefused = false;
    private _requestedFullscreen: boolean | undefined = undefined;
    private _pointerHidden = false;
    private _title = NO_TITLE;
    private _screenReported = false;
    private _keepScreenOn = KEPT_ON_BY_DEFAULT;
    private _keepScreenOnSupported = false;
    private _keepScreenOnAskedEarly: boolean | undefined = undefined;
    private _orientation: GameOrientation = DEFAULT_GAME_ORIENTATION;
    private _orientationAskedEarly: GameOrientation | undefined = undefined;
    private _commands: HostCommands | undefined = undefined;
    private _channel = NO_CHANNEL;

    public get reported(): boolean {
        return this._reported;
    }

    public get fullscreen(): boolean {
        return this._fullscreen;
    }

    public get fullscreenSwitchable(): boolean {
        return this._fullscreenSwitchable;
    }

    public get fullscreenNeedsPlayerAction(): boolean {
        return this._fullscreenNeedsPlayerAction;
    }

    public get fullscreenChanged(): boolean {
        return this._fullscreenChanged;
    }

    public get fullscreenRefused(): boolean {
        return this._fullscreenRefused;
    }

    public get pointerHidden(): boolean {
        return this._pointerHidden;
    }

    public get title(): string {
        return this._title;
    }

    public get keepScreenOn(): boolean {
        return this._keepScreenOnAskedEarly ?? this._keepScreenOn;
    }

    public get keepScreenOnSupported(): boolean {
        return this._keepScreenOnSupported;
    }

    public get orientation(): GameOrientation {
        return this._orientationAskedEarly ?? this._orientation;
    }

    public useHostCommands(commands: HostCommands): void {
        if (commands === this._commands) return;
        this._commands = commands;
        this._channel = commands.channel(HOST_WINDOW_CHANNEL_NAME);
    }

    public askForState(): void {
        this.beginRecord(HOST_WINDOW_OPCODES.reportState);
    }

    public requestFullscreen(fullscreen: boolean): void {
        if (!this._fullscreenSwitchable) return;
        this._requestedFullscreen = fullscreen;
        this.beginRecord(HOST_WINDOW_OPCODES.setFullscreen).pushField(fieldOfFlag(fullscreen));
    }

    public hidePointer(hidden: boolean): void {
        if (!this._reported || hidden === this._pointerHidden) return;
        this._pointerHidden = hidden;
        this.beginRecord(HOST_WINDOW_OPCODES.setPointerHidden).pushField(fieldOfFlag(hidden));
    }

    public showTitle(title: string): void {
        if (title === this._title) return;
        this._title = title;
        if (this._reported) this.sendTitle();
    }

    public requestKeepScreenOn(keepScreenOn: boolean): void {
        if (!this._screenReported) {
            this._keepScreenOnAskedEarly = keepScreenOn;
            return;
        }
        if (keepScreenOn === this._keepScreenOn) return;
        this._keepScreenOn = keepScreenOn;
        this.beginRecord(HOST_WINDOW_OPCODES.setKeepScreenOn).pushField(fieldOfFlag(keepScreenOn));
    }

    public requestOrientation(orientation: GameOrientation): void {
        if (!this._screenReported) {
            this._orientationAskedEarly = orientation;
            return;
        }
        if (orientation === this._orientation) return;
        this._orientation = orientation;
        this.beginRecord(HOST_WINDOW_OPCODES.setOrientation).pushField(GAME_ORIENTATIONS.indexOf(orientation));
    }

    public beginFrame(events: readonly InputEvent[]): void {
        this._fullscreenChanged = false;
        this._fullscreenRefused = false;
        for (let i = 0; i < events.length; i++) {
            const event = events[i];
            if (event.type === "windowState") this.applyState(event);
            else if (event.type === "screenState") this.applyScreenState(event);
        }
    }

    private applyState(event: WindowStateEvent): void {
        if (this._reported && event.fullscreen !== this._fullscreen) this._fullscreenChanged = true;
        if (this._requestedFullscreen !== undefined && event.fullscreen !== this._requestedFullscreen) this._fullscreenRefused = true;
        this._requestedFullscreen = undefined;
        if (!this._reported && this._title !== NO_TITLE) this.sendTitle();
        this._reported = true;
        this._fullscreen = event.fullscreen;
        this._fullscreenSwitchable = event.fullscreenSwitchable;
        this._fullscreenNeedsPlayerAction = event.fullscreenNeedsPlayerAction;
    }

    private applyScreenState(event: ScreenStateEvent): void {
        this._keepScreenOnSupported = event.keepScreenOnSupported;
        if (this._screenReported) return;
        this._screenReported = true;
        this._keepScreenOn = event.keepScreenOn;
        this._orientation = event.orientation;
        const keepScreenOn = this._keepScreenOnAskedEarly, orientation = this._orientationAskedEarly;
        this._keepScreenOnAskedEarly = undefined;
        this._orientationAskedEarly = undefined;
        if (keepScreenOn !== undefined) this.requestKeepScreenOn(keepScreenOn);
        if (orientation !== undefined) this.requestOrientation(orientation);
    }

    private sendTitle(): void {
        this.beginRecord(HOST_WINDOW_OPCODES.setTitle).pushPayload(new TextEncoder().encode(this._title).slice().buffer);
    }

    private beginRecord(opcode: number): HostCommands {
        const commands = this._commands;
        if (commands === undefined) throw new Error("HostWindow needs HOST_WINDOW_SYSTEMS: name HostWindow in code so the generator adds them, or call createSystems(world, HOST_WINDOW_SYSTEMS)");
        commands.beginRecord(this._channel, opcode);
        return commands;
    }
}

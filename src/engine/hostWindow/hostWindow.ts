import {Resource} from "../core/resource";
import type {HostCommands} from "../hostCommands/hostCommands";
import type {InputEvent, WindowStateEvent} from "../input/inputEvent";
import {fieldOfFlag, HOST_WINDOW_CHANNEL_NAME, HOST_WINDOW_OPCODES} from "./hostWindowCommands";

const NO_CHANNEL = -1;

export class HostWindow extends Resource {
    private _reported = false;
    private _fullscreen = false;
    private _fullscreenSwitchable = false;
    private _fullscreenChanged = false;
    private _pointerHidden = false;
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

    public get fullscreenChanged(): boolean {
        return this._fullscreenChanged;
    }

    public get pointerHidden(): boolean {
        return this._pointerHidden;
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
        this.beginRecord(HOST_WINDOW_OPCODES.setFullscreen).pushField(fieldOfFlag(fullscreen));
    }

    public hidePointer(hidden: boolean): void {
        if (!this._reported || hidden === this._pointerHidden) return;
        this._pointerHidden = hidden;
        this.beginRecord(HOST_WINDOW_OPCODES.setPointerHidden).pushField(fieldOfFlag(hidden));
    }

    public beginFrame(events: readonly InputEvent[]): void {
        this._fullscreenChanged = false;
        for (let i = 0; i < events.length; i++) {
            const event = events[i];
            if (event.type === "windowState") this.applyState(event);
        }
    }

    private applyState(event: WindowStateEvent): void {
        if (this._reported && event.fullscreen !== this._fullscreen) this._fullscreenChanged = true;
        this._reported = true;
        this._fullscreen = event.fullscreen;
        this._fullscreenSwitchable = event.fullscreenSwitchable;
    }

    private beginRecord(opcode: number): HostCommands {
        const commands = this._commands;
        if (commands === undefined) throw new Error("HostWindow needs HOST_WINDOW_SYSTEMS: name HostWindow in code so the generator adds them, or call createSystems(world, HOST_WINDOW_SYSTEMS)");
        commands.beginRecord(this._channel, opcode);
        return commands;
    }
}

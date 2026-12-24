import type {GamepadAxis} from "../input/gamepadAxis";
import type {GamepadButton} from "../input/gamepadButton";
import type {GamepadAxisEvent, GamepadButtonEvent, GamepadConnectedEvent, GamepadDisconnectedEvent, InputEvent, InputEventSink} from "../input/inputEvent";

export type GamepadEvent = GamepadConnectedEvent | GamepadDisconnectedEvent | GamepadButtonEvent | GamepadAxisEvent;

interface SeenPad {
    readonly connected: GamepadConnectedEvent;
    readonly buttons: Map<GamepadButton, GamepadButtonEvent>;
    readonly axes: Map<GamepadAxis, GamepadAxisEvent>;
}

const NEUTRAL_VALUE = 0;

export function isGamepadEvent(event: InputEvent): event is GamepadEvent {
    return event.type === "gamepadConnected" || event.type === "gamepadDisconnected" || event.type === "gamepadButton" || event.type === "gamepadAxis";
}

export class HostedWorldGamepads {
    private readonly _seen = new Map<number, SeenPad>();
    private readonly _announcedIds = new Map<number, string>();

    public record(event: GamepadEvent): void {
        switch (event.type) {
            case "gamepadConnected":
                this._seen.set(event.pad, {connected: event, buttons: new Map(), axes: new Map()});
                return;
            case "gamepadDisconnected":
                this._seen.delete(event.pad);
                return;
            case "gamepadButton":
                this._seen.get(event.pad)?.buttons.set(event.button, event);
                return;
            case "gamepadAxis":
                this._seen.get(event.pad)?.axes.set(event.axis, event);
        }
    }

    public forward(event: GamepadEvent, sink: InputEventSink): void {
        if (event.type === "gamepadConnected") this._announcedIds.set(event.pad, event.id);
        else if (event.type === "gamepadDisconnected") this._announcedIds.delete(event.pad);
        sink.enqueue(event);
    }

    public replay(sink: InputEventSink): void {
        for (const [pad, id] of [...this._announcedIds]) {
            if (this._seen.get(pad)?.connected.id !== id) this.forward({type: "gamepadDisconnected", pad}, sink);
        }
        for (const [pad, {connected, buttons, axes}] of this._seen) {
            if (!this._announcedIds.has(pad)) this.forward(connected, sink);
            for (const button of buttons.values()) if (button.pressed || button.value > NEUTRAL_VALUE) sink.enqueue(button);
            for (const axis of axes.values()) if (axis.value !== NEUTRAL_VALUE) sink.enqueue(axis);
        }
    }
}

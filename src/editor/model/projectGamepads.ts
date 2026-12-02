import type {GamepadAxis} from "../../engine/input/gamepadAxis";
import type {GamepadButton} from "../../engine/input/gamepadButton";
import type {GamepadAxisEvent, GamepadButtonEvent, GamepadConnectedEvent, GamepadDisconnectedEvent, InputEvent} from "../../engine/input/inputEvent";

export type GamepadEvent = GamepadConnectedEvent | GamepadDisconnectedEvent | GamepadButtonEvent | GamepadAxisEvent;

interface SeenPad {
    readonly id: string;
    readonly standardMapping: boolean;
    readonly buttons: Map<GamepadButton, GamepadButtonEvent>;
    readonly axes: Map<GamepadAxis, GamepadAxisEvent>;
}

const RELEASED_BUTTON_VALUE = 0;
const CENTERED_AXIS_VALUE = 0;

export function isGamepadEvent(event: InputEvent): event is GamepadEvent {
    return event.type === "gamepadConnected" || event.type === "gamepadDisconnected" || event.type === "gamepadButton" || event.type === "gamepadAxis";
}

export class ProjectGamepads {
    private readonly seen = new Map<number, SeenPad>();
    private readonly announcedIds = new Map<number, string>();

    public record(event: GamepadEvent): void {
        switch (event.type) {
            case "gamepadConnected":
                this.seen.set(event.pad, {id: event.id, standardMapping: event.standardMapping, buttons: new Map(), axes: new Map()});
                return;
            case "gamepadDisconnected":
                this.seen.delete(event.pad);
                return;
            case "gamepadButton":
                this.seen.get(event.pad)?.buttons.set(event.button, event);
                return;
            case "gamepadAxis":
                this.seen.get(event.pad)?.axes.set(event.axis, event);
                return;
        }
    }

    public forwarded(event: GamepadEvent): void {
        if (event.type === "gamepadConnected") this.announcedIds.set(event.pad, event.id);
        else if (event.type === "gamepadDisconnected") this.announcedIds.delete(event.pad);
    }

    public forgetWorld(): void {
        this.announcedIds.clear();
    }

    public replay(out: InputEvent[]): void {
        for (const [pad, id] of this.announcedIds) {
            if (this.seen.get(pad)?.id === id) continue;
            out.push({type: "gamepadDisconnected", pad});
            this.announcedIds.delete(pad);
        }
        for (const [pad, state] of this.seen) {
            if (this.announcedIds.get(pad) !== state.id) {
                out.push({type: "gamepadConnected", pad, id: state.id, standardMapping: state.standardMapping});
                this.announcedIds.set(pad, state.id);
            }
            for (const button of state.buttons.values()) if (button.pressed || button.value > RELEASED_BUTTON_VALUE) out.push(button);
            for (const axis of state.axes.values()) if (axis.value !== CENTERED_AXIS_VALUE) out.push(axis);
        }
    }
}

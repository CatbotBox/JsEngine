import {NO_MODIFIERS} from "../input/inputEvent";
import type {FocusChangeEvent, InputEvent, InputEventSink, PointerDownEvent, PointerMoveEvent, PointerPosition, PointerUpEvent, WheelScrollEvent} from "../input/inputEvent";
import type {PointerButton} from "../input/pointerButton";
import {HostedWorldGamepads, isGamepadEvent} from "./hostedWorldGamepads";
import {areaContains, childPositionOf} from "./hostedWorldViewArea";
import type {HostedWorldViewArea} from "./hostedWorldViewArea";

export interface HostedWorldInputFrame {
    readonly events: readonly InputEvent[];
    readonly areaOrNone: HostedWorldViewArea | undefined;
    readonly hovered: boolean;
    readonly focused: boolean;
    readonly takesWheel: boolean;
    readonly pressedButtons: ReadonlySet<PointerButton>;
    readonly acceptedKeys: ReadonlySet<InputEvent>;
}

type PositionedEvent = PointerDownEvent | PointerUpEvent | PointerMoveEvent | WheelScrollEvent;

type PointerGesture = "none" | "view" | "elsewhere";

const FOCUS_GAINED: FocusChangeEvent = {type: "focus", focused: true};
const FOCUS_LOST: FocusChangeEvent = {type: "focus", focused: false};
const OUTSIDE_THE_VIEW: PointerPosition = {x: -1, y: -1};

function pointerLeft(): PointerMoveEvent {
    return {type: "pointerMove", ...OUTSIDE_THE_VIEW, ...NO_MODIFIERS};
}

export class HostedWorldInput {
    private _focused = false;
    private _gesture: PointerGesture = "none";
    private _pointerInside = false;
    private _lastArea: HostedWorldViewArea | undefined;
    private readonly _buttonsHeld = new Set<PointerButton>();
    private readonly _gamepads = new HostedWorldGamepads();

    public forward(frame: HostedWorldInputFrame, sink: InputEventSink): void {
        this._lastArea = frame.areaOrNone ?? this._lastArea;
        if (frame.focused && !this._focused) {
            sink.enqueue(FOCUS_GAINED);
            this._gamepads.replay(sink);
        }
        const focusLost = this._focused && !frame.focused;
        this._focused = frame.focused;
        for (const event of frame.events) this.route(event, frame, sink);
        if (focusLost) sink.enqueue(FOCUS_LOST);
        if (!this._pointerInside || frame.hovered || this._gesture === "view") return;
        this._pointerInside = false;
        sink.enqueue(pointerLeft());
    }

    private route(event: InputEvent, frame: HostedWorldInputFrame, sink: InputEventSink): void {
        switch (event.type) {
            case "pointerDown":
                if (this._buttonsHeld.size === 0) this._gesture = frame.pressedButtons.has(event.button) && this.inside(event, frame) ? "view" : "elsewhere";
                this._buttonsHeld.add(event.button);
                if (this._gesture === "view") this.forwardPositioned(event, sink);
                return;
            case "pointerUp":
                if (this._gesture === "view") this.forwardPositioned(event, sink);
                this._buttonsHeld.delete(event.button);
                if (this._buttonsHeld.size === 0) this._gesture = "none";
                return;
            case "pointerMove":
                if (this._gesture === "view" || this.hovers(event, frame)) this.forwardPositioned(event, sink);
                return;
            case "wheel":
                if (frame.takesWheel && (this._gesture === "view" || this.hovers(event, frame))) this.forwardPositioned(event, sink);
                return;
            case "keyDown":
                if (this._focused && frame.acceptedKeys.has(event)) sink.enqueue(event);
                return;
            case "focus":
            case "windowState":
            case "screenWakeState":
                return;
            default:
                this.forwardFocused(event, sink);
        }
    }

    private forwardFocused(event: InputEvent, sink: InputEventSink): void {
        if (isGamepadEvent(event)) {
            this._gamepads.record(event);
            if (this._focused) this._gamepads.forward(event, sink);
        } else if (this._focused) {
            sink.enqueue(event);
        }
    }

    private hovers(event: PositionedEvent, frame: HostedWorldInputFrame): boolean {
        return this._gesture === "none" && frame.hovered && this.inside(event, frame);
    }

    private inside(event: PositionedEvent, {areaOrNone}: HostedWorldInputFrame): boolean {
        return areaOrNone !== undefined && areaContains(areaOrNone, event);
    }

    private forwardPositioned(event: PositionedEvent, sink: InputEventSink): void {
        if (this._lastArea === undefined) return;
        this._pointerInside = true;
        sink.enqueue({...event, ...childPositionOf(this._lastArea, event)});
    }
}

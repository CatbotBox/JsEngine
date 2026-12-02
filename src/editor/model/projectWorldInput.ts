import type {InputEvent, PointerDownEvent, PointerMoveEvent, PointerUpEvent, WheelScrollEvent} from "../../engine/input/inputEvent";
import type {PointerButton} from "../../engine/input/pointerButton";
import {isGamepadEvent, ProjectGamepads} from "./projectGamepads";
import {projectPointerPosition, viewContainsPointer} from "./projectViewPointer";
import type {ProjectViewArea} from "./projectViewPointer";

export interface GameViewInputFrame {
    readonly focused: boolean;
    readonly areaOrNone: ProjectViewArea | undefined;
    readonly events: readonly InputEvent[];
}

type PositionedEvent = PointerDownEvent | PointerUpEvent | PointerMoveEvent | WheelScrollEvent;

type PointerGesture = "none" | "view" | "editor";

const FOCUS_GAINED: InputEvent = {type: "focus", focused: true};
const FOCUS_LOST: InputEvent = {type: "focus", focused: false};

export class ProjectWorldInput {
    private focused = false;
    private gesture: PointerGesture = "none";
    private readonly buttonsHeld = new Set<PointerButton>();
    private lastArea: ProjectViewArea | undefined;
    private worldReplaced = false;
    private readonly gamepads = new ProjectGamepads();

    public forward(frame: GameViewInputFrame): InputEvent[] {
        const forwarded: InputEvent[] = [];
        if (frame.areaOrNone !== undefined) this.lastArea = frame.areaOrNone;
        if (frame.focused !== this.focused) {
            this.focused = frame.focused;
            forwarded.push(frame.focused ? FOCUS_GAINED : FOCUS_LOST);
            if (frame.focused) this.gamepads.replay(forwarded);
        } else if (this.worldReplaced && this.focused) {
            this.gamepads.replay(forwarded);
        }
        this.worldReplaced = false;
        for (const event of frame.events) this.route(event, frame.areaOrNone, forwarded);
        return forwarded;
    }

    public worldChanged(): void {
        this.gamepads.forgetWorld();
        this.worldReplaced = true;
    }

    private route(event: InputEvent, areaOrNone: ProjectViewArea | undefined, out: InputEvent[]): void {
        switch (event.type) {
            case "pointerDown":
                if (this.buttonsHeld.size === 0) this.gesture = this.inside(event, areaOrNone) ? "view" : "editor";
                this.buttonsHeld.add(event.button);
                if (this.gesture === "view") out.push(this.mapped(event));
                return;
            case "pointerUp":
                if (this.gesture === "view") out.push(this.mapped(event));
                this.buttonsHeld.delete(event.button);
                if (this.buttonsHeld.size === 0) this.gesture = "none";
                return;
            case "pointerMove":
                if (this.gesture === "view" || (this.gesture === "none" && this.inside(event, areaOrNone))) out.push(this.mapped(event));
                return;
            case "wheel":
                if (this.gesture !== "editor" && this.inside(event, areaOrNone)) out.push(this.mapped(event));
                return;
            default:
                this.routeFocused(event, out);
        }
    }

    private routeFocused(event: InputEvent, out: InputEvent[]): void {
        if (isGamepadEvent(event)) this.gamepads.record(event);
        if (!this.focused) return;
        out.push(event);
        if (isGamepadEvent(event)) this.gamepads.forwarded(event);
    }

    private inside(event: PositionedEvent, areaOrNone: ProjectViewArea | undefined): boolean {
        return areaOrNone !== undefined && viewContainsPointer(areaOrNone, event.x, event.y);
    }

    private mapped<E extends PositionedEvent>(event: E): E {
        const area = this.lastArea;
        return area === undefined ? event : {...event, ...projectPointerPosition(area, event.x, event.y)};
    }
}

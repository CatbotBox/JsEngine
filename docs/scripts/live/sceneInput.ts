import {HostedWorldInput} from "@jsengine/engine/hostedWorlds";
import type {HostedWorldInputFrame, HostedWorldViewArea, HostedWorldViewSize, LaidOutViewRect} from "@jsengine/engine/hostedWorlds";
import {NO_MODIFIERS, PointerButton} from "@jsengine/engine/input";
import type {InputEvent, Key, PointerPosition} from "@jsengine/engine/input";
import {HALF} from "@jsengine/engine/math";
import {InputBatches} from "./inputBatches";
import type {SceneView} from "./sceneView";

export interface SceneInputFrame extends Omit<HostedWorldInputFrame, "areaOrNone" | "takesWheel"> {
    readonly rect: LaidOutViewRect;
    readonly uiScale: number;
}

interface ViewInput {
    readonly view: SceneView;
    readonly forwarder: HostedWorldInput;
    readonly batches: InputBatches;
}

const NEVER = -1;
const KEEPS_WHEEL = false;
const NO_EVENTS: readonly InputEvent[] = [];
const NO_KEYS: ReadonlySet<InputEvent> = new Set();
const NO_BUTTONS: ReadonlySet<PointerButton> = new Set();
const LEFT_BUTTON: ReadonlySet<PointerButton> = new Set([PointerButton.Left]);

function areaOf({rect, uiScale}: SceneInputFrame, units: HostedWorldViewSize, isAlone: boolean): HostedWorldViewArea {
    const left = rect.x * uiScale, top = rect.y * uiScale, width = rect.width * uiScale, height = rect.height * uiScale;
    const down = units.height / height, across = isAlone ? units.width / width : down;
    return {
        left: left + (width - units.width / across) * HALF,
        top,
        visibleLeft: Math.max(left, rect.clipLeft * uiScale),
        visibleTop: Math.max(top, rect.clipTop * uiScale),
        visibleRight: Math.min(left + width, rect.clipRight * uiScale),
        visibleBottom: Math.min(top + height, rect.clipBottom * uiScale),
        childUnitsPerUnitX: across,
        childUnitsPerUnitY: down,
    };
}

export class SceneInput {
    public isFed = false;
    private readonly _inputs: readonly ViewInput[];
    private _deliveredAtTick = NEVER;

    public constructor(views: readonly SceneView[]) {
        this._inputs = views.map(view => ({view, forwarder: new HostedWorldInput(), batches: new InputBatches()}));
    }

    public forward(frame: SceneInputFrame): void {
        const isAlone = this._inputs.length === 1;
        for (const {view, forwarder, batches} of this._inputs) {
            const {screenUnits} = view;
            forwarder.forward({...frame, areaOrNone: screenUnits === undefined ? undefined : areaOf(frame, screenUnits, isAlone), takesWheel: KEEPS_WHEEL}, batches);
        }
    }

    public tap({x, y}: PointerPosition, {rect, uiScale}: Pick<SceneInputFrame, "rect" | "uiScale">): void {
        const pointer = {x, y, button: PointerButton.Left, ...NO_MODIFIERS}, frame = {rect, uiScale, focused: false, acceptedKeys: NO_KEYS};
        this.forward({...frame, events: [{type: "pointerMove", ...pointer}, {type: "pointerDown", ...pointer}], hovered: true, pressedButtons: LEFT_BUTTON});
        this.endBatches();
        this.forward({...frame, events: [{type: "pointerUp", ...pointer}], hovered: true, pressedButtons: NO_BUTTONS});
        this.forward({...frame, events: NO_EVENTS, hovered: false, pressedButtons: NO_BUTTONS});
        this.endBatches();
    }

    public tapKey(key: Key): void {
        this.keyDown(key);
        this.keyUp(key);
    }

    public keyDown(key: Key): void {
        this.sendApart({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
    }

    public keyUp(key: Key): void {
        this.sendApart({type: "keyUp", key, ...NO_MODIFIERS});
    }

    public deliver(): void {
        const {tickCount} = this._inputs[0].view.child.time;
        if (this._inputs[0].batches.isEmpty && this._inputs.every(({batches}) => batches.isEmpty) || tickCount === this._deliveredAtTick) return;
        if (!this._inputs.every(({view}) => view.child.time.tickCount === tickCount)) return;
        this._deliveredAtTick = tickCount;
        for (const {view, batches} of this._inputs) view.send(batches.take());
    }

    private sendApart(event: InputEvent): void {
        this.endBatches();
        for (const {batches} of this._inputs) batches.enqueue(event);
        this.endBatches();
    }

    private endBatches(): void {
        for (const {batches} of this._inputs) batches.endBatch();
    }
}

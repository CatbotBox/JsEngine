import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {Input, Key} from "@jsengine/engine/input";
import {UiEvents, UiFocus, UiRect} from "@jsengine/engine/ui";
import {TouchScroll} from "../page/touchScroll";
import {WorldDivider} from "./components";
import type {LiveWorld} from "./liveWorld";

const STEP_LEFT = -1;
const STEP_RIGHT = 1;

export class DividerDrag {
    private _held: Entity = NULL_ENTITY;
    private _heldOffColumns = 0;

    public constructor(private readonly world: World) {
    }

    public update(worlds: readonly LiveWorld[]): void {
        const {resources} = this.world, events = resources.get(UiEvents), touch = resources.getOrCreate(TouchScroll);
        for (const {target, x} of events.of("press")) this.hold(worlds, target, x);
        const waitsForTurn = touch.isTouching && !touch.isSideways;
        for (const {target, x} of events.of("drag")) if (target === this._held && !waitsForTurn && !touch.isDragging) this.dragTo(worlds, target, x);
        this.takeKeys(worlds, resources.getOrCreate(UiFocus).focused);
    }

    private dividerAt(entity: Entity): Readonly<WorldDivider> | undefined {
        const {entityManager} = this.world;
        return entityManager.exists(entity) ? entityManager.getComponent<WorldDivider>(entity, WorldDivider) : undefined;
    }

    private hold(worlds: readonly LiveWorld[], target: Entity, x: number): void {
        const divider = this.dividerAt(target), live = divider === undefined ? undefined : worlds[divider.world], rect = this.rectOf(live);
        this._held = NULL_ENTITY;
        if (divider === undefined || live?.sides === undefined || rect === undefined) return;
        this._held = target;
        this._heldOffColumns = x - rect.x - live.sides.edges[divider.index + 1] * rect.width;
    }

    private dragTo(worlds: readonly LiveWorld[], target: Entity, x: number): void {
        const divider = this.dividerAt(target), live = divider === undefined ? undefined : worlds[divider.world], rect = this.rectOf(live);
        if (divider === undefined || live === undefined || rect === undefined || rect.width === 0) return;
        live.sides?.moveDivider(divider.index, (x - this._heldOffColumns - rect.x) / rect.width);
        live.wake();
    }

    private takeKeys(worlds: readonly LiveWorld[], focused: Entity): void {
        const divider = this.dividerAt(focused), live = divider === undefined ? undefined : worlds[divider.world];
        if (divider === undefined || live === undefined) return;
        for (const event of this.world.resources.get(Input).events) {
            if (event.type !== "keyDown" || event.ctrl || event.alt || event.meta || event.key !== Key.Left && event.key !== Key.Right) continue;
            live.sides?.stepDivider(divider.index, event.key === Key.Left ? STEP_LEFT : STEP_RIGHT);
            live.wake();
        }
    }

    private rectOf(live: LiveWorld | undefined): Readonly<UiRect> | undefined {
        return live?.place === undefined ? undefined : this.world.entityManager.getComponent<UiRect>(live.place.surface, UiRect);
    }
}

import {NULL_ENTITY} from "../core/entity";
import type {Entity} from "../core/entity";
import type {World} from "../core/world";
import type {InputEvent, KeyDownEvent} from "../input/inputEvent";
import {isPlainEscape} from "../ui/input/uiEscape";
import {UiFocus} from "../ui/input/uiFocus";
import type {UiKeyHandler} from "../ui/input/uiKeyHandlers";
import {HostedWorldView} from "./hostedWorldView";

export class HostedWorldViewKeys implements UiKeyHandler {
    public readonly accepted = new Set<InputEvent>();

    public constructor(private readonly _world: World) {
    }

    public ownerOf(focused: Entity): Entity {
        return this.runningViewOn(focused) === undefined ? NULL_ENTITY : focused;
    }

    public keyDown(event: KeyDownEvent, focused: Entity): boolean {
        const view = this.runningViewOn(focused);
        if (view === undefined) return false;
        if (view.escape === "leavesView" && isPlainEscape(event)) this._world.resources.tryGet(UiFocus)?.blur();
        else this.accepted.add(event);
        return true;
    }

    public typed(_text: string, focused: Entity): boolean {
        return this.runningViewOn(focused) !== undefined;
    }

    private runningViewOn(focused: Entity): HostedWorldView | undefined {
        const entityManager = this._world.entityManager;
        if (focused === NULL_ENTITY || !entityManager.exists(focused)) return undefined;
        const view = entityManager.getComponent<HostedWorldView>(focused, HostedWorldView);
        return view?.state === "running" ? view : undefined;
    }
}

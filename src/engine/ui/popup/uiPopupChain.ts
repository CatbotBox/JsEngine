import {ComponentType, EntityCommandBufferSystem, EntityQuery, NULL_ENTITY, Resource, System, Unchanged} from "../../core";
import type {Entity, World} from "../../core";
import {untrackedComponentOf} from "../../scene/sceneHierarchy";
import {UiInputSystemGroup} from "../input/uiInputSystemGroup";
import {UI_POPUP_SORT_ORDER, UiPopup} from "./uiPopup";
import {closeUiPopup, EMITS_CANCEL} from "./uiPopupClose";
import {UiPopupHooks} from "./uiPopupHooks";
import type {UiPopupChainHook} from "./uiPopupHooks";
import {popupContaining} from "./uiPopupScope";
import {UiSortOrder} from "../node/uiSortOrder";
import {UiPopupDismissSystem} from "./uiPopupDismissSystem";
import {UiTextFieldHostSystem} from "../textField/uiTextFieldHostSystem";
import type {SystemCtor} from "../../core/system";

const NOT_CHAINED = -1;
const ROOT_DEPTH = 0;

class UiPopupQuery extends Resource {
    public query: EntityQuery<[typeof UiPopup]> | undefined;
}

function popupQueryOf(world: World): EntityQuery<[typeof UiPopup]> {
    const holder = world.resources.getOrCreate(UiPopupQuery);
    return holder.query ??= new EntityQuery(world, [UiPopup]);
}

function longestChainOf(world: World): number {
    return popupQueryOf(world).entityCountIncludingDisabled();
}

function uiPopupOf(world: World, entity: Entity): Readonly<UiPopup> | undefined {
    if (entity === NULL_ENTITY) return undefined;
    return untrackedComponentOf<UiPopup>(world, entity, ComponentType.of(UiPopup));
}

function parentPopupOf(world: World, popup: Entity): Entity {
    const parent = uiPopupOf(world, popup)?.parentPopup ?? NULL_ENTITY;
    return uiPopupOf(world, parent) === undefined ? NULL_ENTITY : parent;
}

function popupBeneathOf(world: World, popup: Entity): Entity {
    const parent = parentPopupOf(world, popup);
    if (parent !== NULL_ENTITY) return parent;
    const anchor = uiPopupOf(world, popup)?.anchor ?? NULL_ENTITY;
    return popupContaining(world, anchor);
}

function chainStepsTo(world: World, popup: Entity, ancestor: Entity, longestChain: number): number {
    let steps = 0;
    for (let node = parentPopupOf(world, popup); node !== NULL_ENTITY && steps < longestChain; node = parentPopupOf(world, node)) {
        steps++;
        if (node === ancestor) return steps;
    }
    return NOT_CHAINED;
}

function stackDepthOf(world: World, popup: Entity, longestChain: number): number {
    let depth = ROOT_DEPTH;
    for (let node = popupBeneathOf(world, popup); node !== NULL_ENTITY && depth < longestChain; node = popupBeneathOf(world, node)) depth++;
    return depth;
}

export function popupChainRootOf(world: World, popup: Entity): Entity {
    let parent = parentPopupOf(world, popup);
    if (parent === NULL_ENTITY) return popup;
    const longestChain = longestChainOf(world);
    let root = popup;
    for (let steps = 0; parent !== NULL_ENTITY && steps < longestChain; steps++) {
        root = parent;
        parent = parentPopupOf(world, parent);
    }
    return root;
}

export function isChainedBelow(world: World, popup: Entity, ancestor: Entity): boolean {
    if (ancestor === NULL_ENTITY || parentPopupOf(world, popup) === NULL_ENTITY) return false;
    return chainStepsTo(world, popup, ancestor, longestChainOf(world)) !== NOT_CHAINED;
}

export function descendantPopupsOf(world: World, popup: Entity): Entity[] {
    const descendants: Entity[] = [], depths: number[] = [];
    if (uiPopupOf(world, popup) === undefined) return descendants;
    const query = popupQueryOf(world);
    const longestChain = query.entityCountIncludingDisabled();
    query.stream({read: {popup: UiPopup}}, {includeEntity: true}).consume(({entity}) => {
        if (entity === popup) return;
        const depth = chainStepsTo(world, entity, popup, longestChain);
        if (depth === NOT_CHAINED) return;
        let slot = descendants.length;
        while (slot > 0 && depths[slot - 1] < depth) slot--;
        descendants.splice(slot, 0, entity);
        depths.splice(slot, 0, depth);
    });
    return descendants;
}

export function closeUiPopupChain(world: World, popupEntity: Entity, emitsCancel: boolean): void {
    closeUiPopup(world, popupChainRootOf(world, popupEntity), emitsCancel);
}

class PopupChainHook implements UiPopupChainHook {
    public constructor(private readonly _world: World) {
    }

    public closeBelow(popup: Entity, emitsCancel: boolean): void {
        const descendants = descendantPopupsOf(this._world, popup);
        for (let i = 0; i < descendants.length; i++) closeUiPopup(this._world, descendants[i], emitsCancel);
    }

    public holdsPress(origin: Entity, popup: Entity): boolean {
        return isChainedBelow(this._world, popupContaining(this._world, origin), popup);
    }
}

export class UiPopupChainSystem extends System {
    private readonly _popups = this.createEntityQuery([UiPopup, UiSortOrder]);
    private readonly _orphans: Entity[] = [];
    private _hook!: PopupChainHook;

    override systemGroup() {
        return UiInputSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiTextFieldHostSystem, UiPopupDismissSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._popups);
        this.world.ensureSystemExists(EntityCommandBufferSystem);
        this._hook = new PopupChainHook(this.world);
        this.world.resources.getOrCreate(UiPopupHooks).chains = this._hook;
    }

    protected override onDestroy(): void {
        const hooks = this.world.resources.tryGet(UiPopupHooks);
        if (hooks?.chains === this._hook) hooks.chains = undefined;
    }

    onUpdate() {
        const orphans = this._orphans;
        orphans.length = 0;
        const longestChain = this._popups.entityCountIncludingDisabled();
        this._popups.stream({read: {popup: UiPopup}, write: {sortOrder: UiSortOrder}}, {includeEntity: true}).consume(({entity, popup, sortOrder}) => {
            if (!popup.closing && this.orphaned(popup.parentPopup)) orphans.push(entity);
            const order = UI_POPUP_SORT_ORDER + stackDepthOf(this.world, entity, longestChain);
            if (sortOrder.order >= order) return Unchanged;
            sortOrder.order = order;
            return undefined;
        });
        for (let i = 0; i < orphans.length; i++) closeUiPopup(this.world, orphans[i], EMITS_CANCEL);
    }

    private orphaned(parent: Entity): boolean {
        if (parent === NULL_ENTITY) return false;
        const parentPopup = uiPopupOf(this.world, parent);
        return parentPopup === undefined || parentPopup.closing;
    }
}

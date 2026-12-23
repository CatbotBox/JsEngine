import {NULL_ENTITY, System} from "../../core";
import type {Entity} from "../../core";
import {Input} from "../../input/input";
import {UiEvents} from "./uiEvents";
import {KEYBOARD_FOCUS, POINTER_FOCUS, UiFocus} from "./uiFocus";
import {UiFocusable} from "./uiFocusable";
import {focusSettingsOf, TEXT_FIELD_FOCUS} from "./uiFocusability";
import {UiFocusScope} from "./uiFocusScope";
import {isBelowTrap, lowestInputRootSlot} from "./uiInputRoots";
import {UiInputSystemGroup} from "./uiInputSystemGroup";
import {UiInteractable} from "./uiInteractable";
import {UiKeyHandlers} from "./uiKeyHandlers";
import {UiPointerDowns} from "./uiPointerDowns";
import {UiRect} from "../node/uiRect";
import {UiScroll} from "../node/uiScroll";
import {scrollIntoView} from "../node/uiScrollIntoView";
import {NO_UI_STATE, UI_FOCUS_STATE_BITS, UI_STATE_FOCUS_VISIBLE, UI_STATE_FOCUSED, UiState} from "../node/uiState";
import {isTabTraversal, NO_TAB_STOP, UiTabOrder} from "./uiTabOrder";
import {UiTextField} from "../textField/uiTextField";
import {NO_PARENT_INDEX, NOT_IN_TREE, UiTreeIndex} from "../node/uiTreeIndex";
import {UiPointerSystem} from "./uiPointerSystem";
import {UiScrollSystem} from "../node/uiScrollSystem";
import type {SystemCtor} from "../../core/system";

const NO_TREE_VERSION = -1;
const NO_POSITION = 0;

export class UiFocusSystem extends System {
    private readonly _focusables = this.createEntityQuery([UiFocusable]);
    private readonly _implicitFocusables = this.createEntityQuery([UiTextField], [UiFocusable]);
    private readonly _scrolls = this.createEntityQuery([UiScroll, UiRect]);
    private readonly _tabOrder = new UiTabOrder();
    private _observed: Entity = NULL_ENTITY;
    private _observedTreeVersion = NO_TREE_VERSION;
    private _awaitedCreation: Entity = NULL_ENTITY;
    private _shown: Entity = NULL_ENTITY;
    private _shownVisible = false;
    private _revealPending = false;

    override systemGroup() {
        return UiInputSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiPointerSystem, UiScrollSystem];
    }

    protected onCreate() {
        const resources = this.world.resources;
        resources.getOrCreate(Input);
        resources.getOrCreate(UiEvents);
        resources.getOrCreate(UiFocus);
        resources.getOrCreate(UiPointerDowns);
    }

    override onEnable(): void {
        this._observed = NULL_ENTITY;
        this._awaitedCreation = NULL_ENTITY;
        this._shown = NULL_ENTITY;
        this._shownVisible = false;
        this._revealPending = false;
    }

    onUpdate() {
        const resources = this.world.resources;
        const focus = resources.getOrCreate(UiFocus);
        const tree = resources.tryGet(UiTreeIndex);
        const input = resources.getOrCreate(Input);
        this.dropInvalidFocus(focus, tree);
        this.placeAwaitedFocus(focus, tree);
        if (tree !== undefined) this.focusOnPointerDowns(focus, tree, resources.getOrCreate(UiPointerDowns).origins);
        const keyboardTaken = resources.tryGet(UiKeyHandlers)?.keyboardTaker !== undefined;
        if (tree !== undefined && !keyboardTaken && this.traverse(focus, tree, input)) input.claimKeyboard();
        this.showFocus(focus, resources.getOrCreate(UiEvents));
        this.revealFocus(focus, tree);
    }

    private dropInvalidFocus(focus: UiFocus, tree: UiTreeIndex | undefined): void {
        const focused = focus.focused;
        if (focused === NULL_ENTITY) return;
        const treeVersion = tree?.version ?? NO_TREE_VERSION;
        if (focused !== this._observed) {
            if (!this.entityManager.exists(focused) && focused !== this._awaitedCreation) {
                this._awaitedCreation = focused;
                return;
            }
            this._awaitedCreation = NULL_ENTITY;
            this._observed = focused;
            this._observedTreeVersion = treeVersion;
        }
        const leftTree = (tree?.indexOf(focused) ?? NOT_IN_TREE) === NOT_IN_TREE && treeVersion !== this._observedTreeVersion;
        if (leftTree || !this.canHoldFocus(focused)) focus.blur();
    }

    private placeAwaitedFocus(focus: UiFocus, tree: UiTreeIndex | undefined): void {
        const awaited = focus.awaited;
        if (awaited === NULL_ENTITY) return;
        if (!this.entityManager.exists(awaited)) focus.focusWhenShown(NULL_ENTITY);
        else if (tree !== undefined && tree.indexOf(awaited) !== NOT_IN_TREE && this.canHoldFocus(awaited)) focus.focus(awaited, KEYBOARD_FOCUS);
    }

    private awaitsCreation(focused: Entity): boolean {
        return focused !== NULL_ENTITY && focused === this._awaitedCreation;
    }

    private canHoldFocus(entity: Entity): boolean {
        const entityManager = this.entityManager;
        const enabledFocusable = entityManager.exists(entity) && entityManager.isEnabled(entity) && focusSettingsOf(entityManager, entity) !== undefined;
        return enabledFocusable && entityManager.getComponent<UiInteractable>(entity, UiInteractable)?.disabled !== true;
    }

    private focusOnPointerDowns(focus: UiFocus, tree: UiTreeIndex, origins: readonly Entity[]): void {
        for (let i = 0; i < origins.length; i++) {
            const holder = this.nearestFocusable(tree, tree.indexOf(origins[i]));
            if (holder === NULL_ENTITY) focus.blur();
            else if (this.focusesOnClick(holder)) focus.focus(holder, POINTER_FOCUS);
        }
    }

    private nearestFocusable(tree: UiTreeIndex, origin: number): Entity {
        if (origin === NOT_IN_TREE) return NULL_ENTITY;
        for (let node = origin; node !== NO_PARENT_INDEX; node = tree.parentIndex[node]) {
            if (focusSettingsOf(this.entityManager, tree.entities[node]) !== undefined) return tree.entities[node];
        }
        return NULL_ENTITY;
    }

    private focusesOnClick(entity: Entity): boolean {
        return focusSettingsOf(this.entityManager, entity)!.focusOnClick && this.canHoldFocus(entity);
    }

    private traverse(focus: UiFocus, tree: UiTreeIndex, input: Input): boolean {
        const events = input.events;
        let gathered = false;
        let consumed = false;
        for (let i = 0; i < events.length; i++) {
            const event = events[i];
            if (event.type !== "keyDown" || !isTabTraversal(event)) continue;
            if (!gathered) this.gatherTabStops(tree);
            gathered = true;
            const trap = focus.trap;
            const focusedNode = tree.indexOf(focus.focused);
            if (focusedNode === NOT_IN_TREE && focus.focused !== NULL_ENTITY) {
                consumed = true;
                continue;
            }
            const current = focusedNode === NOT_IN_TREE || isBelowTrap(tree, focusedNode, trap) ? NOT_IN_TREE : focusedNode;
            const scope = current === NOT_IN_TREE ? this._tabOrder.topmostRootWithStops(tree, lowestInputRootSlot(tree, trap)) : this.scopeOf(tree, current);
            const next = scope === NO_TAB_STOP ? NO_TAB_STOP : this._tabOrder.next(tree, scope, current, event.shift);
            if (next === NO_TAB_STOP) continue;
            focus.focus(tree.entities[next], KEYBOARD_FOCUS);
            consumed = true;
        }
        return consumed;
    }

    private gatherTabStops(tree: UiTreeIndex): void {
        const order = this._tabOrder;
        order.clear();
        this._focusables.stream({read: {focusable: UiFocusable}, optional: {interactable: UiInteractable}}, {includeEntity: true})
            .consume(({entity, focusable, interactable}) => {
                const node = tree.indexOf(entity);
                if (node !== NOT_IN_TREE && interactable?.disabled !== true) order.add(node, focusable.tabIndex);
            });
        this._implicitFocusables.stream({optional: {interactable: UiInteractable}}, {includeEntity: true}).consume(({entity, interactable}) => {
            const node = tree.indexOf(entity);
            if (node !== NOT_IN_TREE && interactable?.disabled !== true) order.add(node, TEXT_FIELD_FOCUS.tabIndex);
        });
    }

    private scopeOf(tree: UiTreeIndex, node: number): number {
        let outermost = node;
        for (let ancestor = node; ancestor !== NO_PARENT_INDEX; ancestor = tree.parentIndex[ancestor]) {
            if (this.entityManager.hasComponent(tree.entities[ancestor], UiFocusScope)) return ancestor;
            outermost = ancestor;
        }
        return outermost;
    }

    private showFocus(focus: UiFocus, events: UiEvents): void {
        const focused = focus.focused, visible = focus.focusVisible;
        const unchanged = focused === this._shown && visible === this._shownVisible;
        if (unchanged || this.awaitsCreation(focused)) return;
        const previous = this._shown;
        this.writeFocusBits(previous, NO_UI_STATE);
        this.writeFocusBits(focused, visible ? UI_STATE_FOCUSED | UI_STATE_FOCUS_VISIBLE : UI_STATE_FOCUSED);
        if (focused !== previous) {
            this.emit(events, "blur", previous);
            this.emit(events, "focus", focused);
        }
        this._shown = focused;
        this._shownVisible = visible;
        this._revealPending = visible;
    }

    private writeFocusBits(entity: Entity, focusBits: number): void {
        if (entity === NULL_ENTITY || !this.entityManager.exists(entity)) return;
        const state = this.entityManager.getComponent<UiState>(entity, UiState);
        if (state === undefined) return;
        const bits = (state.bits & ~UI_FOCUS_STATE_BITS) | focusBits;
        if (bits !== state.bits) state.bits = bits;
    }

    private emit(events: UiEvents, type: "focus" | "blur", entity: Entity): void {
        if (entity !== NULL_ENTITY && this.entityManager.exists(entity)) events.emit(type, entity, entity, NO_POSITION, NO_POSITION);
    }

    private revealFocus(focus: UiFocus, tree: UiTreeIndex | undefined): void {
        const focused = focus.focused;
        const laidOut = (tree?.indexOf(focused) ?? NOT_IN_TREE) !== NOT_IN_TREE;
        if (!this._revealPending || !laidOut) return;
        this._revealPending = false;
        if (this._scrolls.hasEntity()) scrollIntoView(this.world, focused);
    }
}

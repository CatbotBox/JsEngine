import {EntityCommandBufferSystem, getEntityCreationOrder, NULL_ENTITY, System} from "../core";
import type {Entity} from "../core";
import {Input} from "../input/input";
import {UiEvents} from "./uiEvents";
import {firstTabStopWithin} from "./uiFirstTabStop";
import {UiFocus} from "./uiFocus";
import {EMITS_CANCEL} from "./uiHierarchyClose";
import {isBelowTrap} from "./uiInputRoots";
import {UiInputSystemGroup} from "./uiInputSystemGroup";
import {UiKeyHandlers} from "./uiKeyHandlers";
import {UiModal} from "./uiModal";
import {closeUiModal, forgetUiModal} from "./uiModalClose";
import {UiModalKeys} from "./uiModalKeys";
import {FOCUS_PENDING, FOCUS_SETTLED, NOT_STACKED, UiModalStack} from "./uiModalStack";
import {UiPointerDowns} from "./uiPointerDowns";
import {isWithinEntity} from "./uiPopupScope";
import {UI_MODAL_PRIORITY} from "./uiSystemPriorities";
import {NOT_IN_TREE, UiTreeIndex} from "./uiTreeIndex";

const UNKNOWN_CREATION_ORDER = 0;

function compareCreationOrder(a: Entity, b: Entity): number {
    return (getEntityCreationOrder(a) ?? UNKNOWN_CREATION_ORDER) - (getEntityCreationOrder(b) ?? UNKNOWN_CREATION_ORDER);
}

export class UiModalSystem extends System {
    private readonly _modals = this.createEntityQuery([UiModal]);
    private readonly _appeared: Entity[] = [];
    private _stack!: UiModalStack;
    private _keys!: UiModalKeys;

    override systemGroup() {
        return UiInputSystemGroup;
    }

    override priority(): number {
        return UI_MODAL_PRIORITY;
    }

    protected onCreate() {
        this.world.ensureSystemExists(EntityCommandBufferSystem);
        const resources = this.world.resources;
        resources.getOrCreate(Input);
        resources.getOrCreate(UiEvents);
        resources.getOrCreate(UiFocus);
        resources.getOrCreate(UiPointerDowns);
        this._stack = resources.getOrCreate(UiModalStack);
        this._keys = new UiModalKeys(this.world, this._stack);
        resources.getOrCreate(UiKeyHandlers).addAfterTextField(this._keys);
    }

    protected override onDestroy(): void {
        const resources = this.world.resources;
        resources.tryGet(UiKeyHandlers)?.remove(this._keys);
        resources.tryGet(UiFocus)?.trapWithin(NULL_ENTITY);
    }

    onUpdate() {
        const stack = this._stack;
        if (stack.count === 0 && !this._modals.hasEntity()) return;
        const resources = this.world.resources;
        const focus = resources.getOrCreate(UiFocus);
        this.forgetVanishedModals();
        this.openAppearedModals(focus);
        focus.trapWithin(stack.topmost);
        if (stack.count === 0) return;
        const input = resources.getOrCreate(Input);
        input.claimKeyboard();
        input.claimPointer();
        this.closeOnBackdropPress(resources.getOrCreate(UiPointerDowns).origins);
        const tree = resources.tryGet(UiTreeIndex);
        if (tree !== undefined) this.keepFocusInside(focus, tree);
    }

    private forgetVanishedModals(): void {
        const stack = this._stack, entityManager = this.entityManager;
        for (let index = stack.count - 1; index >= 0; index--) {
            const modal = stack.modalAt(index);
            if (!entityManager.exists(modal) || !entityManager.isEnabled(modal)) forgetUiModal(this.world, modal);
        }
    }

    private openAppearedModals(focus: UiFocus): void {
        const appeared = this._appeared, stack = this._stack;
        appeared.length = 0;
        this._modals.stream({read: {modal: UiModal}}, {includeEntity: true}).consume(({entity, modal}) => {
            if (!modal.closing && stack.indexOf(entity) === NOT_STACKED) appeared.push(entity);
        });
        if (appeared.length > 1) appeared.sort(compareCreationOrder);
        for (let i = 0; i < appeared.length; i++) this.open(appeared[i], focus);
    }

    private open(modal: Entity, focus: UiFocus): void {
        const focused = focus.focused;
        const focusedInside = isWithinEntity(this.world, focused, modal);
        this._stack.push(modal, focusedInside ? NULL_ENTITY : focused, focus.focusVisible, focusedInside ? FOCUS_SETTLED : FOCUS_PENDING);
    }

    private closeOnBackdropPress(origins: readonly Entity[]): void {
        const topmost = this._stack.topmost;
        const modal = this.entityManager.getComponent<UiModal>(topmost, UiModal);
        if (modal === undefined || !modal.dismissOnBackdropPress) return;
        for (let i = 0; i < origins.length; i++) {
            if (origins[i] !== topmost) continue;
            closeUiModal(this.world, topmost, EMITS_CANCEL);
            return;
        }
    }

    private keepFocusInside(focus: UiFocus, tree: UiTreeIndex): void {
        const stack = this._stack, topmost = stack.topmost, index = stack.count - 1;
        if (topmost === NULL_ENTITY || tree.indexOf(topmost) === NOT_IN_TREE) return;
        if (stack.focusPendingAt(index)) {
            stack.settleFocusAt(index);
            if (!isWithinEntity(this.world, focus.focused, topmost)) this.focusFirstStop(tree, topmost, focus, stack.openedFocusVisibleAt(index));
            return;
        }
        const node = tree.indexOf(focus.focused);
        if (node !== NOT_IN_TREE && isBelowTrap(tree, node, topmost)) this.focusFirstStop(tree, topmost, focus, focus.focusVisible);
    }

    private focusFirstStop(tree: UiTreeIndex, modal: Entity, focus: UiFocus, focusVisible: boolean): void {
        const stop = firstTabStopWithin(this.entityManager, tree, modal);
        if (stop === NULL_ENTITY) focus.blur();
        else focus.focus(stop, focusVisible);
    }
}

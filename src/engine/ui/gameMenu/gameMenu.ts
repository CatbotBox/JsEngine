import {commandBufferOf, NULL_ENTITY} from "../../core";
import type {Component, ComponentCtor, Entity, World} from "../../core";
import type {WorldSource} from "../../core/worldSource";
import {Input} from "../../input/input";
import type {InputAction} from "../../input/input";
import {resolveInputActions} from "../../input/inputActionResolution";
import type {ResolvedInputActions} from "../../input/inputActionResolution";
import {PointerButton} from "../../input/pointerButton";
import {wrappedIndex} from "../../math/wrappedIndex";
import type {TextColor} from "../../rendering/textColor";
import type {PrefabAsset} from "../../scene/prefabAsset";
import type {SpawnedPrefab} from "../../scene/prefabTemplate";
import {parentEntityOf} from "../../scene/sceneHierarchy";
import {destroySpawned, spawnNamedPiece, takeNamedPiece} from "../../scene/spawnedPiece";
import {descendantsOf} from "../../translation/hierarchy";
import {UiEvents} from "../input/uiEvents";
import {UiFocus} from "../input/uiFocus";
import {UiInteractable} from "../input/uiInteractable";
import {NO_PARENT_INDEX, NOT_IN_TREE, UiTreeIndex} from "../node/uiTreeIndex";
import {showUiNode, writeUiText} from "../node/uiWrites";
import {canTakeUiFocus, WITHOUT_CANCEL} from "../popup/uiHierarchyClose";
import {UiModal} from "../popup/uiModal";
import {closeUiModal} from "../popup/uiModalClose";
import {UiTextField} from "../textField/uiTextField";
import {isWithinEntity, popupContaining} from "../popup/uiPopupScope";
import {HeldDirections} from "./heldDirections";
import type {MenuButtonComponent} from "./menuButtonComponent";
import {cueMenu, MenuCue} from "./menuCues";
import {isUiDisabled, isUiHovered, MenuPointer, pressesDisabledNode, tabMovedFocus} from "./menuPointer";
import {OpenGameMenu} from "./openGameMenu";

export const MENU_ACTION_NAMES = {
    up: "navigateUp",
    down: "navigateDown",
    left: "navigateLeft",
    right: "navigateRight",
    confirm: "menuConfirm",
    back: "menuBack",
    pause: "pause",
} as const;

export const MenuAxis = {
    Vertical: "vertical",
    Both: "both",
    None: "none",
} as const;

export type MenuAxis = typeof MenuAxis[keyof typeof MenuAxis];

export type ButtonMatch<Button> = (button: Readonly<Button>, entity: Entity) => boolean;

export const MenuStep = {
    Next: 1,
    Previous: -1,
} as const;

export type MenuStep = typeof MenuStep[keyof typeof MenuStep];

const NO_ENTITIES: readonly Entity[] = [];
const EVERY_BUTTON = (): boolean => true;
const NO_STEP = 0;
const NOT_FOUND = -1;
const FIRST = 0;
const SHOWN = true;
const HIDDEN = false;
const NO_MENUS = 0;

const menusOf = new WeakMap<WorldSource, number>();

function nextMenuNameOf(source: WorldSource): string {
    const number = menusOf.get(source) ?? NO_MENUS;
    menusOf.set(source, number + 1);
    return `${source.constructor.name}.menu${number}`;
}

export function enabledMenuButtonOf<Button extends MenuButtonComponent>(world: World, entity: Entity, buttonType: ComponentCtor<Button>): Readonly<Button> | undefined {
    return isUiDisabled(world, entity) ? undefined : world.entityManager.getComponent<Button>(entity, buttonType);
}

function isShownWithin(world: World, entity: Entity, root: Entity): boolean {
    const entityManager = world.entityManager;
    let within = false;
    for (let node: Entity | undefined = entity; node !== undefined; node = parentEntityOf(world, node)) {
        if (!entityManager.exists(node) || !entityManager.isEnabled(node)) return false;
        within ||= node === root;
    }
    return within;
}

export class GameMenu<Button extends MenuButtonComponent> {
    private readonly _pointer = new MenuPointer();
    private readonly _held = new HeldDirections();
    private readonly _buttons: Entity[] = [];
    private readonly _name: string;
    private _actions: ResolvedInputActions<typeof MENU_ACTION_NAMES> | undefined;
    private _root: Entity = NULL_ENTITY;
    private _hasAppeared = false;
    private _entities: readonly Entity[] = NO_ENTITIES;
    private _covered: Entity = NULL_ENTITY;
    private _returnFocus: Entity = NULL_ENTITY;
    private _focusWanted: ButtonMatch<Button> | undefined;
    private _chosen: Entity = NULL_ENTITY;

    public constructor(private readonly _source: WorldSource, private readonly _buttonType: ComponentCtor<Button>, private readonly _axis: MenuAxis = MenuAxis.Vertical) {
        if (_source === undefined) throw new Error("GameMenu got no world: a system has none while its fields are set up, so pass the system itself, as in new GameMenu(this, ...)");
        this._name = nextMenuNameOf(_source);
    }

    public get isOpen(): boolean {
        if (this.isSpawned) this._hasAppeared = true;
        else if (this._hasAppeared) this.forget();
        if (this._root === NULL_ENTITY) this.takeBack();
        return this._root !== NULL_ENTITY;
    }

    public get isSpawned(): boolean {
        return this._world.entityManager.exists(this._root);
    }

    public get root(): Entity {
        return this._root;
    }

    public get entities(): readonly Entity[] {
        const exists = (entity: Entity): boolean => this._world.entityManager.exists(entity);
        if (this.isSpawned && !this._entities.every(exists)) this._entities = this._entities.filter(exists);
        return this._entities;
    }

    public get chosen(): Entity {
        return this._chosen;
    }

    public open(prefab: PrefabAsset, first?: Button["action"]): SpawnedPrefab {
        return this.openCovering(NULL_ENTITY, prefab, first);
    }

    public openOver(prefab: PrefabAsset, first?: Button["action"]): SpawnedPrefab {
        const covered = this.rootOf(this.uiFocus().focused), spawned = this.openCovering(covered, prefab, first);
        showUiNode(this._world, covered, HIDDEN);
        return spawned;
    }

    public adopt(root: Entity): void {
        if (root === this._root) return;
        this.forget();
        this._root = root;
        this._entities = [root, ...descendantsOf(this._world, root)];
    }

    public close(): void {
        if (!this.isOpen) return;
        const world = this._world, covered = this._covered, returnFocus = this._returnFocus, isModal = this.isModal();
        this.leave();
        showUiNode(world, covered, SHOWN);
        if (!isModal && canTakeUiFocus(world, returnFocus)) this.uiFocus().focusWhenShown(returnFocus);
    }

    public leave(): void {
        if (this.isModal()) closeUiModal(this._world, this._root, WITHOUT_CANCEL);
        else destroySpawned(this._world, this._root, this._entities);
        this.forget();
    }

    public focus(wanted: Button["action"] | ButtonMatch<Button>): void {
        this._focusWanted = typeof wanted === "function" ? wanted : button => button.action === wanted;
        this.placeFocus(this._entities.filter(entity => isShownWithin(this._world, entity, this._root)));
    }

    public step(direction: MenuStep, among: ButtonMatch<Button> = EVERY_BUTTON): void {
        if (this.gatherButtons() && !this.waitsForPopup() && this.stepFocus(direction, among)) cueMenu(this._world, MenuCue.Move);
    }

    public focusedButton(): Readonly<Button> | undefined {
        const focused = this.uiFocus().focused;
        return isShownWithin(this._world, focused, this._root) ? this.enabledButtonOf(focused) : undefined;
    }

    public focusedAction(): Button["action"] | undefined {
        return this.focusedButton()?.action;
    }

    public run(back?: Button["action"]): Button["action"] | undefined {
        this._chosen = NULL_ENTITY;
        const world = this._world, input = world.resources.get(Input), pointerMoved = this._pointer.movedFreely(input);
        if (back !== undefined && this.lostCovered()) return back;
        if (back !== undefined && this.wasCancelled()) return this.goBack(back);
        if (!this.gatherButtons() || this.waitsForPopup()) return undefined;
        this.placeFocus(this._buttons);
        this.showFocus();
        const pressed = this.stepOf(direction => this.isPressed(input, direction)), step = this.isBelowModal() ? NO_STEP : this.heldStepOf(input, pressed);
        const confirms = input.actionPressed(this.actions().confirm);
        if (back !== undefined && pressed === NO_STEP && !confirms && this.pressesBack(input)) return this.goBack(back);
        this._chosen = this.clickedButton();
        if (this._chosen === NULL_ENTITY && confirms && this.focusedButton() !== undefined) this._chosen = this.uiFocus().focused;
        const chosen = this._chosen === NULL_ENTITY ? undefined : this.enabledButtonOf(this._chosen);
        if (chosen !== undefined) {
            cueMenu(world, chosen.cue);
            return chosen.action;
        }
        if (pressesDisabledNode(world, input, this._buttons)) cueMenu(world, MenuCue.Denied);
        else if (this.movesFocus(input, step, pointerMoved)) cueMenu(world, MenuCue.Move);
        return undefined;
    }

    public backsOutThrough(action: Button["action"]): boolean {
        const focusedBefore = this.focusedAction(), leaves = focusedBefore === action;
        this.focus(action);
        if (leaves || this.focusedAction() !== focusedBefore) cueMenu(this._world, MenuCue.Back);
        return leaves;
    }

    public buttonOf(action: Button["action"]): Entity {
        const entityManager = this._world.entityManager;
        return this.entities.find(entity => entityManager.getComponent<Button>(entity, this._buttonType)?.action === action) ?? NULL_ENTITY;
    }

    public disable(action: Button["action"], disabled: boolean): void {
        const interactable = this._world.entityManager.getComponent<UiInteractable>(this.buttonOf(action), UiInteractable);
        if (interactable !== undefined && interactable.disabled !== disabled) interactable.disabled = disabled;
    }

    public write(marker: ComponentCtor<Component>, text: string, foregroundOrUnchanged?: TextColor): void {
        for (const entity of this.entities) if (this.has(entity, marker)) writeUiText(this._world, entity, text, foregroundOrUnchanged);
    }

    public show(marker: ComponentCtor<Component>, shown: boolean): void {
        for (const entity of this.entities) if (this.has(entity, marker)) showUiNode(this._world, entity, shown);
    }

    private get _world(): World {
        return this._source.world;
    }

    private has(entity: Entity, marker: ComponentCtor<Component>): boolean {
        return this._world.entityManager.exists(entity) && this._world.entityManager.hasComponent(entity, marker);
    }

    private actions(): ResolvedInputActions<typeof MENU_ACTION_NAMES> {
        this._actions ??= resolveInputActions(this._world, MENU_ACTION_NAMES);
        return this._actions;
    }

    private waitsForPopup(): boolean {
        return popupContaining(this._world, this.uiFocus().focused) !== NULL_ENTITY;
    }

    private uiFocus(): UiFocus {
        return this._world.resources.getOrCreate(UiFocus);
    }

    private openCovering(covered: Entity, prefab: PrefabAsset, first: Button["action"] | undefined): SpawnedPrefab {
        this.leave();
        const world = this._world, spawned = spawnNamedPiece(world, prefab, this._name);
        this._root = spawned.root;
        this._entities = spawned.entities;
        this._covered = covered;
        this._returnFocus = this.uiFocus().focused;
        commandBufferOf(world).addComponent(spawned.root, Object.assign(new OpenGameMenu(), {covered, returnFocus: this._returnFocus}));
        this.focus(button => first === undefined || button.action === first);
        return spawned;
    }

    private takeBack(): void {
        const world = this._world, root = takeNamedPiece(world, this._name);
        if (root === NULL_ENTITY) return;
        this.adopt(root);
        const opened = world.entityManager.getComponent<OpenGameMenu>(root, OpenGameMenu);
        this._hasAppeared = true;
        this._covered = opened?.covered ?? NULL_ENTITY;
        this._returnFocus = opened?.returnFocus ?? NULL_ENTITY;
        if (isShownWithin(world, root, root)) this.focus(EVERY_BUTTON);
    }

    private forget(): void {
        this._root = NULL_ENTITY;
        this._hasAppeared = false;
        this._entities = NO_ENTITIES;
        this._covered = NULL_ENTITY;
        this._returnFocus = NULL_ENTITY;
        this._focusWanted = undefined;
        this._buttons.length = 0;
        this._held.forgetPresses();
    }

    private isModal(): boolean {
        return this.has(this._root, UiModal);
    }

    private gatherButtons(): boolean {
        const tree = this._world.resources.tryGet(UiTreeIndex), root = tree?.indexOf(this._root) ?? NOT_IN_TREE;
        this._buttons.length = 0;
        if (tree === undefined || root === NOT_IN_TREE) return false;
        this._hasAppeared = true;
        for (let node = root; node < tree.subtreeEnd[root]; node++) if (this.has(tree.entities[node], this._buttonType)) this._buttons.push(tree.entities[node]);
        return true;
    }

    private enabledButtonOf(entity: Entity): Readonly<Button> | undefined {
        return enabledMenuButtonOf(this._world, entity, this._buttonType);
    }

    private placeFocus(candidates: readonly Entity[]): void {
        const wanted = this._focusWanted;
        if (wanted === undefined) return;
        const entity = candidates.find(candidate => {
            const button = this.enabledButtonOf(candidate);
            return button !== undefined && wanted(button, candidate);
        });
        if (entity === undefined) return;
        this._focusWanted = undefined;
        this.uiFocus().focus(entity);
    }

    private showFocus(): void {
        const focus = this.uiFocus();
        if (!focus.focusVisible && !this.has(focus.focused, UiTextField) && this.focusedButton() !== undefined) focus.focus(focus.focused);
    }

    private rootOf(entity: Entity): Entity {
        const tree = this._world.resources.tryGet(UiTreeIndex);
        let node = tree?.indexOf(entity) ?? NOT_IN_TREE;
        if (tree === undefined || node === NOT_IN_TREE) return NULL_ENTITY;
        while (tree.parentIndex[node] !== NO_PARENT_INDEX) node = tree.parentIndex[node];
        return tree.entities[node];
    }

    private lostCovered(): boolean {
        return this._covered !== NULL_ENTITY && !this._world.entityManager.exists(this._covered);
    }

    private wasCancelled(): boolean {
        return this._root !== NULL_ENTITY && this._world.resources.tryGet(UiEvents)?.of("cancel").some(cancel => cancel.target === this._root) === true;
    }

    private goBack(back: Button["action"]): Button["action"] {
        cueMenu(this._world, MenuCue.Back);
        return back;
    }

    private pressesBack(input: Input): boolean {
        const {back, pause} = this.actions();
        return input.actionPressed(back) || input.actionPressed(pause);
    }

    private clickedButton(): Entity {
        const click = this._world.resources.tryGet(UiEvents)?.of("click").find(({button, target}) =>
            button === PointerButton.Left && isShownWithin(this._world, target, this._root) && this.enabledButtonOf(target) !== undefined);
        return click?.target ?? NULL_ENTITY;
    }

    private stepOf(goes: (direction: InputAction) => boolean): number {
        if (this._axis === MenuAxis.None) return NO_STEP;
        const {up, down, left, right} = this.actions(), sideways = this._axis === MenuAxis.Both;
        if (goes(down) || (sideways && goes(right))) return MenuStep.Next;
        return goes(up) || (sideways && goes(left)) ? MenuStep.Previous : NO_STEP;
    }

    private heldStepOf(input: Input, pressed: number): number {
        const {up, down, left, right} = this.actions(), hearsKeys = !input.keyboardClaimed || this.isModal();
        this._held.follow(this._world, [up, down, left, right], direction => this.isPressed(input, direction));
        return pressed === NO_STEP ? this.stepOf(direction => this._held.repeats(this._world, direction, hearsKeys)) : pressed;
    }

    private isBelowModal(): boolean {
        const modal = this.uiFocus().trap;
        return modal !== NULL_ENTITY && !isWithinEntity(this._world, this._root, modal);
    }

    private isPressed(input: Input, action: InputAction): boolean {
        if (input.actionPressed(action)) return true;
        return this.isModal() && input.events.some(event => event.type === "keyDown" && !event.repeat && input.isActionEvent(event, action));
    }

    private movesFocus(input: Input, step: number, pointerMoved: boolean): boolean {
        if (step !== NO_STEP) return this.stepFocus(step, EVERY_BUTTON);
        if (tabMovedFocus(this._world, input)) return true;
        const hovered = pointerMoved && !this.has(this.uiFocus().focused, UiTextField) ? this.hoveredButton() : NULL_ENTITY;
        return !this.has(hovered, UiTextField) && this.takesFocus(hovered);
    }

    private stepFocus(step: number, among: ButtonMatch<Button>): boolean {
        const enabled = this._buttons.filter(entity => {
            const button = this.enabledButtonOf(entity);
            return button !== undefined && among(button, entity);
        });
        if (enabled.length === 0) return false;
        const current = enabled.indexOf(this.uiFocus().focused);
        if (current === NOT_FOUND) return this.takesFocus(enabled[step === MenuStep.Next ? FIRST : enabled.length - 1]);
        return this.takesFocus(enabled[wrappedIndex(current + step, enabled.length)]);
    }

    private takesFocus(button: Entity): boolean {
        const focus = this.uiFocus(), moves = button !== NULL_ENTITY && focus.focused !== button;
        if (button !== NULL_ENTITY) focus.focus(button);
        return moves;
    }

    private hoveredButton(): Entity {
        const world = this._world, tree = world.resources.get(UiTreeIndex), root = tree.indexOf(this._root);
        for (let node = root + 1; node < tree.subtreeEnd[root]; node++) {
            const entity = tree.entities[node];
            if (!this.has(entity, UiInteractable) || !isUiHovered(world, entity) || isUiDisabled(world, entity)) continue;
            return this.enabledButtonOf(entity) === undefined ? this.buttonBeside(tree, tree.parentIndex[node]) : entity;
        }
        return NULL_ENTITY;
    }

    private buttonBeside(tree: UiTreeIndex, parentNode: number): Entity {
        for (let node = parentNode; node < tree.subtreeEnd[parentNode]; node++) if (this.enabledButtonOf(tree.entities[node]) !== undefined) return tree.entities[node];
        return NULL_ENTITY;
    }
}

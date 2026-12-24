import {NULL_ENTITY, System} from "../../core";
import type {Entity} from "../../core";
import {Input} from "../../input/input";
import type {InputEvent, KeyDownEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {PointerButton} from "../../input/pointerButton";
import {chordMatches, UiChordParser} from "./uiChord";
import {UiEvents} from "./uiEvents";
import {UiFocus} from "./uiFocus";
import {isBelowTrap, lowestInputRootSlot} from "./uiInputRoots";
import {UiInputSystemGroup} from "./uiInputSystemGroup";
import {UiInteractable} from "./uiInteractable";
import {UiKeyHandlers} from "./uiKeyHandlers";
import {UiShortcut} from "./uiShortcut";
import {isTabTraversal} from "./uiTabOrder";
import {UiTextFieldKeys} from "../textField/uiTextFieldKeys";
import {NO_PARENT_INDEX, NOT_IN_TREE, UiTreeIndex} from "../node/uiTreeIndex";
import {UiTextFieldSystem} from "../textField/uiTextFieldSystem";
import type {SystemCtor} from "../../core/system";

const NO_POSITION = 0;

function isActivation(event: KeyDownEvent): boolean {
    const activationKey = event.key === Key.Enter || event.key === Key.Space;
    return activationKey && !event.ctrl && !event.alt && !event.shift && !event.meta;
}

export class UiKeyboardSystem extends System {
    private readonly _chords = new UiChordParser();
    private _events: UiEvents | undefined;
    private _keyHandlers: UiKeyHandlers | undefined;
    private _trap: Entity = NULL_ENTITY;
    private _fieldKeys!: UiTextFieldKeys;

    override systemGroup() {
        return UiInputSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiTextFieldSystem];
    }

    protected onCreate() {
        const resources = this.world.resources;
        resources.getOrCreate(Input);
        resources.getOrCreate(UiEvents);
        resources.getOrCreate(UiFocus);
        this._fieldKeys = new UiTextFieldKeys(this.world);
    }

    onUpdate() {
        const resources = this.world.resources;
        const tree = resources.tryGet(UiTreeIndex);
        if (tree === undefined) return;
        const input = resources.getOrCreate(Input);
        const focus = resources.getOrCreate(UiFocus);
        this._trap = focus.trap;
        const focused = this.focusAboveTrap(tree, focus.focused);
        this._events = resources.getOrCreate(UiEvents);
        this._keyHandlers = resources.tryGet(UiKeyHandlers);
        const events = input.events;
        const taker = this._keyHandlers?.keyboardTaker;
        let consumed = false;
        for (let i = 0; i < events.length; i++) {
            const event = events[i];
            if (taker !== undefined) {
                if (taker.take(event, input)) consumed = true;
                continue;
            }
            if (this.routeToField(event, focused)) consumed = true;
            const routedKey = event.type === "keyDown" && !isTabTraversal(event);
            if (routedKey && this.route(event, tree, focused)) consumed = true;
        }
        if (consumed) input.claimKeyboard();
    }

    private focusAboveTrap(tree: UiTreeIndex, focused: Entity): Entity {
        const node = tree.indexOf(focused);
        return node !== NOT_IN_TREE && isBelowTrap(tree, node, this._trap) ? NULL_ENTITY : focused;
    }

    private routeToField(event: InputEvent, focused: Entity): boolean {
        const fieldKeys = this._fieldKeys;
        switch (event.type) {
            case "text":
                return this._keyHandlers?.typed(event.text, focused, this.world) === true || fieldKeys.typed(event.text, focused);
            case "paste":
                return fieldKeys.pasted(event.text, focused);
            case "clipboard":
                return fieldKeys.clipboardCommand(event.command, focused);
            case "composition":
                return fieldKeys.composed(event.text, event.caret, focused);
            default:
                return false;
        }
    }

    private route(event: KeyDownEvent, tree: UiTreeIndex, focused: Entity): boolean {
        if (this._keyHandlers?.keyDown(event, focused, this.world) === true) return true;
        if (this._fieldKeys.keyDown(event, focused)) return true;
        if (this._keyHandlers?.keyDownAfterTextField(event, focused, this.world) === true) return true;
        const focusedNode = tree.indexOf(focused);
        if (focusedNode === NOT_IN_TREE) return this.fireGlobalShortcut(event, tree, focused);
        const activatesFocused = isActivation(event) && this.accepts(focused, "click");
        if (activatesFocused && event.repeat) return true;
        if (activatesFocused) {
            const click = this._events!.emit("click", focused, focused, NO_POSITION, NO_POSITION);
            click.button = PointerButton.Left;
            return true;
        }
        return this.routeAlongFocusPath(event, tree, focusedNode, focused) || this.fireGlobalShortcut(event, tree, focused);
    }

    private routeAlongFocusPath(event: KeyDownEvent, tree: UiTreeIndex, focusedNode: number, focused: Entity): boolean {
        for (let node = focusedNode; node !== NO_PARENT_INDEX; node = tree.parentIndex[node]) {
            const entity = tree.entities[node];
            if (this.fireShortcut(event, entity, focused)) return true;
            if (!this.accepts(entity, "keys")) continue;
            const keyDown = this._events!.emit("keyDown", entity, focused, NO_POSITION, NO_POSITION);
            keyDown.key = event.key;
            keyDown.repeat = event.repeat;
            keyDown.setModifiers(event);
            return true;
        }
        return false;
    }

    private fireGlobalShortcut(event: KeyDownEvent, tree: UiTreeIndex, focused: Entity): boolean {
        const roots = tree.roots;
        const lowestSlot = lowestInputRootSlot(tree, this._trap);
        for (let slot = roots.length - 1; slot >= lowestSlot; slot--) {
            const root = tree.entities[roots[slot]];
            if (this.fireShortcut(event, root, focused === NULL_ENTITY ? root : focused)) return true;
        }
        return false;
    }

    private fireShortcut(event: KeyDownEvent, entity: Entity, origin: Entity): boolean {
        const shortcut = this.entityManager.getComponent<UiShortcut>(entity, UiShortcut);
        const matches = shortcut !== undefined && chordMatches(this._chords.parse(shortcut.chord), event);
        if (!matches) return false;
        this._events!.emit("shortcut", entity, origin, NO_POSITION, NO_POSITION).name = shortcut.name;
        return true;
    }

    private accepts(entity: Entity, interest: "click" | "keys"): boolean {
        const interactable = this.entityManager.getComponent<UiInteractable>(entity, UiInteractable);
        return interactable !== undefined && interactable[interest] && !interactable.disabled;
    }
}

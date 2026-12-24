import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Component, ComponentCtor, Entity, World} from "@jsengine/engine/core";
import {Key} from "@jsengine/engine/input";
import type {KeyDownEvent} from "@jsengine/engine/input";
import {chordMatches, UiChordParser, UiFocus, UiShortcut, UiTextField} from "@jsengine/engine/ui";
import type {UiKeyHandler} from "@jsengine/engine/ui";
import {parentEntityOf} from "@jsengine/engine/scene";
import {keyChordOf} from "../../model/commandRegistry";
import type {KeyEventLike, RegisteredCommand} from "../../model/commandRegistry";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {EditorAppGameView, EditorAppHierarchy} from "./components";
import type {EditorAppCommands} from "./editorAppCommands";

const CONSUMED = true;
const NOT_CONSUMED = false;
const TEXT_EDITS_UNKNOWN = true;
const DOM_ARROW_KEYS: ReadonlyMap<Key, string> = new Map([[Key.Up, "ArrowUp"], [Key.Down, "ArrowDown"], [Key.Left, "ArrowLeft"], [Key.Right, "ArrowRight"]]);

export function commandKeyOf(event: KeyDownEvent): KeyEventLike {
    return {key: DOM_ARROW_KEYS.get(event.key) ?? event.key, ctrlKey: event.ctrl, metaKey: event.meta, shiftKey: event.shift, altKey: event.alt};
}

export class EditorAppCommandKeys implements UiKeyHandler {
    private readonly _chords = new UiChordParser();

    public constructor(private readonly _world: World, private readonly _commands: EditorAppCommands, private readonly _workspaceOrNone: () => EditorWorkspace | undefined) {
    }

    public keyDown(event: KeyDownEvent, focusedOrNull: Entity): boolean {
        const focused = this._world.entityManager.exists(focusedOrNull) ? focusedOrNull : NULL_ENTITY;
        if (this.yieldsTo(event, focused)) return NOT_CONSUMED;
        this._commands.entityKeysFocused = focused === NULL_ENTITY || this.isWithin(focused, EditorAppHierarchy);
        const inTextEntry = focused !== NULL_ENTITY && this._world.entityManager.hasComponent(focused, UiTextField);
        if (!inTextEntry && this._commands.refusedRename.takesNameKey(event, this._world.platform.now())) return CONSUMED;
        const resolution = this._commands.registry.resolveKey(keyChordOf(commandKeyOf(event)), {inTextEntry, textEdited: TEXT_EDITS_UNKNOWN});
        if (resolution.kind !== "bound") return NOT_CONSUMED;
        const {command} = resolution;
        if (command.runAlone() || event.repeat) return CONSUMED;
        if (command === this._commands.edit.rename) this._commands.refusedRename.begin(command.stateAlone(), this._workspaceOrNone(), this._world.platform.now());
        else if (command.explainsWhenDisabled()) this.explainUnavailable(command);
        return CONSUMED;
    }

    private yieldsTo(event: KeyDownEvent, focused: Entity): boolean {
        if ((this._world.resources.tryGet(UiFocus)?.trap ?? NULL_ENTITY) !== NULL_ENTITY) return true;
        if (focused === NULL_ENTITY) return false;
        return this.isWithin(focused, EditorAppGameView) || this.hasOwnShortcut(event, focused);
    }

    private hasOwnShortcut(event: KeyDownEvent, focused: Entity): boolean {
        const entityManager = this._world.entityManager;
        for (let node: Entity | undefined = focused; node !== undefined; node = parentEntityOf(this._world, node)) {
            const shortcut = entityManager.getComponent<UiShortcut>(node, UiShortcut);
            if (shortcut !== undefined && chordMatches(this._chords.parse(shortcut.chord), event)) return true;
        }
        return false;
    }

    private isWithin(focused: Entity, marker: ComponentCtor<Component>): boolean {
        const entityManager = this._world.entityManager;
        for (let node: Entity | undefined = focused; node !== undefined; node = parentEntityOf(this._world, node)) {
            if (entityManager.hasComponent(node, marker)) return true;
        }
        return false;
    }

    private explainUnavailable(command: RegisteredCommand): void {
        const state = command.stateAlone();
        const workspace = this._workspaceOrNone();
        if (workspace === undefined || workspace.closed || state.reason === undefined) return;
        workspace.notice("warn", `${state.label}: ${state.reason}`);
    }
}

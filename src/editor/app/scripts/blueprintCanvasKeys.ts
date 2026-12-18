import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {Key} from "@jsengine/engine/input";
import type {KeyDownEvent} from "@jsengine/engine/input";
import type {UiKeyHandler} from "@jsengine/engine/ui";
import type {BlueprintCommands} from "../../model/blueprints";
import {chordKey, keyChordOf, parseShortcut} from "../../model/commandRegistry";
import {commandKeyOf} from "./commandKeys";
import {EditorAppBlueprintLiterals} from "./blueprintComponents";
import {EditorAppProject} from "./editorAppProject";
import {isWithinEntity, isWithinMarked} from "./entityAncestry";

type BlueprintKeyAction = (commands: BlueprintCommands) => void;

const CONSUMED = true;
const NOT_CONSUMED = false;
const CONTROLLER_KEYS: ReadonlyMap<Key, string> = new Map([[Key.Escape, "Escape"], [Key.Delete, "Delete"], [Key.Backspace, "Backspace"]]);
const ALWAYS_CONSUMED_KEYS: ReadonlySet<Key> = new Set([Key.Delete, Key.Backspace]);

const SHORTCUTS: readonly (readonly [string, BlueprintKeyAction])[] = [
    ["Ctrl+C", commands => commands.copy.runAlone()],
    ["Ctrl+X", commands => commands.copy.runAlone() && commands.remove.runAlone()],
    ["Ctrl+V", commands => commands.paste.runAlone()],
    ["Ctrl+D", commands => commands.duplicate.runAlone()],
    ["Ctrl+A", commands => commands.selectAll.runAlone()],
    ["Ctrl+S", commands => commands.save.runAlone()],
    ["F", commands => commands.frame.runAlone()],
    ["Home", commands => commands.frameAll.runAlone()],
    ["=", commands => commands.zoomIn.runAlone()],
    ["-", commands => commands.zoomOut.runAlone()],
    ["0", commands => commands.resetZoom.runAlone()],
    ["Space", commands => commands.addNode.runAlone()],
    ["F9", commands => commands.toggleBreakpoint.runAlone()],
];

const ACTIONS: ReadonlyMap<string, BlueprintKeyAction> = new Map(SHORTCUTS.map(([shortcut, action]) => [chordKey(parseShortcut(shortcut)), action]));

export class EditorAppBlueprintKeys implements UiKeyHandler {
    public constructor(private readonly world: World) {
    }

    public ownerOf(focused: Entity): Entity {
        const canvas = this.project().blueprints.placement.canvas;
        return this.onCanvas(focused, canvas) ? canvas : NULL_ENTITY;
    }

    public keyDown(event: KeyDownEvent, focused: Entity): boolean {
        const project = this.project(), blueprints = project.blueprints;
        const canvas = blueprints.canvas();
        if (canvas === undefined || !this.onCanvas(focused, blueprints.placement.canvas)) return NOT_CONSUMED;
        const controllerKey = CONTROLLER_KEYS.get(event.key);
        if (controllerKey !== undefined) return canvas.keyDown(controllerKey) || ALWAYS_CONSUMED_KEYS.has(event.key);
        const action = ACTIONS.get(chordKey(keyChordOf(commandKeyOf(event))));
        if (action === undefined) return NOT_CONSUMED;
        if (!event.repeat) action(project.commands.blueprint);
        return CONSUMED;
    }

    private onCanvas(focused: Entity, canvas: Entity): boolean {
        return isWithinEntity(this.world, focused, canvas) && !isWithinMarked(this.world, focused, EditorAppBlueprintLiterals);
    }

    private project(): EditorAppProject {
        return this.world.resources.getOrCreate(EditorAppProject);
    }
}

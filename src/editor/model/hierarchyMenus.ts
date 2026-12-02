import type {Entity} from "../../engine/core";
import {commandEntry, commandEntryFor, MENU_SEPARATOR} from "./commandMenuEntries";
import type {MenuEntry} from "./commandMenuEntries";
import type {Command} from "./commandRegistry";
import type {EditCommands} from "./editCommands";
import type {EntityCommands} from "./entityCommands";
import type {SceneCommands} from "./sceneCommands";
import type {SceneEntry} from "./sceneTabs";

export interface HierarchyMenuCommands {
    readonly edit: Pick<EditCommands, "cut" | "copy" | "paste" | "duplicate" | "rename" | "remove">;
    readonly entity: Pick<EntityCommands, "createEmpty" | "createEmptyChild">;
}

export interface SceneMenuCommands {
    readonly scene: SceneCommands;
    readonly file: {readonly setStartScene: Command<string | undefined>};
}

export function hierarchyMenu(commands: HierarchyMenuCommands, clicked: Entity | undefined, selection: readonly Entity[]): MenuEntry[] {
    const {edit, entity} = commands;
    return [
        commandEntry(entity.createEmpty),
        commandEntryFor(entity.createEmptyChild, clicked),
        MENU_SEPARATOR,
        commandEntryFor(edit.cut, selection),
        commandEntryFor(edit.copy, selection),
        commandEntry(edit.paste),
        commandEntryFor(edit.duplicate, selection),
        commandEntryFor(edit.rename, clicked),
        commandEntryFor(edit.remove, selection),
    ];
}

export function sceneMenu(commands: SceneMenuCommands, entry: SceneEntry): MenuEntry[] {
    const scene = commands.scene;
    return [
        commandEntryFor(scene.setActive, entry),
        MENU_SEPARATOR,
        commandEntryFor(scene.save, entry),
        commandEntryFor(scene.saveAs, entry),
        MENU_SEPARATOR,
        entry.loaded ? commandEntryFor(scene.unload, entry) : commandEntryFor(scene.load, entry),
        commandEntryFor(scene.remove, entry),
        MENU_SEPARATOR,
        commandEntryFor(commands.file.setStartScene, entry.path ?? undefined),
    ];
}

import type {Entity, World} from "@jsengine/engine/core";
import type {ProjectStart} from "../../model/projectStart";
import {endOfPath} from "../../model/recentProjects";
import {NO_TEXT, showDisabled, showEnabled, showText} from "./dialogTree";
import {RECENT_PATH_WIDTH} from "./startScreenModal";
import {showStartScreenLibrary} from "./startScreenLibrary";
import type {StartScreenModal} from "./startScreenModal";

export function openingText(path: string): string {
    return `Opening ${path}…`;
}

function showLine(world: World, entity: Entity, text: string): void {
    showText(world, entity, text);
    showEnabled(world, entity, text.length > 0);
}

export function showStartScreenState(world: World, shown: StartScreenModal, start: ProjectStart): void {
    const opening = start.phase === "opening";
    showLine(world, shown.busy, opening ? openingText(start.openingPath) : NO_TEXT);
    showLine(world, shown.problem, start.problem ?? NO_TEXT);
    showDisabled(world, shown.browse, opening);
    showDisabled(world, shown.openFolder, opening);
    showDisabled(world, shown.newProject, opening);
    showEnabled(world, shown.pairing, start.pairingNeeded);
    showEnabled(world, shown.projects, !start.pairingNeeded && start.probed && start.library === undefined);
    showStartScreenLibrary(world, shown.library, start, Date.now());
    showDisabled(world, shown.pair, opening);
    showEnabled(world, shown.noRecent, start.recent.length === 0);
    for (const [index, slot] of shown.slots.entries()) {
        const listed = start.recent[index];
        showEnabled(world, slot.row, listed !== undefined);
        showText(world, slot.open, listed?.name ?? NO_TEXT);
        showText(world, slot.path, listed === undefined ? NO_TEXT : endOfPath(listed.path, RECENT_PATH_WIDTH));
        showDisabled(world, slot.open, opening);
        showDisabled(world, slot.forget, opening);
    }
}

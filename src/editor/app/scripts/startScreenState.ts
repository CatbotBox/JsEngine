import type {Entity, World} from "@jsengine/engine/core";
import type {ProjectStart} from "../../model/projectStart";
import {endOfPath} from "../../model/recentProjects";
import {NO_TEXT, showDisabled, showEnabled, showText} from "./dialogTree";
import {RECENT_PATH_WIDTH} from "./startScreenModal";
import type {StartScreenModal} from "./startScreenModal";

export function openingText(path: string): string {
    return `Opening ${path}…`;
}

function showLine(world: World, entity: Entity, text: string): void {
    showText(world, entity, text);
    showEnabled(world, entity, text.length > 0);
}

function showExamples(world: World, shown: StartScreenModal, start: ProjectStart, opening: boolean): void {
    showEnabled(world, shown.examples, start.examples.length > 0 && !start.pairingNeeded);
    showEnabled(world, shown.onPhone, start.onPhone);
    for (const [index, slot] of shown.exampleSlots.entries()) {
        const example = start.examples[index];
        showEnabled(world, slot.row, example !== undefined);
        showText(world, slot.open, example?.title ?? NO_TEXT);
        showText(world, slot.description, example?.description ?? NO_TEXT);
        showDisabled(world, slot.open, opening);
    }
}

export function showStartScreenState(world: World, shown: StartScreenModal, start: ProjectStart): void {
    const opening = start.phase === "opening";
    showLine(world, shown.busy, opening ? openingText(start.openingPath) : NO_TEXT);
    showLine(world, shown.problem, start.problem ?? NO_TEXT);
    showDisabled(world, shown.browse, opening);
    showDisabled(world, shown.openFolder, opening);
    showDisabled(world, shown.newProject, opening);
    showEnabled(world, shown.pairing, start.pairingNeeded);
    const offersExamples = start.examples.length > 0;
    showEnabled(world, shown.projects, !start.pairingNeeded && start.probed && !offersExamples);
    showExamples(world, shown, start, opening);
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

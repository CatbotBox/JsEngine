import type {Entity, World} from "@jsengine/engine/core";
import {UiButton} from "@jsengine/engine/ui";
import type {UiEvents} from "@jsengine/engine/ui";
import {NEW_PROJECT_BUTTON_TEXT} from "../../model/newProjectForm";
import {PROJECTS_PER_PAGE} from "../../model/projectLibraryModel";
import type {ProjectLibraryModel} from "../../model/projectLibraryModel";
import {FORGET_FOLDER_TEXT, libraryProjectText, OPEN_FOLDER_TEXT, storageTexts} from "../../model/projectLibraryTexts";
import type {ProjectOpener, ProjectStart} from "../../model/projectStart";
import {buttonParts, columnLayout, DIALOG_ROW_GAP, fixedWidth, NO_TEXT, rowLayout, showDisabled, showEnabled, showText, textOf, wrappedTextParts} from "./dialogTree";
import type {DialogTree} from "./dialogTree";

interface LibraryProjectSlot {
    readonly row: Entity;
    readonly open: Entity;
    readonly state: Entity;
    readonly rename: Entity;
    readonly duplicate: Entity;
    readonly export: Entity;
    readonly delete: Entity;
}

export interface StartScreenLibrary {
    readonly root: Entity;
    readonly onPhone: Entity;
    readonly none: Entity;
    readonly slots: readonly LibraryProjectSlot[];
    readonly pages: Entity;
    readonly newer: Entity;
    readonly older: Entity;
    readonly newProject: Entity;
    readonly import: Entity;
    readonly openFolder: Entity;
    readonly examples: readonly Entity[];
    readonly note: Entity;
    readonly warning: Entity;
    readonly busy: Entity;
    readonly problem: Entity;
}

export const YOUR_PROJECTS_HEADING = "Your projects";
export const NO_PROJECTS_TEXT = "No projects yet. Make a new one, or open an example: you get a copy of your own.";
export const EXAMPLES_HEADING = "Open a copy of an example";
export const BEST_ON_COMPUTER_TEXT = "Best on a computer: the editor needs a bigger screen and a keyboard.";
export const IMPORT_TEXT = "Import a Zip…";
export const MAX_EXAMPLE_PROJECTS = 4;

const DELETE_TEXT = "Delete";
const NAME_WIDTH = 24;
const STATE_WIDTH = 52;
const LIBRARY_TEXT_WIDTH = 96;
const NO_GAP = 0;

function projectSlot(tree: DialogTree, parent: Entity, index: number): LibraryProjectSlot {
    const row = tree.add(parent, `project${index}`, [columnLayout(NO_GAP)]), line = tree.add(row, `project${index}Line`, [rowLayout(DIALOG_ROW_GAP)]);
    const button = (name: string, text: string): Entity => tree.add(line, `project${index}${name}`, buttonParts(text));
    const open = tree.add(line, `project${index}Open`, [new UiButton(), textOf(NO_TEXT), fixedWidth(NAME_WIDTH)]);
    const rename = button("Rename", "Rename"), duplicate = button("Duplicate", "Duplicate"), exporting = button("Export", "Export"), deleting = button("Delete", DELETE_TEXT);
    const state = tree.add(row, `project${index}State`, [textOf(NO_TEXT, tree.look.note), fixedWidth(STATE_WIDTH)]);
    return {row, open, state, rename, duplicate, export: exporting, delete: deleting};
}

export function spawnStartScreenLibrary(tree: DialogTree, parent: Entity): StartScreenLibrary {
    const root = tree.add(parent, "library", [columnLayout(DIALOG_ROW_GAP)]), width = tree.contentWidth(LIBRARY_TEXT_WIDTH);
    const onPhone = tree.add(root, "onPhone", wrappedTextParts(BEST_ON_COMPUTER_TEXT, width, tree.look.problem));
    const warning = tree.add(root, "storageWarning", wrappedTextParts(NO_TEXT, width, tree.look.problem));
    tree.add(root, "yourProjects", [textOf(YOUR_PROJECTS_HEADING)]);
    const none = tree.add(root, "noProjects", [textOf(NO_PROJECTS_TEXT, tree.look.note)]);
    const slots = Array.from({length: PROJECTS_PER_PAGE}, (_, index) => projectSlot(tree, root, index));
    const pages = tree.add(root, "pages", [rowLayout(DIALOG_ROW_GAP)]);
    const newer = tree.add(pages, "newer", buttonParts("Newer")), older = tree.add(pages, "older", buttonParts("Older"));
    const making = tree.add(root, "making", [rowLayout(DIALOG_ROW_GAP)]);
    const newProject = tree.add(making, "libraryNewProject", buttonParts(NEW_PROJECT_BUTTON_TEXT)), importing = tree.add(making, "import", buttonParts(IMPORT_TEXT)), openFolder = tree.add(making, "openProjectFolder", buttonParts(OPEN_FOLDER_TEXT));
    tree.add(root, "examplesHeading", [textOf(EXAMPLES_HEADING)]);
    const examplesRow = tree.add(root, "examples", [rowLayout(DIALOG_ROW_GAP)]);
    const examples = Array.from({length: MAX_EXAMPLE_PROJECTS}, (_, index) => tree.add(examplesRow, `example${index}`, buttonParts(NO_TEXT)));
    const note = tree.add(root, "storageNote", wrappedTextParts(NO_TEXT, width, tree.look.note));
    const busy = tree.add(root, "libraryBusy", wrappedTextParts(NO_TEXT, width, tree.look.note)), problem = tree.add(root, "libraryProblem", wrappedTextParts(NO_TEXT, width, tree.look.problem));
    return {root, onPhone, none, slots, pages, newer, older, newProject, import: importing, openFolder, examples, note, warning, busy, problem};
}

function showLine(world: World, entity: Entity, textOrNone: string | undefined): void {
    showText(world, entity, textOrNone ?? NO_TEXT);
    showEnabled(world, entity, textOrNone !== undefined && textOrNone.length > 0);
}

export function showStartScreenLibrary(world: World, shown: StartScreenLibrary, start: ProjectStart, nowMs: number): void {
    const model = start.library;
    showEnabled(world, shown.root, model !== undefined && !start.pairingNeeded);
    if (model === undefined) return;
    const resting = start.phase !== "opening" && model.busy === undefined, listed = model.shown;
    showEnabled(world, shown.onPhone, model.onPhone);
    showEnabled(world, shown.none, model.projects.length === 0);
    for (const [index, slot] of shown.slots.entries()) {
        const project = listed[index];
        showEnabled(world, slot.row, project !== undefined);
        showText(world, slot.open, project?.name ?? NO_TEXT);
        showText(world, slot.state, project === undefined ? NO_TEXT : libraryProjectText(project, nowMs));
        for (const button of [slot.rename, slot.duplicate, slot.export]) showEnabled(world, button, project?.inFolder === undefined);
        showText(world, slot.delete, project?.inFolder === undefined ? DELETE_TEXT : FORGET_FOLDER_TEXT);
        for (const button of [slot.open, slot.rename, slot.duplicate, slot.export, slot.delete]) showDisabled(world, button, !resting);
    }
    showEnabled(world, shown.pages, model.hasNewer || model.hasOlder);
    showDisabled(world, shown.newer, !model.hasNewer);
    showDisabled(world, shown.older, !model.hasOlder);
    showEnabled(world, shown.openFolder, model.offersFolders);
    for (const button of [shown.newProject, shown.import, shown.openFolder]) showDisabled(world, button, !resting);
    for (const [index, button] of shown.examples.entries()) {
        const example = model.examples[index];
        showEnabled(world, button, example !== undefined);
        showText(world, button, example?.title ?? NO_TEXT);
        showDisabled(world, button, !resting);
    }
    const storage = model.storage === undefined ? undefined : storageTexts(model.storage);
    showLine(world, shown.note, storage?.note);
    showLine(world, shown.warning, storage?.warningOrNone);
    showLine(world, shown.busy, model.busy);
    showLine(world, shown.problem, model.problem);
}

function followProjects(shown: StartScreenLibrary, events: UiEvents, model: ProjectLibraryModel, start: ProjectStart, opener: ProjectOpener): void {
    for (const [index, slot] of shown.slots.entries()) {
        const project = model.shown[index];
        if (project === undefined) continue;
        if (events.clicked(slot.open)) {
            void model.askToKeepStorage();
            void start.openNext(model.allowed(project), opener);
        }
        if (events.clicked(slot.rename)) void model.rename(project);
        if (events.clicked(slot.duplicate)) void model.duplicate(project);
        if (events.clicked(slot.export)) void model.export(project);
        if (events.clicked(slot.delete)) void model.delete(project);
    }
}

export function followStartScreenLibrary(shown: StartScreenLibrary, events: UiEvents, start: ProjectStart, opener: ProjectOpener): void {
    const model = start.library;
    if (model === undefined) return;
    followProjects(shown, events, model, start, opener);
    if (events.clicked(shown.newer)) model.showNewer();
    if (events.clicked(shown.older)) model.showOlder();
    if (events.clicked(shown.newProject)) start.openNewProject();
    if (events.clicked(shown.import)) void start.openNext(model.import(), opener);
    if (events.clicked(shown.openFolder)) void start.openNext(model.openFolder(), opener);
    for (const [index, button] of shown.examples.entries()) {
        const example = model.examples[index];
        if (example !== undefined && events.clicked(button)) void start.openNext(model.copyExample(example), opener);
    }
}

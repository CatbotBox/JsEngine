import {commandBufferOf} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {shortText} from "@jsengine/engine/project";
import {Children} from "@jsengine/engine/translation";
import {UiButton, UiScroll, UiSize} from "@jsengine/engine/ui";
import type {UiEvents} from "@jsengine/engine/ui";
import {NEW_PROJECT_BUTTON_TEXT} from "../../model/newProjectForm";
import type {ProjectLibraryModel} from "../../model/projectLibraryModel";
import {libraryProjectText, storageTexts} from "../../model/projectLibraryTexts";
import type {ProjectOpener, ProjectStart} from "../../model/projectStart";
import {buttonParts, columnLayout, cutTextOf, DIALOG_ROW_GAP, fixedWidth, NO_TEXT, rowLayout, showDisabled, showEnabled, showText, textOf, wrappedTextParts} from "./dialogTree";
import type {DialogTree} from "./dialogTree";
import {editorAppLookOf} from "./editorAppLook";
import type {EditorAppLook} from "./editorAppLook";
import {UiTreeBuilder} from "./uiTreeBuilder";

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
    readonly list: Entity;
    readonly slots: LibraryProjectSlot[];
    readonly newProject: Entity;
    readonly import: Entity;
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

const NAME_WIDTH = 24;
const STATE_WIDTH = 52;
const LIBRARY_TEXT_WIDTH = 96;
const NO_GAP = 0;
const FIRST_SLOTS = 5;
const LIST_HEIGHT_IN_CELLS = 24;
const LIST_HEIGHT_IN_WINDOW = 15;
const SCROLLBAR_WIDTH = 1;
const MAX_LINE_CHARACTERS = 800;
const MAX_LINES = 8;
const SCREEN_NAME = "startScreen";

export function projectListHeight(look: EditorAppLook): number {
    return look.dialog.fieldLabels === "beside" ? LIST_HEIGHT_IN_CELLS : LIST_HEIGHT_IN_WINDOW;
}

function projectSlot(tree: UiTreeBuilder, look: EditorAppLook, parent: Entity, index: number): LibraryProjectSlot {
    const row = tree.add(parent, `project${index}`, [columnLayout(NO_GAP)]), line = tree.add(row, `project${index}Line`, [rowLayout(DIALOG_ROW_GAP)]);
    const button = (name: string, text: string): Entity => tree.add(line, `project${index}${name}`, buttonParts(text));
    const open = tree.add(line, `project${index}Open`, [new UiButton(), cutTextOf(NO_TEXT), fixedWidth(NAME_WIDTH)]);
    const rename = button("Rename", "Rename"), duplicate = button("Duplicate", "Duplicate"), exporting = button("Export", "Export"), deleting = button("Delete", "Delete");
    const state = tree.add(row, `project${index}State`, [cutTextOf(NO_TEXT, look.note), fixedWidth(STATE_WIDTH)]);
    return {row, open, state, rename, duplicate, export: exporting, delete: deleting};
}

export function spawnStartScreenLibrary(tree: DialogTree, parent: Entity): StartScreenLibrary {
    const root = tree.add(parent, "library", [columnLayout(DIALOG_ROW_GAP)]), width = tree.contentWidth(LIBRARY_TEXT_WIDTH);
    const onPhone = tree.add(root, "onPhone", wrappedTextParts(BEST_ON_COMPUTER_TEXT, width, tree.look.problem));
    const warning = tree.add(root, "storageWarning", wrappedTextParts(NO_TEXT, width, tree.look.problem));
    tree.add(root, "yourProjects", [textOf(YOUR_PROJECTS_HEADING)]);
    const none = tree.add(root, "noProjects", [textOf(NO_PROJECTS_TEXT, tree.look.note)]);
    const list = tree.add(root, "projectList", [new UiScroll(), Object.assign(columnLayout(DIALOG_ROW_GAP), {paddingRight: SCROLLBAR_WIDTH}), Object.assign(new UiSize(), {maxHeight: projectListHeight(tree.look)})]);
    const slots = Array.from({length: FIRST_SLOTS}, (_, index) => projectSlot(tree, tree.look, list, index));
    const making = tree.add(root, "making", [rowLayout(DIALOG_ROW_GAP)]);
    const newProject = tree.add(making, "libraryNewProject", buttonParts(NEW_PROJECT_BUTTON_TEXT)), importing = tree.add(making, "import", buttonParts(IMPORT_TEXT));
    tree.add(root, "examplesHeading", [textOf(EXAMPLES_HEADING)]);
    const examplesRow = tree.add(root, "examples", [rowLayout(DIALOG_ROW_GAP)]);
    const examples = Array.from({length: MAX_EXAMPLE_PROJECTS}, (_, index) => tree.add(examplesRow, `example${index}`, buttonParts(NO_TEXT)));
    const note = tree.add(root, "storageNote", wrappedTextParts(NO_TEXT, width, tree.look.note));
    const busy = tree.add(root, "libraryBusy", wrappedTextParts(NO_TEXT, width, tree.look.note)), problem = tree.add(root, "libraryProblem", wrappedTextParts(NO_TEXT, width, tree.look.problem));
    return {root, onPhone, none, list, slots, newProject, import: importing, examples, note, warning, busy, problem};
}

function addSlots(world: World, {list, slots}: StartScreenLibrary, count: number): void {
    if (slots.length >= count || !world.entityManager.exists(list)) return;
    const tree = new UiTreeBuilder(world, SCREEN_NAME), look = editorAppLookOf(world);
    while (slots.length < count) slots.push(projectSlot(tree, look, list, slots.length));
    tree.finish();
    commandBufferOf(world).setComponent(list, new Children(...slots.map(({row}) => row)));
}

function joinedTexts(textsOrNone: readonly (string | undefined)[]): string {
    return textsOrNone.filter(text => text !== undefined && text.length > 0).join(" ");
}

function showLine(world: World, entity: Entity, textOrNone: string | undefined): void {
    showText(world, entity, shortText(textOrNone ?? NO_TEXT, MAX_LINE_CHARACTERS, MAX_LINES));
    showEnabled(world, entity, textOrNone !== undefined && textOrNone.length > 0);
}

export function showStartScreenLibrary(world: World, shown: StartScreenLibrary, start: ProjectStart, nowMs: number): void {
    const model = start.library;
    showEnabled(world, shown.root, model !== undefined && !start.pairingNeeded);
    if (model === undefined) return;
    const resting = start.phase !== "opening" && model.busy === undefined, listed = model.projects;
    addSlots(world, shown, listed.length);
    showEnabled(world, shown.onPhone, model.onPhone);
    showEnabled(world, shown.none, model.projects.length === 0);
    for (const [index, slot] of shown.slots.entries()) {
        const project = listed[index];
        if (!world.entityManager.exists(slot.row)) continue;
        showEnabled(world, slot.row, project !== undefined);
        showText(world, slot.open, project?.name ?? NO_TEXT);
        showText(world, slot.state, project === undefined ? NO_TEXT : libraryProjectText(project, nowMs));
        for (const button of [slot.open, slot.rename, slot.duplicate, slot.export, slot.delete]) showDisabled(world, button, !resting);
    }
    showEnabled(world, shown.list, listed.length > 0);
    for (const button of [shown.newProject, shown.import]) showDisabled(world, button, !resting);
    for (const [index, button] of shown.examples.entries()) {
        const example = model.examples[index];
        showEnabled(world, button, example !== undefined);
        showText(world, button, example?.title ?? NO_TEXT);
        showDisabled(world, button, !resting);
    }
    const storage = model.storage === undefined ? undefined : storageTexts(model.storage);
    showLine(world, shown.note, joinedTexts([storage?.note, model.drawingNoteOrNone]));
    showLine(world, shown.warning, joinedTexts([model.gamesProblemOrNone, storage?.warningOrNone]));
    showLine(world, shown.busy, model.busy);
    showLine(world, shown.problem, model.problem);
}

function followProjects(shown: StartScreenLibrary, events: UiEvents, model: ProjectLibraryModel, start: ProjectStart, opener: ProjectOpener): void {
    for (const [index, slot] of shown.slots.entries()) {
        const project = model.projects[index];
        if (project === undefined) continue;
        if (events.clicked(slot.open)) {
            void model.askToKeepStorage();
            void start.open(project.id, opener);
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
    if (events.clicked(shown.newProject)) start.openNewProject();
    if (events.clicked(shown.import)) void start.openNext(model.import(), opener);
    for (const [index, button] of shown.examples.entries()) {
        const example = model.examples[index];
        if (example !== undefined && events.clicked(button)) void start.openNext(model.copyExample(example), opener);
    }
}

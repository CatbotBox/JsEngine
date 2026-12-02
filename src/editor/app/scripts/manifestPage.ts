import type {Entity} from "@jsengine/engine/core";
import {PROJECT_TARGETS} from "@jsengine/engine/project";
import {UiDropdown, UiTextField, UiToggle} from "@jsengine/engine/ui";
import type {ManifestDraft, ManifestProblemArea} from "../../model/projectManifestEdits";
import {listFieldText, listFieldValues, startSceneChoices} from "../../model/projectSettingsChoices";
import {
    BROKEN_MANIFEST_TEXT, ENTRY_HINT, GENERATED_ENTRY_LABEL, KEEP_HINT, OWN_ENTRY_LABEL, OWN_ENTRY_PLACEHOLDER, SCHEMAS_HINT, SETTINGS_LOADING_TEXT,
    SYSTEM_NAME_PLACEHOLDER, SYSTEMS_EXCLUDE_HINT, SYSTEMS_INCLUDE_HINT, TARGET_LABELS, TARGETS_HINT, TYPE_NAME_PLACEHOLDER,
} from "../../model/projectSettingsTexts";
import {DIALOG_ROW_GAP, fixedWidth, NO_TEXT, rowLayout, textOf} from "./dialogTree";
import {SettingsPage} from "./settingsPage";
import {SETTINGS_FIELD_WIDTH} from "./settingsPageContext";
import type {SettingsPageContext} from "./settingsPageContext";
import {selectedIn, textIn, toggledIn} from "./widgetValues";

type ManifestListKey = "schemasExclude" | "systemsInclude" | "systemsExclude" | "keep";

interface ManifestList {
    readonly key: ManifestListKey;
    readonly label: string;
    readonly placeholder: string;
    readonly hint: string;
}

type ManifestEdit = (change: (current: ManifestDraft) => ManifestDraft) => void;

const MANIFEST_LISTS: readonly ManifestList[] = [
    {key: "schemasExclude", label: "Schemas: exclude", placeholder: TYPE_NAME_PLACEHOLDER, hint: SCHEMAS_HINT},
    {key: "systemsInclude", label: "Systems: include", placeholder: SYSTEM_NAME_PLACEHOLDER, hint: SYSTEMS_INCLUDE_HINT},
    {key: "systemsExclude", label: "Systems: exclude", placeholder: SYSTEM_NAME_PLACEHOLDER, hint: SYSTEMS_EXCLUDE_HINT},
    {key: "keep", label: "Keep", placeholder: TYPE_NAME_PLACEHOLDER, hint: KEEP_HINT},
];
const ENTRY_NOTE = `Off: ${GENERATED_ENTRY_LABEL}. ${ENTRY_HINT}`;
const LIST_NOTE_SUFFIX = " Separate names with commas.";
const ENTRY_PATH_WIDTH = 34;

function addEntry(page: SettingsPage, root: Entity, entry: string | null, edit: ManifestEdit): void {
    const world = page.context.world;
    const row = page.labeled(root, "entry", "Entry", [rowLayout(DIALOG_ROW_GAP)]);
    const own = page.add(row, "entryOwn", [Object.assign(new UiToggle(), {on: entry !== null}), textOf(OWN_ENTRY_LABEL)]);
    const path = page.add(row, "entryPath", [Object.assign(new UiTextField(), {text: entry ?? NO_TEXT, placeholder: OWN_ENTRY_PLACEHOLDER}), fixedWidth(ENTRY_PATH_WIDTH)]);
    page.onChange(own, () => edit(current => ({...current, entry: toggledIn(world, own) ? textIn(world, path) : null})));
    page.onChange(path, () => {
        const toggle = world.entityManager.getComponent<UiToggle>(own, UiToggle);
        if (toggle !== undefined) toggle.on = true;
        edit(current => ({...current, entry: textIn(world, path)}));
    });
    page.note(root, "entryNote", ENTRY_NOTE);
}

function addStartScene(page: SettingsPage, root: Entity, current: string, edit: ManifestEdit): void {
    const choices = startSceneChoices(page.context.model.projectFiles, current);
    const dropdown = Object.assign(new UiDropdown(), {options: choices.map(choice => choice.label), selected: choices.findIndex(choice => choice.value === current)});
    const scene = page.labeled(root, "startScene", "Start scene", [dropdown, fixedWidth(SETTINGS_FIELD_WIDTH)]);
    page.onChange(scene, () => {
        const chosen = choices[selectedIn(page.context.world, scene)];
        if (chosen !== undefined) edit(draft => ({...draft, startScene: chosen.value}));
    });
}

function addTargets(page: SettingsPage, root: Entity, draft: ManifestDraft, edit: ManifestEdit): void {
    const row = page.labeled(root, "targets", "Targets", [rowLayout(DIALOG_ROW_GAP)]);
    for (const target of PROJECT_TARGETS) {
        const toggle = page.add(row, `target${TARGET_LABELS[target]}`, [Object.assign(new UiToggle(), {on: draft.targets[target].declared}), textOf(TARGET_LABELS[target])]);
        page.onChange(toggle, () => edit(current => ({...current, targets: {...current.targets, [target]: {...current.targets[target], declared: toggledIn(page.context.world, toggle)}}})));
    }
    page.note(root, "targetsNote", TARGETS_HINT);
}

export function buildManifestPage(context: SettingsPageContext): SettingsPage {
    const page = new SettingsPage(context);
    const {model, page: root} = context;
    const manifest = model.manifest;
    if (manifest === undefined) page.note(root, "loading", SETTINGS_LOADING_TEXT);
    if (manifest?.kind === "broken") {
        page.note(root, "broken", BROKEN_MANIFEST_TEXT);
        page.problemSlot(root, "brokenProblems", () => manifest.problems);
    }
    if (manifest?.kind !== "loaded") return page;
    const draft = (): ManifestDraft => model.manifest?.kind === "loaded" ? model.manifest.draft : manifest.draft;
    const edit: ManifestEdit = change => model.setManifestDraft(change(draft()));
    const problemsOf = (area: ManifestProblemArea) => () => model.manifestCheck()?.problems.get(area);
    page.problemSlot(root, "generalProblems", problemsOf("general"));
    page.heading(root, "projectHeading", "Project");
    page.textField(root, "name", "Name", manifest.draft.name, NO_TEXT, name => edit(current => ({...current, name})));
    page.problemSlot(root, "nameProblems", problemsOf("name"));
    addEntry(page, root, manifest.draft.entry, edit);
    page.problemSlot(root, "entryProblems", problemsOf("entry"));
    addStartScene(page, root, manifest.draft.startScene, edit);
    page.problemSlot(root, "startSceneProblems", problemsOf("startScene"));
    addTargets(page, root, manifest.draft, edit);
    page.problemSlot(root, "targetsProblems", problemsOf("targets"));
    page.heading(root, "listsHeading", "Generated lists");
    for (const list of MANIFEST_LISTS) {
        page.textField(root, list.key, list.label, listFieldText(manifest.draft[list.key]), list.placeholder, text => edit(current => ({...current, [list.key]: listFieldValues(text)})));
        page.note(root, `${list.key}Note`, list.hint + LIST_NOTE_SUFFIX);
        page.problemSlot(root, `${list.key}Problems`, problemsOf(list.key));
    }
    return page;
}

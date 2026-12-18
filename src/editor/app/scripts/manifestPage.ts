import type {Entity} from "@jsengine/engine/core";
import {PROJECT_TARGETS} from "@jsengine/engine/project";
import {UiDropdown, UiTextField, UiToggle} from "@jsengine/engine/ui";
import {SPLASH_MODES} from "../../model/projectManifestEdits";
import type {ManifestDraft, ManifestProblemArea, SplashDraft} from "../../model/projectManifestEdits";
import {listFieldText, listFieldValues, splashImageChoices, startSceneChoices} from "../../model/projectSettingsChoices";
import type {SettingsChoice} from "../../model/projectSettingsChoices";
import {
    BROKEN_MANIFEST_TEXT, ENTRY_HINT, GENERATED_ENTRY_LABEL, KEEP_HINT, OWN_ENTRY_LABEL, OWN_ENTRY_PLACEHOLDER, SCHEMAS_HINT, SETTINGS_LOADING_TEXT, SPLASH_DURATION_HINT,
    SPLASH_DURATION_PLACEHOLDER, SPLASH_HEADING, SPLASH_MODE_HINTS, SPLASH_MODE_LABELS, SPLASH_SKIPPABLE_LABEL, SPLASH_TEXT_PLACEHOLDER, SYSTEM_NAME_PLACEHOLDER,
    SYSTEMS_EXCLUDE_HINT, SYSTEMS_INCLUDE_HINT, TARGET_LABELS, TARGETS_HINT, TYPE_NAME_PLACEHOLDER,
} from "../../model/projectSettingsTexts";
import {DIALOG_ROW_GAP, NO_TEXT, rowLayout, textOf} from "./dialogTree";
import {SettingsPage} from "./settingsPage";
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

type SplashEdit = (change: (current: SplashDraft) => SplashDraft) => void;

type ProblemsOf = (area: ManifestProblemArea) => () => readonly string[] | undefined;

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
    const row = page.labeled(root, "entry", "Entry", [rowLayout(DIALOG_ROW_GAP), page.controlSize()]);
    const own = page.add(row, "entryOwn", [Object.assign(new UiToggle(), {on: entry !== null}), textOf(OWN_ENTRY_LABEL)]);
    const path = page.add(row, "entryPath", [Object.assign(new UiTextField(), {text: entry ?? NO_TEXT, placeholder: OWN_ENTRY_PLACEHOLDER}), page.controlSize(ENTRY_PATH_WIDTH)]);
    page.onChange(own, () => edit(current => ({...current, entry: toggledIn(world, own) ? textIn(world, path) : null})));
    page.onChange(path, () => {
        const toggle = world.entityManager.getComponent<UiToggle>(own, UiToggle);
        if (toggle !== undefined) toggle.on = true;
        edit(current => ({...current, entry: textIn(world, path)}));
    });
    page.hint(root, "entryNote", ENTRY_NOTE);
}

function addPathChoice(page: SettingsPage, root: Entity, name: string, label: string, choices: readonly SettingsChoice[], current: string, chosen: (path: string) => void): void {
    const dropdown = Object.assign(new UiDropdown(), {options: choices.map(choice => choice.label), selected: choices.findIndex(choice => choice.value === current)});
    const path = page.labeled(root, name, label, [dropdown, page.controlSize()]);
    page.onChange(path, () => {
        const choice = choices[selectedIn(page.context.world, path)];
        if (choice !== undefined) chosen(choice.value);
    });
}

function addStartScene(page: SettingsPage, root: Entity, current: string, edit: ManifestEdit): void {
    const choices = startSceneChoices(page.context.model.projectFiles, current);
    addPathChoice(page, root, "startScene", "Start scene", choices, current, startScene => edit(draft => ({...draft, startScene})));
}

function addTargets(page: SettingsPage, root: Entity, draft: ManifestDraft, edit: ManifestEdit): void {
    const row = page.labeled(root, "targets", "Targets", [rowLayout(DIALOG_ROW_GAP)]);
    for (const target of PROJECT_TARGETS) {
        const toggle = page.add(row, `target${TARGET_LABELS[target]}`, [Object.assign(new UiToggle(), {on: draft.targets[target].declared}), textOf(TARGET_LABELS[target])]);
        page.onChange(toggle, () => edit(current => ({...current, targets: {...current.targets, [target]: {...current.targets[target], declared: toggledIn(page.context.world, toggle)}}})));
    }
    page.hint(root, "targetsNote", TARGETS_HINT);
}

function addSplashMode(page: SettingsPage, root: Entity, splash: SplashDraft, editSplash: SplashEdit): void {
    const dropdown = Object.assign(new UiDropdown(), {options: SPLASH_MODES.map(mode => SPLASH_MODE_LABELS[mode]), selected: SPLASH_MODES.indexOf(splash.mode)});
    const mode = page.labeled(root, "splashMode", "Mode", [dropdown, page.controlSize()]);
    page.onChange(mode, () => {
        const chosen = SPLASH_MODES[selectedIn(page.context.world, mode)];
        if (chosen === undefined) return;
        editSplash(current => ({...current, mode: chosen}));
        page.context.rebuild();
    });
    page.hint(root, "splashModeNote", SPLASH_MODE_HINTS[splash.mode]);
}

function addSplash(page: SettingsPage, root: Entity, splash: SplashDraft, edit: ManifestEdit, problemsOf: ProblemsOf): void {
    const world = page.context.world;
    const editSplash: SplashEdit = change => edit(current => ({...current, splash: change(current.splash)}));
    page.heading(root, "splashHeading", SPLASH_HEADING);
    addSplashMode(page, root, splash, editSplash);
    page.fieldProblemSlot(root, "splashProblems", problemsOf("splash"));
    if (splash.mode === "off") return;
    if (splash.mode === "custom") {
        const images = splashImageChoices(page.context.model.projectFiles, splash.image);
        addPathChoice(page, root, "splashImage", "Image", images, splash.image, image => editSplash(current => ({...current, image})));
        page.fieldProblemSlot(root, "splashImageProblems", problemsOf("splash.image"));
        page.textField(root, "splashText", "Text", splash.text, SPLASH_TEXT_PLACEHOLDER, text => editSplash(current => ({...current, text})));
        page.fieldProblemSlot(root, "splashTextProblems", problemsOf("splash.text"));
    }
    page.textField(root, "splashDuration", "Duration (ms)", splash.durationMs, SPLASH_DURATION_PLACEHOLDER, durationMs => editSplash(current => ({...current, durationMs})));
    page.hint(root, "splashDurationNote", SPLASH_DURATION_HINT);
    page.fieldProblemSlot(root, "splashDurationProblems", problemsOf("splash.durationMs"));
    const skippable = page.labeled(root, "splashSkippable", "Skippable", [Object.assign(new UiToggle(), {on: splash.skippable}), textOf(SPLASH_SKIPPABLE_LABEL)]);
    page.onChange(skippable, () => editSplash(current => ({...current, skippable: toggledIn(world, skippable)})));
    page.fieldProblemSlot(root, "splashSkippableProblems", problemsOf("splash.skippable"));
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
    const problemsOf: ProblemsOf = area => () => model.manifestCheck()?.problems.get(area);
    page.problemSlot(root, "generalProblems", problemsOf("general"));
    page.heading(root, "projectHeading", "Project");
    page.textField(root, "name", "Name", manifest.draft.name, NO_TEXT, name => edit(current => ({...current, name})));
    page.fieldProblemSlot(root, "nameProblems", problemsOf("name"));
    addEntry(page, root, manifest.draft.entry, edit);
    page.fieldProblemSlot(root, "entryProblems", problemsOf("entry"));
    addStartScene(page, root, manifest.draft.startScene, edit);
    page.fieldProblemSlot(root, "startSceneProblems", problemsOf("startScene"));
    addTargets(page, root, manifest.draft, edit);
    page.fieldProblemSlot(root, "targetsProblems", problemsOf("targets"));
    addSplash(page, root, manifest.draft.splash, edit, problemsOf);
    page.heading(root, "listsHeading", "Generated lists");
    for (const list of MANIFEST_LISTS) {
        page.textField(root, list.key, list.label, listFieldText(manifest.draft[list.key]), list.placeholder, text => edit(current => ({...current, [list.key]: listFieldValues(text)})));
        page.hint(root, `${list.key}Note`, list.hint + LIST_NOTE_SUFFIX);
        page.fieldProblemSlot(root, `${list.key}Problems`, problemsOf(list.key));
    }
    return page;
}

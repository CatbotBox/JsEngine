import {changedManifestFields} from "./projectManifestEdits";
import type {ProjectSettingsModel} from "./projectSettingsModel";
import {PROJECT_SETTINGS_TAB_LABELS, PROJECT_SETTINGS_TABS} from "./projectSettingsTexts";
import type {ProjectSettingsTabName} from "./projectSettingsTexts";

const RENDER_FIELD = "targets";
const TARGET_AREA_PREFIX = "targets.";
const UNSAVED_MARK = " *";
const PROBLEM_MARK = " !";
const NO_MARK = "";

type TabFlags = Readonly<Record<ProjectSettingsTabName, boolean>>;

function unsavedTabs(model: ProjectSettingsModel): TabFlags {
    const manifest = model.manifest;
    const fields = manifest?.kind === "loaded" ? changedManifestFields(manifest.savedText, manifest.draft) : [];
    return {manifest: fields.length > 0, inputMap: model.inputMapDirty, render: fields.includes(RENDER_FIELD), network: model.networkDirty};
}

function tabsWithProblems(model: ProjectSettingsModel): TabFlags {
    const areas = [...(model.manifestCheck()?.problems.keys() ?? [])];
    return {
        manifest: areas.some(area => !area.startsWith(TARGET_AREA_PREFIX)),
        inputMap: model.inputMapProblems().size > 0,
        render: areas.some(area => area.startsWith(TARGET_AREA_PREFIX)),
        network: model.networkProblems().size > 0,
    };
}

export function projectSettingsTabTitles(model: ProjectSettingsModel): string[] {
    const unsaved = unsavedTabs(model), problems = tabsWithProblems(model);
    return PROJECT_SETTINGS_TABS.map(tab => PROJECT_SETTINGS_TAB_LABELS[tab] + (unsaved[tab] ? UNSAVED_MARK : NO_MARK) + (problems[tab] ? PROBLEM_MARK : NO_MARK));
}

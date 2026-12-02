import type {Entity} from "@jsengine/engine/core";
import {PROJECT_TARGETS, TARGET_RENDER_BACKENDS, targetDrawsPixels} from "@jsengine/engine/project";
import type {ProjectTarget} from "@jsengine/engine/project";
import {UiDropdown, UiInteractable} from "@jsengine/engine/ui";
import {DEFAULT_TARGET_SETTING} from "../../model/projectManifestEdits";
import type {TargetDraft} from "../../model/projectManifestEdits";
import {backendChoices} from "../../model/projectSettingsChoices";
import {
    BROKEN_MANIFEST_TEXT, PASS_SETTINGS_NOTE, PIXEL_SCALE_HINT, PIXEL_SCALE_PLACEHOLDER, SETTINGS_LOADING_TEXT, TARGET_BACKEND_HINTS, TARGET_LABELS, UNDECLARED_TARGET_TEXT,
} from "../../model/projectSettingsTexts";
import {fixedWidth} from "./dialogTree";
import {SettingsPage} from "./settingsPage";
import {SETTINGS_FIELD_WIDTH} from "./settingsPageContext";
import type {SettingsPageContext} from "./settingsPageContext";
import {selectedIn} from "./widgetValues";

const ONE_BACKEND = 1;

function addTarget(page: SettingsPage, root: Entity, target: ProjectTarget, settings: TargetDraft): void {
    const {model, world} = page.context;
    page.heading(root, `${target}Heading`, TARGET_LABELS[target]);
    if (!settings.declared) {
        page.note(root, `${target}Undeclared`, UNDECLARED_TARGET_TEXT);
        return;
    }
    const editTarget = (change: (current: TargetDraft) => TargetDraft): void => {
        const manifest = model.manifest;
        if (manifest?.kind === "loaded") model.setManifestDraft({...manifest.draft, targets: {...manifest.draft.targets, [target]: change(manifest.draft.targets[target])}});
    };
    const choices = backendChoices(target, settings.backend);
    const fixed = TARGET_RENDER_BACKENDS[target].length === ONE_BACKEND && settings.backend === DEFAULT_TARGET_SETTING;
    const dropdown = Object.assign(new UiDropdown(), {options: choices.map(choice => choice.label), selected: choices.findIndex(choice => choice.value === settings.backend)});
    const backend = page.labeled(root, `${target}Backend`, "Backend", [dropdown, Object.assign(new UiInteractable(), {disabled: fixed}), fixedWidth(SETTINGS_FIELD_WIDTH)]);
    page.onChange(backend, () => {
        const chosen = choices[selectedIn(world, backend)];
        if (chosen !== undefined) editTarget(current => ({...current, backend: chosen.value}));
    });
    page.note(root, `${target}BackendNote`, TARGET_BACKEND_HINTS[target]);
    if (targetDrawsPixels(target)) {
        page.textField(root, `${target}PixelScale`, "Pixel scale", settings.pixelScale, PIXEL_SCALE_PLACEHOLDER, pixelScale => editTarget(current => ({...current, pixelScale})));
        page.note(root, `${target}PixelScaleNote`, PIXEL_SCALE_HINT);
    }
    page.problemSlot(root, `${target}Problems`, () => model.manifestCheck()?.problems.get(`targets.${target}`));
}

export function buildRenderPage(context: SettingsPageContext): SettingsPage {
    const page = new SettingsPage(context);
    const {model, page: root} = context;
    const manifest = model.manifest;
    if (manifest === undefined) page.note(root, "loading", SETTINGS_LOADING_TEXT);
    if (manifest?.kind === "broken") page.note(root, "broken", BROKEN_MANIFEST_TEXT);
    if (manifest?.kind !== "loaded") return page;
    for (const target of PROJECT_TARGETS) addTarget(page, root, target, manifest.draft.targets[target]);
    page.note(root, "passSettings", PASS_SETTINGS_NOTE);
    return page;
}

import {UiInteractable, UiTooltip} from "@jsengine/engine/ui";
import {DEFAULT_INPUT_MAP_PATH} from "../../model/projectSettingsModel";
import {brokenInputMapText, createInputMapText, INPUT_MAP_UNBOUND_TEXT, MANIFEST_DIRTY_REASON, missingInputMapText, SETTINGS_LOADING_TEXT} from "../../model/projectSettingsTexts";
import {buttonParts, NO_TEXT} from "./dialogTree";
import {addInputMapActions} from "./inputMapActions";
import {SettingsPage} from "./settingsPage";
import type {SettingsPageContext} from "./settingsPageContext";

export function buildInputMapPage(context: SettingsPageContext): SettingsPage {
    const page = new SettingsPage(context);
    const {model, page: root} = context;
    const inputMap = model.inputMap;
    if (model.manifest === undefined) {
        page.note(root, "loading", SETTINGS_LOADING_TEXT);
        return page;
    }
    if (inputMap.kind === "unbound" || inputMap.kind === "missing") {
        const path = inputMap.kind === "missing" ? inputMap.path : DEFAULT_INPUT_MAP_PATH;
        page.note(root, "message", inputMap.kind === "missing" ? missingInputMapText(path) : INPUT_MAP_UNBOUND_TEXT);
        const blocked = model.manifestDirty;
        const create = page.add(root, "create", [...buttonParts(createInputMapText(path)), Object.assign(new UiInteractable(), {disabled: blocked}), Object.assign(new UiTooltip(), {text: blocked ? MANIFEST_DIRTY_REASON : NO_TEXT})]);
        page.onClick(create, () => void model.createInputMap());
        return page;
    }
    if (inputMap.kind === "broken") {
        page.note(root, "message", brokenInputMapText(inputMap.path));
        page.problemSlot(root, "problems", () => inputMap.problems);
        return page;
    }
    addInputMapActions(page, root, inputMap.path, inputMap.draft);
    return page;
}

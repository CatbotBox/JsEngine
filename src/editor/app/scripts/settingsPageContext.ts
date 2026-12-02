import type {Entity, World} from "@jsengine/engine/core";
import type {ProjectSettingsModel} from "../../model/projectSettingsModel";
import type {UiTreeBuilder} from "./uiTreeBuilder";

export const SETTINGS_LABEL_WIDTH = 18;
export const SETTINGS_FIELD_WIDTH = 50;
export const SETTINGS_TEXT_WIDTH = 70;

export interface SettingsPageContext {
    readonly world: World;
    readonly model: ProjectSettingsModel;
    readonly tree: UiTreeBuilder;
    readonly page: Entity;

    rebuild(): void;
}

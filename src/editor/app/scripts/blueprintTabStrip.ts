import type {SceneTabStrip, SceneTabStripItem} from "../../model/sceneTabStrip";
import {TAB_DIRTY_MARKER} from "../../model/sceneTabs";
import type {EditorAppBlueprints} from "./editorAppBlueprints";

export interface SceneAndBlueprintTabs {
    readonly key: string;
    readonly scenes: readonly SceneTabStripItem[];
    readonly scenesClosable: boolean;
    readonly blueprintPaths: readonly string[];
    readonly titles: readonly string[];
    readonly active: number;
    readonly closable: boolean;
}

const PATH_SEPARATOR = "/";
const KEY_SEPARATOR = "|";
const NO_PATHS: readonly string[] = [];
const NO_SCENES: readonly SceneTabStripItem[] = [];
const NO_SCENE_KEY = "";
const NOT_CLOSABLE = false;
const NO_ACTIVE_TAB = -1;

export const NO_SCENE_AND_BLUEPRINT_TABS: SceneAndBlueprintTabs = {
    key: NO_SCENE_KEY, scenes: NO_SCENES, scenesClosable: NOT_CLOSABLE, blueprintPaths: NO_PATHS, titles: NO_PATHS, active: NO_ACTIVE_TAB, closable: NOT_CLOSABLE,
};

export function blueprintTabLabel(path: string, dirty: boolean): string {
    const name = path.slice(path.lastIndexOf(PATH_SEPARATOR) + PATH_SEPARATOR.length);
    return dirty ? name + TAB_DIRTY_MARKER : name;
}

export function sceneAndBlueprintTabsOf(strip: SceneTabStrip | undefined, blueprints: EditorAppBlueprints): SceneAndBlueprintTabs {
    const editors = blueprints.editors();
    const scenes = strip?.items ?? NO_SCENES, scenesClosable = strip?.closable ?? NOT_CLOSABLE;
    const blueprintPaths = editors?.paths ?? NO_PATHS;
    const labels = blueprintPaths.map(path => blueprintTabLabel(path, editors?.editorOf(path)?.dirty === true));
    const shown = blueprints.active;
    const active = shown === undefined ? scenes.findIndex(item => item.active) : scenes.length + blueprintPaths.indexOf(shown.path);
    const key = [strip?.key ?? NO_SCENE_KEY, String(active), ...labels, ...blueprintPaths].join(KEY_SEPARATOR);
    const titles = [...scenes.map(item => item.label), ...labels];
    return {key, scenes, scenesClosable, blueprintPaths, titles, active, closable: scenesClosable || blueprintPaths.length > 0};
}

export function blueprintPathAt(tabs: SceneAndBlueprintTabs, index: number): string | undefined {
    return index >= tabs.scenes.length ? tabs.blueprintPaths[index - tabs.scenes.length] : undefined;
}

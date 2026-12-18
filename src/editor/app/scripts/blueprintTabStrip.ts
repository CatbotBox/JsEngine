import {TAB_DIRTY_MARKER} from "../../model/sceneTabs";
import type {EditorAppBlueprints} from "./editorAppBlueprints";

export interface BlueprintTabs {
    readonly key: string;
    readonly paths: readonly string[];
    readonly titles: readonly string[];
    readonly active: number;
}

const PATH_SEPARATOR = "/";
const KEY_SEPARATOR = "|";
const NO_PATHS: readonly string[] = [];
const NO_ACTIVE_TAB = -1;

export const NO_BLUEPRINT_TABS: BlueprintTabs = {key: "", paths: NO_PATHS, titles: NO_PATHS, active: NO_ACTIVE_TAB};

export function blueprintTabLabel(path: string, dirty: boolean): string {
    const name = path.slice(path.lastIndexOf(PATH_SEPARATOR) + PATH_SEPARATOR.length);
    return dirty ? name + TAB_DIRTY_MARKER : name;
}

export function blueprintTabsOf(blueprints: EditorAppBlueprints): BlueprintTabs {
    const editors = blueprints.editors();
    const paths = editors?.paths ?? NO_PATHS;
    const titles = paths.map(path => blueprintTabLabel(path, editors?.editorOf(path)?.dirty === true));
    const activePath = editors?.active?.path;
    const active = activePath === undefined ? NO_ACTIVE_TAB : paths.indexOf(activePath);
    return {key: [String(active), ...titles, ...paths].join(KEY_SEPARATOR), paths, titles, active};
}

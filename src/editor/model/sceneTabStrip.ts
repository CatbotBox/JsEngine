import type {EditorSceneTab, TabHistory} from "./sceneDocuments";
import type {SceneTabs} from "./sceneTabs";

export interface SceneTabStripItem {
    readonly tab: EditorSceneTab;
    readonly label: string;
    readonly active: boolean;
}

export interface SceneTabStrip {
    readonly key: string;
    readonly items: readonly SceneTabStripItem[];
    readonly closable: boolean;
}

export interface PrefabCrumb {
    readonly tab: EditorSceneTab;
    readonly label: string;
    readonly current: boolean;
}

export const PREFAB_MODE_TEXT = "Prefab";

const SINGLE_TAB = 1;
const NO_CRUMBS: readonly PrefabCrumb[] = [];

export interface TabStripScenes {
    readonly tabs: SceneTabs<TabHistory>;
    readonly activeTab: EditorSceneTab;
}

export interface TabStripWorkspace {
    readonly scenes: TabStripScenes;
}

export function sceneTabStripOf(workspace: TabStripWorkspace): SceneTabStrip {
    const scenes = workspace.scenes;
    const tabs = scenes.tabs.tabs;
    const active = scenes.activeTab;
    const key = `${active.key}|${tabs.map(tab => `${tab.key}:${tab.kind}:${tab.label}:${tab.main?.path ?? ""}:${tab.originKey ?? ""}`).join("|")}`;
    return {key, items: tabs.map(tab => ({tab, label: tab.label, active: tab === active})), closable: tabs.length > SINGLE_TAB};
}

export function prefabBreadcrumbOf(workspace: TabStripWorkspace): readonly PrefabCrumb[] {
    const scenes = workspace.scenes;
    const active = scenes.activeTab;
    if (active.kind !== "prefab") return NO_CRUMBS;
    return scenes.tabs.breadcrumb(active).map(tab => ({tab, label: tab.label, current: tab === active}));
}

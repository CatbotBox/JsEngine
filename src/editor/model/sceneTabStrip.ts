import type {EditorMode} from "../editorProtocol";
import type {EditorSceneTab, TabHistory} from "./sceneDocuments";
import {UNTITLED_SCENE_NAME} from "./sceneTabs";
import type {SceneTabs} from "./sceneTabs";

export interface SceneTabStripItem {
    readonly tab: EditorSceneTab;
    readonly label: string;
    readonly title: string;
    readonly closeTitle: string;
    readonly active: boolean;
    readonly prefab: boolean;
    readonly unavailable: boolean;
}

export interface SceneTabStrip {
    readonly key: string;
    readonly items: readonly SceneTabStripItem[];
    readonly closable: boolean;
}

export interface PrefabCrumb {
    readonly tab: EditorSceneTab;
    readonly label: string;
    readonly title: string;
    readonly current: boolean;
}

export const PREFAB_MODE_TEXT = "Prefab";

const SWITCH_WHILE_PLAYING_HINT = "stop the game to switch tabs";
const SINGLE_TAB = 1;
const NO_CRUMBS: readonly PrefabCrumb[] = [];

export interface TabStripScenes {
    readonly tabs: SceneTabs<TabHistory>;
    readonly activeTab: EditorSceneTab;
}

export interface TabStripWorkspace {
    readonly scenes: TabStripScenes;
    readonly mode: EditorMode;
    readonly closed: boolean;
}

function stripItemOf(tab: EditorSceneTab, active: boolean, switchable: boolean): SceneTabStripItem {
    const path = tab.main?.path ?? UNTITLED_SCENE_NAME;
    const title = active || switchable ? path : `${path} (${SWITCH_WHILE_PLAYING_HINT})`;
    return {tab, label: tab.label, title, closeTitle: `Close ${tab.name}`, active, prefab: tab.kind === "prefab", unavailable: !active && !switchable};
}

export function sceneTabStripOf(workspace: TabStripWorkspace): SceneTabStrip {
    const scenes = workspace.scenes;
    const tabs = scenes.tabs.tabs;
    const active = scenes.activeTab;
    const switchable = workspace.mode === "edit" && !workspace.closed;
    const key = `${switchable}|${active.key}|${tabs.map(tab => `${tab.key}:${tab.kind}:${tab.label}:${tab.main?.path ?? ""}:${tab.originKey ?? ""}`).join("|")}`;
    return {key, items: tabs.map(tab => stripItemOf(tab, tab === active, switchable)), closable: tabs.length > SINGLE_TAB};
}

export function prefabBreadcrumbOf(workspace: Pick<TabStripWorkspace, "scenes">): readonly PrefabCrumb[] {
    const scenes = workspace.scenes;
    const active = scenes.activeTab;
    if (active.kind !== "prefab") return NO_CRUMBS;
    return scenes.tabs.breadcrumb(active).map(tab => ({tab, label: tab.label, title: `Back to ${tab.name}`, current: tab === active}));
}

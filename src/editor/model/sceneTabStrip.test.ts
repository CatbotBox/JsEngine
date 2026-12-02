import {describe, expect, test} from "../../engine/testing/harness";
import type {EditorMode} from "../editorProtocol";
import type {TabHistory} from "./sceneDocuments";
import {prefabBreadcrumbOf, sceneTabStripOf} from "./sceneTabStrip";
import type {TabStripWorkspace} from "./sceneTabStrip";
import {SceneTabs, TAB_DIRTY_MARKER, UNTITLED_SCENE_NAME} from "./sceneTabs";

const MAIN = "scenes/main.scene.json";
const ENEMY = "prefabs/enemy.prefab.json";
const OPEN = false;

function workspaceOf(tabs: SceneTabs<TabHistory>, mode: EditorMode = "edit"): TabStripWorkspace {
    return {scenes: {tabs, get activeTab() {
        return tabs.active;
    }}, mode, closed: OPEN};
}

function twoTabs() {
    const tabs = new SceneTabs<TabHistory>(() => ({}) as TabHistory);
    tabs.active.main!.path = MAIN;
    const prefab = tabs.add("prefab", tabs.active.key);
    prefab.scenes.push(tabs.entry(ENEMY, null));
    return {tabs, scene: tabs.tabs[0], prefab};
}

describe("the scene tab strip", () => {
    test("one untitled tab cannot be closed and is the active tab", () => {
        const strip = sceneTabStripOf(workspaceOf(new SceneTabs<TabHistory>(() => ({}) as TabHistory)));
        expect(strip.closable).toBe(false);
        expect(strip.items.map(item => [item.label, item.title, item.active, item.unavailable])).toEqual([[UNTITLED_SCENE_NAME, UNTITLED_SCENE_NAME, true, false]]);
    });

    test("labels carry the dirty marker, prefab tabs are marked, and the key changes with what the strip shows", () => {
        const {tabs, scene} = twoTabs();
        const before = sceneTabStripOf(workspaceOf(tabs));
        expect(before.closable).toBe(true);
        expect(before.items.map(item => [item.label, item.prefab, item.closeTitle])).toEqual([["main", false, "Close main"], ["enemy", true, "Close enemy"]]);
        scene.main!.dirty = true;
        const after = sceneTabStripOf(workspaceOf(tabs));
        expect(after.items[0].label).toBe("main" + TAB_DIRTY_MARKER);
        expect(after.key).not.toBe(before.key);
    });

    test("while the game runs the other tabs are unavailable and say why", () => {
        const {tabs} = twoTabs();
        const strip = sceneTabStripOf(workspaceOf(tabs, "play"));
        expect(strip.items.map(item => item.unavailable)).toEqual([false, true]);
        expect(strip.items[1].title.startsWith(ENEMY)).toBe(true);
        expect(strip.items[1].title).not.toBe(ENEMY);
    });

    test("a prefab tab shows the breadcrumb back to the tab it was opened from", () => {
        const {tabs, prefab} = twoTabs();
        expect(prefabBreadcrumbOf(workspaceOf(tabs))).toEqual([]);
        tabs.activate(prefab);
        expect(prefabBreadcrumbOf(workspaceOf(tabs)).map(crumb => [crumb.label, crumb.current])).toEqual([["main", false], ["enemy", true]]);
    });
});

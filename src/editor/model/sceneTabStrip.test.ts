import {describe, expect, test} from "../../engine/testing/harness";
import type {TabHistory} from "./sceneDocuments";
import {sceneTabStripOf} from "./sceneTabStrip";
import type {TabStripWorkspace} from "./sceneTabStrip";
import {SceneTabs, TAB_DIRTY_MARKER} from "./sceneTabs";

const MAIN = "scenes/main.scene.json";
const ENEMY = "prefabs/enemy.prefab.json";

function workspaceOf(tabs: SceneTabs<TabHistory>): TabStripWorkspace {
    return {scenes: {tabs, get activeTab() {
        return tabs.active;
    }}};
}

function twoTabs() {
    const tabs = new SceneTabs<TabHistory>(() => ({}) as TabHistory);
    tabs.active.main!.path = MAIN;
    const prefab = tabs.add("prefab", tabs.active.key);
    prefab.scenes.push(tabs.entry(ENEMY, null));
    return {tabs, scene: tabs.tabs[0], prefab};
}

describe("the scene tab strip", () => {
    test("labels carry the dirty marker, and the key changes with what the strip shows", () => {
        const {tabs, scene} = twoTabs();
        const before = sceneTabStripOf(workspaceOf(tabs));
        expect(before.closable).toBe(true);
        expect(before.items.map(item => item.label)).toEqual(["main", "enemy"]);
        scene.main!.dirty = true;
        const after = sceneTabStripOf(workspaceOf(tabs));
        expect(after.items[0].label).toBe("main" + TAB_DIRTY_MARKER);
        expect(after.key).not.toBe(before.key);
    });
});

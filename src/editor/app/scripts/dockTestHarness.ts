import {createSystems} from "@jsengine/engine/core";
import type {Entity, System, SystemCtor, World} from "@jsengine/engine/core";
import {Parent} from "@jsengine/engine/translation";
import {UI_DOCK_SYSTEMS, UI_DRAG_DROP_SYSTEMS, UI_INPUT_SYSTEMS, UI_SPLIT_SYSTEMS, UI_TABS_SYSTEMS, UiDock, UiLayout, UiSize} from "@jsengine/engine/ui";
import editorScene from "../scenes/editor.scene.json";
import {EditorAppDockSystem} from "./appDock";
import {addScreen} from "./appUiTestWorld";
import {EditorAppDock, EditorAppPanel} from "./components";

export const DOCK_SCREEN_WIDTH = 160;
export const DOCK_SCREEN_HEIGHT = 48;

const FILL = 1;
const HIDDEN = false;

export interface ScenePanel {
    readonly panel: string;
    readonly title: string;
}

export interface DockedPanels {
    readonly dock: Entity;
    readonly contents: ReadonlyMap<string, Entity>;
}

export function filledSize(): UiSize {
    return Object.assign(new UiSize(), {widthMode: "fill", width: FILL, heightMode: "fill", height: FILL});
}

export function scenePanels(): ScenePanel[] {
    return editorScene.entities.flatMap(({components}) => (components as {readonly EditorAppPanel?: ScenePanel}).EditorAppPanel ?? []);
}

export function dockScenePanels(world: World, systems: readonly SystemCtor<System>[] = []): DockedPanels {
    createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_SPLIT_SYSTEMS, ...UI_TABS_SYSTEMS, ...UI_DRAG_DROP_SYSTEMS, ...UI_DOCK_SYSTEMS, EditorAppDockSystem, ...systems]);
    addScreen(world, DOCK_SCREEN_WIDTH, DOCK_SCREEN_HEIGHT);
    const entityManager = world.entityManager;
    const root = entityManager.createEntity("root", [new UiLayout()]);
    const dock = entityManager.createEntity("dock", [new UiDock(), new EditorAppDock(), filledSize(), new Parent(root)]);
    const holder = entityManager.createEntity("holder", [new UiLayout(), new Parent(root)]);
    entityManager.setEnabledState(holder, HIDDEN);
    const contents = new Map(scenePanels().map(({panel, title}) => [
        panel, entityManager.createEntity(panel, [new UiLayout(), filledSize(), Object.assign(new EditorAppPanel(), {panel, title}), new Parent(holder)]),
    ]));
    return {dock, contents};
}

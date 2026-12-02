import {openDockPanels} from "../../engine/ui/dock/dockLayout";
import type {DockLayout} from "../../engine/ui/dock/dockLayout";
import {FIRST_SCENE_VIEW, isSceneViewId} from "../project/dockPanelIds";
import type {DockPanelId, SceneViewId} from "../project/dockPanelIds";
import {addableDockPanels} from "./editorDockLayout";

export interface SceneViewTabHome {
    readonly withPanel: SceneViewId;
}

export function nextSceneView(layout: DockLayout<DockPanelId>): SceneViewId | undefined {
    return addableDockPanels(layout).find(isSceneViewId);
}

export function newSceneViewHomes<Home>(view: SceneViewId, focusedView: SceneViewId, focusedOpen: boolean, homes: readonly Home[]): readonly (Home | SceneViewTabHome)[] {
    return focusedView !== view && focusedOpen ? [{withPanel: focusedView}, ...homes] : homes;
}

export function openExtraSceneViews(layout: DockLayout<DockPanelId>): SceneViewId[] {
    return openDockPanels(layout).filter((panel): panel is SceneViewId => isSceneViewId(panel) && panel !== FIRST_SCENE_VIEW);
}

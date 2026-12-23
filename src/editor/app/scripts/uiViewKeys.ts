import type {Entity, World} from "@jsengine/engine/core";
import type {KeyDownEvent} from "@jsengine/engine/input";
import type {UiKeyHandler} from "@jsengine/engine/ui";
import {chordKey, keyChordOf, parseShortcut} from "../../model/commandRegistry";
import type {UiViewZoomAction} from "../../model/uiViewZoom";
import {commandKeyOf} from "./commandKeys";
import {EditorAppUiView} from "./components";
import {EditorAppProject} from "./editorAppProject";

const CONSUMED = true;
const NOT_CONSUMED = false;

export const UI_VIEW_ZOOM_SHORTCUTS: Readonly<Record<UiViewZoomAction, string>> = {in: "=", out: "-", actual: "0", fit: "F"};

const ACTIONS: ReadonlyMap<string, UiViewZoomAction> = new Map((Object.keys(UI_VIEW_ZOOM_SHORTCUTS) as UiViewZoomAction[]).map(action => [chordKey(parseShortcut(UI_VIEW_ZOOM_SHORTCUTS[action])), action]));

export class EditorAppUiViewKeys implements UiKeyHandler {
    public constructor(private readonly world: World) {
    }

    public keyDown(event: KeyDownEvent, focused: Entity): boolean {
        const {entityManager, resources} = this.world;
        if (!entityManager.exists(focused) || !entityManager.hasComponent(focused, EditorAppUiView)) return NOT_CONSUMED;
        const action = ACTIONS.get(chordKey(keyChordOf(commandKeyOf(event))));
        if (action === undefined) return NOT_CONSUMED;
        resources.getOrCreate(EditorAppProject).uiView.controller?.zoomBy(action);
        return CONSUMED;
    }
}

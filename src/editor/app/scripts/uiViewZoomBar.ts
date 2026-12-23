import {UiEvents, UiTooltip} from "@jsengine/engine/ui";
import {UNZOOMED_PAN} from "../../model/uiViewPlacement";
import {uiViewZoomText} from "../../model/uiViewZoom";
import type {UiViewZoomAction} from "../../model/uiViewZoom";
import {EditorAppUiViewZoom} from "./components";
import {showDisabled, showText} from "./dialogTree";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppSystem} from "./editorAppSystem";
import {widgetOf} from "./inspectorDrawer";
import {entitiesIncludingDisabled} from "./shownEntities";
import {UI_VIEW_ZOOM_SHORTCUTS} from "./uiViewKeys";

const ACTUAL_SIZE: UiViewZoomAction = "actual";
const ZOOM_HINTS: Readonly<Record<UiViewZoomAction, string>> = {in: "Zoom in", out: "Zoom out", actual: "Show at its actual size", fit: "Fit the whole screen in the panel"};

function hintOf(action: UiViewZoomAction): string {
    return `${ZOOM_HINTS[action]} (${UI_VIEW_ZOOM_SHORTCUTS[action]})`;
}

export class EditorAppUiViewZoomSystem extends EditorAppSystem {
    private readonly _buttons = this.createEntityQuery([EditorAppUiViewZoom]);

    protected onCreate(): void {
        this.requireAnyForUpdate(this._buttons);
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const {controller, zoomable} = resources.getOrCreate(EditorAppProject).uiView;
        const events = resources.getOrCreate(UiEvents);
        for (const entity of entitiesIncludingDisabled(this._buttons)) {
            const action = this.entityManager.getComponent<EditorAppUiViewZoom>(entity, EditorAppUiViewZoom)!.action;
            if (events.clicked(entity)) controller?.zoomBy(action);
            const tooltip = widgetOf(this.world, entity, UiTooltip), hint = hintOf(action);
            if (tooltip !== undefined && tooltip.text !== hint) tooltip.text = hint;
            if (action === ACTUAL_SIZE) showText(this.world, entity, uiViewZoomText(controller?.zoom ?? UNZOOMED_PAN.zoom));
            showDisabled(this.world, entity, controller === undefined || !zoomable);
        }
    }
}

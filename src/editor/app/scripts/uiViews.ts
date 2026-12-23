import type {Entity} from "@jsengine/engine/core";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import type {ScreenBox} from "../../model/projectViewPointer";
import {UiViewController} from "../../model/uiViewController";
import type {UiViewMetrics} from "../../model/uiViewController";
import type {UiViewExtent} from "../../model/uiViewPlacement";
import {MAX_UI_VIEW_ZOOM, MIN_UI_VIEW_ZOOM, uiViewZoomAfter} from "../../model/uiViewZoom";
import type {ScreenPoint} from "../../model/viewProjection";

export const APP_UI_VIEW_METRICS: UiViewMetrics = {handleReach: 1, clickSlop: 0.5};

const NATURAL_ZOOM = 1;
const UNSCALED = 1;

export class EditorAppUiViews {
    public stage: Entity | undefined;
    public stageBox: ScreenBox | undefined;
    public panel: UiViewExtent | undefined;
    public frame: UiViewExtent | undefined;
    public rootScale = UNSCALED;
    private zooms = false;
    private boundController: UiViewController | undefined;
    private workspace: EditorWorkspace | undefined;

    public constructor(private readonly nowMs: () => number) {
    }

    public get controller(): UiViewController | undefined {
        return this.boundController;
    }

    public get zoomable(): boolean {
        return this.zooms;
    }

    public set zoomable(zoomable: boolean) {
        if (zoomable === this.zooms) return;
        this.zooms = zoomable;
        this.boundController?.resetView();
    }

    public bind(workspaceOrNone: EditorWorkspace | undefined): UiViewController | undefined {
        if (workspaceOrNone === this.workspace) return this.boundController;
        this.boundController?.dispose();
        this.workspace = workspaceOrNone;
        this.boundController = workspaceOrNone === undefined ? undefined : new UiViewController(workspaceOrNone, {
            metrics: APP_UI_VIEW_METRICS,
            panel: () => this.panel,
            frame: () => this.frame,
            zoomAfter: (zoom, notches) => this.zoomable ? uiViewZoomAfter(zoom, notches) : NATURAL_ZOOM,
            initialZoom: fitting => this.zoomable ? Math.min(NATURAL_ZOOM, fitting) : NATURAL_ZOOM,
            zoomFitting: fitting => this.zoomable ? Math.min(MAX_UI_VIEW_ZOOM, Math.max(MIN_UI_VIEW_ZOOM, fitting)) : NATURAL_ZOOM,
            nowMs: this.nowMs,
        });
        return this.boundController;
    }

    public localPoint(x: number, y: number): ScreenPoint | undefined {
        const box = this.stageBox;
        return box === undefined ? undefined : {x: x - box.left, y: y - box.top};
    }

    public contains(x: number, y: number): boolean {
        const box = this.stageBox;
        return box !== undefined && x >= box.left && x < box.right && y >= box.top && y < box.bottom;
    }

    public dispose(): void {
        this.bind(undefined);
    }
}

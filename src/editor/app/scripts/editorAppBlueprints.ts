import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import type {BlueprintDebugReport} from "../../model/blueprintDebugSession";
import type {BlueprintDebugWatch} from "../../model/blueprintDebugWatch";
import {BlueprintCanvasController, blueprintEditorHostOf, BlueprintEditors, BlueprintView, nodeSelection, showGraphHolding} from "../../model/blueprints";
import type {BlueprintCanvasHost, BlueprintCommandSource, BlueprintEditor, BlueprintPaletteRequest, BlueprintReportRequest, BlueprintReportResponse} from "../../model/blueprints";
import type {EditorSession} from "../../model/editorSession";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import type {ProjectPlayWorld} from "../../model/projectPlayWorld";
import type {ProjectServerServices} from "../../model/projectServerServices";
import type {UndoStack} from "../../model/undoStack";
import {BlueprintCanvasPlacement} from "./blueprintCanvasPlacement";
import {EditorAppBlueprintDebug} from "./blueprintDebugging";
import type {PlacedBlueprintView} from "./blueprintViewPlacing";
import type {EditorAppBlueprintLook} from "./blueprintLook";
import {CELLS_BLUEPRINT_LOOK} from "./cellsBlueprintLook";
import {errorText} from "@jsengine/engine/debugging";

export interface PendingBlueprintPalette {
    readonly editor: BlueprintEditor;
    readonly request: BlueprintPaletteRequest;
}

export interface PendingBlueprintFrame {
    readonly editor: BlueprintEditor;
    readonly nodeIds: readonly string[];
}

export const NO_BLUEPRINT_REPORTS_TEXT = "Blueprint reports need the project server";

export class EditorAppBlueprints implements BlueprintCommandSource {
    public panelShown = true;
    public revealing = false;
    public focused = false;
    public lastFocus: Entity = NULL_ENTITY;
    public look: EditorAppBlueprintLook = CELLS_BLUEPRINT_LOOK;
    public palette: PendingBlueprintPalette | undefined;
    public framing: PendingBlueprintFrame | undefined;
    public readonly placement = new BlueprintCanvasPlacement();
    public readonly placed = new WeakMap<BlueprintCanvasController, PlacedBlueprintView>();
    public readonly debug: EditorAppBlueprintDebug;
    private bound: BlueprintEditors | undefined;
    private workspace: EditorWorkspace | undefined;
    private session: EditorSession | undefined;
    private readonly canvases = new Map<BlueprintEditor, BlueprintCanvasController>();

    public constructor(private readonly servicesOrNone: () => ProjectServerServices | undefined, debugWorld: ProjectPlayWorld, debugReport: BlueprintDebugReport) {
        this.debug = new EditorAppBlueprintDebug(debugWorld, debugReport);
    }

    public get active(): BlueprintEditor | undefined {
        return this.panelShown ? this.bound?.active : undefined;
    }

    public editors(): BlueprintEditors | undefined {
        return this.bound;
    }

    public debugWatch(): BlueprintDebugWatch {
        return this.debug.watch;
    }

    public canvas(): BlueprintCanvasController | undefined {
        const editor = this.active;
        return editor === undefined ? undefined : this.canvasOf(editor);
    }

    public layerScaleOf(view: BlueprintView): number {
        return this.look.zoom.layerScale(view.zoom);
    }

    public contentViewOf(view: BlueprintView): BlueprintView {
        return view.within(this.placement.contentZoomOf(this.layerScaleOf(view)));
    }

    public inspect(): void {
        this.workspace?.inspected.followGraph();
    }

    public inspectScene(): void {
        this.workspace?.inspected.followScene();
    }

    public focusedUndo(): UndoStack | undefined {
        return this.focused ? this.active?.undo : undefined;
    }

    public bind(workspaceOrNone: EditorWorkspace | undefined): void {
        if (workspaceOrNone !== this.workspace) {
            this.release();
            this.workspace = workspaceOrNone;
            this.session = workspaceOrNone?.session;
            this.bound = workspaceOrNone === undefined ? undefined : new BlueprintEditors(blueprintEditorHostOf(workspaceOrNone, request => this.report(request), () => this.look.measure));
            this.bound?.onChange(() => this.forgetClosed());
            return;
        }
        if (workspaceOrNone === undefined || workspaceOrNone.session === this.session) return;
        this.session = workspaceOrNone.session;
        this.bound?.rebind();
    }

    public open(path: string): void {
        const editors = this.bound;
        if (editors === undefined) return;
        this.revealing = true;
        this.inspect();
        editors.open(path).catch(error => this.workspace?.notice("error", `${path} did not open: ${errorText(error)}`));
    }

    public reveal(path: string, nodeIdOrNull: string | null): void {
        const editors = this.bound;
        if (editors === undefined) return;
        this.revealing = true;
        this.inspect();
        editors.open(path).then(editor => {
            if (nodeIdOrNull === null || !showGraphHolding(editor, nodeIdOrNull)) return;
            editor.select(nodeSelection([nodeIdOrNull]));
            this.framing = {editor, nodeIds: [nodeIdOrNull]};
        }, error => this.workspace?.notice("error", `${path} did not open: ${errorText(error)}`));
    }

    public showBlueprint(path: string): void {
        const editors = this.bound;
        if (editors?.editorOf(path) === undefined) return;
        if (editors.active !== editors.editorOf(path)) this.palette = undefined;
        editors.activate(path);
        this.revealing = true;
        this.inspect();
    }

    public async close(path: string): Promise<void> {
        const editors = this.bound;
        if (editors === undefined || !(await editors.close(path))) return;
        if (editors.active === undefined) this.leave();
        this.forgetClosed();
    }

    public useLook(look: EditorAppBlueprintLook): void {
        if (look === this.look) return;
        this.look = look;
        for (const canvas of this.canvases.values()) canvas.view.setScale(look.scale);
    }

    public dispose(): void {
        this.release();
        this.workspace = undefined;
        this.session = undefined;
    }

    private canvasOf(editor: BlueprintEditor): BlueprintCanvasController {
        const existing = this.canvases.get(editor);
        if (existing !== undefined) return existing;
        const blueprints = this;
        const host: BlueprintCanvasHost = {
            get reach() {
                return blueprints.look.reach;
            },
            get clickSlop() {
                return blueprints.look.clickSlop;
            },
            get zoomSteps() {
                return blueprints.look.zoom.steps;
            },
            shownZoom: level => this.look.zoom.shown(level, this.placement.contentZoomOf(this.look.zoom.layerScale(level))),
            viewSize: () => this.placement.size,
            nowMs: () => performance.now(),
            openPalette: request => this.palette = {editor, request},
        };
        const canvas = new BlueprintCanvasController(editor, new BlueprintView(this.look.scale), host);
        this.canvases.set(editor, canvas);
        return canvas;
    }

    private forgetClosed(): void {
        const editors = this.bound;
        if (editors === undefined) return;
        const closed = [...this.canvases.keys()].filter(editor => editors.editorOf(editor.path) !== editor);
        for (const editor of closed) this.canvases.delete(editor);
        if (closed.length > 0 && editors.active === undefined) this.leave();
    }

    private report(request: BlueprintReportRequest): Promise<BlueprintReportResponse> {
        const services = this.servicesOrNone();
        return services === undefined ? Promise.reject(new Error(NO_BLUEPRINT_REPORTS_TEXT)) : services.blueprintReport(request);
    }

    private release(): void {
        this.bound?.dispose();
        this.bound = undefined;
        this.canvases.clear();
        this.framing = undefined;
        this.debug.clear();
        this.leave();
    }

    private leave(): void {
        this.focused = false;
        this.palette = undefined;
        this.revealing = false;
    }
}

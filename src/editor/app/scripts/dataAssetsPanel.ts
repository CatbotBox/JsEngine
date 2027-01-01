import {commandBufferOf} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {NOT_IN_TREE, selectListRows, UiEvents, UiList, UiListSelection, UiTreeIndex} from "@jsengine/engine/ui";
import {DataAssetsPanel} from "../../model/dataAssetsPanel";
import {CLOSED_DATA_ASSETS_TOOLBAR, DATA_ASSET_DIRTY_MARKER, dataAssetsToolbarOf} from "../../model/dataAssetsPanelView";
import type {DataAssetsToolbarView} from "../../model/dataAssetsPanelView";
import type {EditorSession} from "../../model/editorSession";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {SchemaSections, schemaServicesOf} from "../../model/schemaSections";
import {DOCK_PANEL_TITLES} from "../../project/dockPanelTitles";
import type {DockPanelKind} from "../../project/dockPanelIds";
import {EditorAppPanel} from "./components";
import {showDisabled, showText} from "./dialogTree";
import {showDataAssetDetails} from "./dataAssetDetails";
import {EditorAppDataAssetsAction, EditorAppDataAssetsDetails, EditorAppDataAssetsList, EditorAppDataAssetsNote} from "./dataAssetsComponents";
import {layDataAssetsOut} from "./dataAssetsLayout";
import {dataAssetLinesOf, EditorAppDataAssetsPanel, NOT_SHOWN} from "./dataAssetsPanelState";
import type {DataAssetLine} from "./dataAssetsPanelState";
import {showDockPanelTitle} from "./dockPanelTitle";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppSystem} from "./editorAppSystem";
import {EditorAppFieldForms} from "./fieldForms";
import {widgetOf} from "./inspectorDrawer";
import {entitiesIncludingDisabled} from "./shownEntities";
import {destroyUiTrees} from "./uiTrees";

const ASSETS_PANEL: DockPanelKind = "assets";
const NO_LINES: readonly DataAssetLine[] = [];

export class EditorAppDataAssetsSystem extends EditorAppSystem {
    private readonly _lists = this.createEntityQuery([EditorAppDataAssetsList, UiList]);
    private readonly _details = this.createEntityQuery([EditorAppDataAssetsDetails]);
    private readonly _notes = this.createEntityQuery([EditorAppDataAssetsNote]);
    private readonly _actions = this.createEntityQuery([EditorAppDataAssetsAction]);
    private readonly _panels = this.createEntityQuery([EditorAppPanel]);
    private _followed: EditorWorkspace | undefined;
    private _boundSession: EditorSession | undefined;
    private _unsubscribes: (() => void)[] = [];
    private _visible = false;

    protected onCreate(): void {
        this.requireAnyForUpdate(this._lists);
        const resources = this.world.resources;
        resources.getOrCreate(EditorAppFieldForms).forms.add(resources.getOrCreate(EditorAppDataAssetsPanel).form);
    }

    protected override onDestroy(): void {
        for (const unsubscribe of this._unsubscribes.splice(0)) unsubscribe();
        const state = this.world.resources.tryGet(EditorAppDataAssetsPanel);
        if (state !== undefined) this.world.resources.tryGet(EditorAppFieldForms)?.forms.delete(state.form);
        state?.form.dispose();
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const project = resources.getOrCreate(EditorAppProject);
        const state = resources.getOrCreate(EditorAppDataAssetsPanel);
        const workspace = project.workspace;
        if (workspace !== this._followed) this.follow(project, state, workspace);
        const panel = project.dataAssets;
        const list = entitiesIncludingDisabled(this._lists)[0];
        if (workspace === undefined || panel === undefined || list === undefined) return;
        const details = entitiesIncludingDisabled(this._details)[0];
        if (details !== undefined) layDataAssetsOut(this.world, list, details);
        if (workspace.session !== this._boundSession) {
            this._boundSession = workspace.session;
            panel.rebind();
        }
        const tree = resources.tryGet(UiTreeIndex);
        const visible = tree !== undefined && tree.indexOf(list) !== NOT_IN_TREE;
        if (visible !== this._visible) panel.setVisible(this._visible = visible);
        if (!state.form.editing) panel.applyPendingSchemas();
        this.handle(resources.tryGet(UiEvents), panel, state, list);
        if (state.changes !== state.shownChanges) this.show(panel, state, list);
    }

    private follow(project: EditorAppProject, state: EditorAppDataAssetsPanel, workspace: EditorWorkspace | undefined): void {
        for (const unsubscribe of this._unsubscribes.splice(0)) unsubscribe();
        project.dataAssets?.dispose();
        this._followed = workspace;
        this._boundSession = workspace?.session;
        this._visible = false;
        destroyUiTrees(this.world, commandBufferOf(this.world), state.details);
        state.forgetDetails();
        state.shownChanges = NOT_SHOWN;
        const panel = project.dataAssets = workspace === undefined ? undefined : new DataAssetsPanel(workspace, {
            editing: () => state.form.editing,
            references: {renameField: async rename => await project.blueprints.editors()?.renameField(rename)},
        });
        state.schemaSectionsOrNone = panel === undefined ? undefined : new SchemaSections(schemaServicesOf(panel));
        if (workspace === undefined || panel === undefined) {
            this.showLines(state, NO_LINES);
            this.showToolbar(CLOSED_DATA_ASSETS_TOOLBAR);
            return;
        }
        const changed = (): void => {
            state.changes++;
        };
        this._unsubscribes = [panel.onChange(changed), panel.onDirtyChanged(changed), workspace.on("openDataAsset", () => project.ui.showPanel(ASSETS_PANEL))];
    }

    private handle(events: UiEvents | undefined, panel: DataAssetsPanel, state: EditorAppDataAssetsPanel, list: Entity): void {
        if (events === undefined) return;
        if (events.changed(list)) {
            const index = widgetOf(this.world, list, UiListSelection)?.selected[0];
            const line = index === undefined ? undefined : state.lines[index];
            if (line?.kind === "item" && !line.item.selected) void panel.open(line.item.path);
            else state.shownChanges = NOT_SHOWN;
        }
        for (const action of entitiesIncludingDisabled(this._actions)) {
            if (!events.clicked(action)) continue;
            const kind = widgetOf(this.world, action, EditorAppDataAssetsAction)?.action;
            if (kind === "save") void panel.save();
            else if (kind === "revert") void panel.revert();
            else panel.refresh();
        }
    }

    private show(panel: DataAssetsPanel, state: EditorAppDataAssetsPanel, list: Entity): void {
        const details = entitiesIncludingDisabled(this._details)[0];
        if (details !== undefined && !showDataAssetDetails(this.world, state, panel, details)) return;
        state.shownChanges = state.changes;
        this.showLines(state, dataAssetLinesOf(panel));
        const selected = state.lines.findIndex(line => line.kind === "item" && line.item.selected);
        selectListRows(this.world, list, selected < 0 ? [] : [selected]);
        this.showToolbar(dataAssetsToolbarOf(panel));
        showDockPanelTitle(this.world, this._panels, ASSETS_PANEL, DOCK_PANEL_TITLES.assets + (panel.dirty ? DATA_ASSET_DIRTY_MARKER : ""));
    }

    private showLines(state: EditorAppDataAssetsPanel, lines: readonly DataAssetLine[]): void {
        state.lines = lines;
        state.linesVersion++;
        for (const list of entitiesIncludingDisabled(this._lists)) {
            const component = widgetOf(this.world, list, UiList);
            if (component !== undefined && component.rowCount !== lines.length) component.rowCount = lines.length;
        }
    }

    private showToolbar(toolbar: DataAssetsToolbarView): void {
        for (const note of entitiesIncludingDisabled(this._notes)) showText(this.world, note, toolbar.note);
        for (const action of entitiesIncludingDisabled(this._actions)) {
            const kind = widgetOf(this.world, action, EditorAppDataAssetsAction)?.action;
            showDisabled(this.world, action, kind === "save" ? !toolbar.saveEnabled : kind === "revert" ? !toolbar.revertEnabled : false);
        }
    }
}

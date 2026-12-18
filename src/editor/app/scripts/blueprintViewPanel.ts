import {NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {parentEntityOf} from "@jsengine/engine/scene";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {NOT_IN_TREE, POINTER_FOCUS, UiFocus, UiRect, UiScaleSnapping, UiTreeIndex} from "@jsengine/engine/ui";
import {showGraphHolding} from "../../model/blueprints";
import {BLUEPRINT_PANEL} from "../../project/dockPanelIds";
import {EditorAppBlueprintCanvas, EditorAppBlueprintDetails, EditorAppBlueprintEmpty, EditorAppBlueprintView} from "./blueprintComponents";
import {rememberBlueprintFocus} from "./blueprintFocus";
import {placeBlueprintView} from "./blueprintViewPlacing";
import {editorAppLookOf} from "./editorAppLook";
import type {EditorAppBlueprints} from "./editorAppBlueprints";
import {EditorAppProject} from "./editorAppProject";
import {inspectorSubjectOf} from "./inspectorSubject";
import {entitiesIncludingDisabled, showIf} from "./shownEntities";

const CANVAS_COMPONENTS = {read: {rect: UiRect}};
const WITH_ENTITY = {includeEntity: true as const};

export class EditorAppBlueprintViewSystem extends System {
    private readonly _views = this.createEntityQuery([EditorAppBlueprintView]);
    private readonly _empties = this.createEntityQuery([EditorAppBlueprintEmpty]);
    private readonly _details = this.createEntityQuery([EditorAppBlueprintDetails]);
    private readonly _canvases = this.createEntityQuery([EditorAppBlueprintCanvas, UiRect]);
    private _focusing = false;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireQueryOrResourceForUpdate(this._views, EditorAppProject);
    }

    onUpdate(): void {
        const project = this.world.resources.getOrCreate(EditorAppProject);
        const blueprints = project.blueprints;
        blueprints.bind(project.workspace);
        blueprints.useLook(editorAppLookOf(this.world).blueprint);
        rememberBlueprintFocus(this.world, blueprints);
        const views = entitiesIncludingDisabled(this._views);
        blueprints.panelShown = views.every(view => this.panelShows(view));
        if (blueprints.revealing) this.reveal(project);
        const active = blueprints.active, shown = active !== undefined, opened = blueprints.editors()?.active !== undefined;
        const hitNode = blueprints.debug.follow(active, project.play.mode, project.workspace);
        if (hitNode !== undefined && active !== undefined && showGraphHolding(active, hitNode)) blueprints.framing = {editor: active, nodeIds: [hitNode]};
        for (const view of views) showIf(this.world, view, shown);
        for (const empty of entitiesIncludingDisabled(this._empties)) showIf(this.world, empty, !opened);
        const inspected = inspectorSubjectOf(project) === "blueprint";
        for (const details of entitiesIncludingDisabled(this._details)) showIf(this.world, details, inspected);
        this.measure(blueprints);
        if (shown) placeBlueprintView(blueprints);
        if (this._focusing) this.focusCanvas(blueprints);
    }

    private panelShows(view: Entity): boolean {
        const tree = this.world.resources.tryGet(UiTreeIndex), panel = parentEntityOf(this.world, view);
        return tree === undefined || panel === undefined || tree.indexOf(panel) !== NOT_IN_TREE;
    }

    private reveal(project: EditorAppProject): void {
        project.blueprints.revealing = false;
        project.ui.showPanel(BLUEPRINT_PANEL);
        this._focusing = true;
    }

    private focusCanvas(blueprints: EditorAppBlueprints): void {
        if (blueprints.active === undefined || blueprints.placement.canvas === NULL_ENTITY) return;
        this._focusing = false;
        this.world.resources.getOrCreate(UiFocus).focus(blueprints.placement.canvas, POINTER_FOCUS);
    }

    private measure(blueprints: EditorAppBlueprints): void {
        const tree = this.world.resources.tryGet(UiTreeIndex);
        blueprints.placement.snappingOrNone = this.world.resources.tryGet(UiScaleSnapping);
        let measured: Entity = NULL_ENTITY;
        this._canvases.stream(CANVAS_COMPONENTS, WITH_ENTITY).consume(({entity, rect}) => {
            const node = tree === undefined ? NOT_IN_TREE : tree.indexOf(entity);
            if (tree === undefined || node === NOT_IN_TREE || measured !== NULL_ENTITY) return;
            const scale = tree.scaleOf(node);
            const left = rect.x * scale, top = rect.y * scale;
            blueprints.placement.place(entity, {left, top, right: left + rect.width * scale, bottom: top + rect.height * scale}, scale);
            measured = entity;
        });
        if (measured === NULL_ENTITY) blueprints.placement.forget();
    }
}

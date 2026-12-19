import {commandBufferOf, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {Children, TranslationSystemGroup} from "@jsengine/engine/translation";
import {UiEvents} from "@jsengine/engine/ui";
import type {BlueprintCanvasController} from "../../model/blueprints";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {EditorAppBlueprintInputSystem} from "./blueprintCanvasInput";
import {EditorAppBlueprintDetails} from "./blueprintComponents";
import type {BlueprintDetailsBuild} from "./blueprintDetailsBuild";
import {detailsViewOf} from "./blueprintDetailsViews";
import type {BlueprintDetailsView} from "./blueprintDetailsViews";
import {columnLayout} from "./dialogTree";
import {editorAppLookOf} from "./editorAppLook";
import {EditorAppProject} from "./editorAppProject";
import {FieldForm} from "./fieldForm";
import {FieldFormBuilder} from "./fieldFormBuilder";
import {EditorAppFieldForms, EditorAppFieldFormSystem} from "./fieldForms";
import {entitiesIncludingDisabled} from "./shownEntities";
import {destroyUiTrees} from "./uiTrees";

const NOTHING_BUILT = "";
const NO_PARTS: readonly Entity[] = [];

export class EditorAppBlueprintDetailsSystem extends System {
    private readonly _containers = this.createEntityQuery([EditorAppBlueprintDetails]);
    private readonly _form = new FieldForm();
    private readonly _buttons = new Map<Entity, () => void>();
    private _refreshers: (() => void)[] = [];
    private _parts: readonly Entity[] = NO_PARTS;
    private _key = NOTHING_BUILT;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup, EditorAppBlueprintInputSystem, EditorAppFieldFormSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireQueryOrResourceForUpdate(this._containers, EditorAppProject);
        this.world.resources.getOrCreate(EditorAppFieldForms).forms.add(this._form);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(EditorAppFieldForms)?.forms.delete(this._form);
        this._form.dispose();
    }

    onUpdate(): void {
        const project = this.world.resources.getOrCreate(EditorAppProject);
        const events = this.world.resources.tryGet(UiEvents);
        for (const [button, action] of this._buttons) {
            if (events?.clicked(button) === true) action();
        }
        const canvas = project.blueprints.canvas(), workspace = project.workspace, container = entitiesIncludingDisabled(this._containers)[0];
        if (canvas === undefined || workspace === undefined || container === undefined) {
            if (this._key !== NOTHING_BUILT) this.clear();
            return;
        }
        const view = detailsViewOf(canvas, project.blueprints.debug.watch);
        if (view.key === this._key) {
            for (const refresh of this._refreshers) refresh();
            return;
        }
        if (this._form.editing) return;
        this.clear();
        this._key = view.key;
        this.build(view, canvas, workspace, container);
    }

    private build(view: BlueprintDetailsView, canvas: BlueprintCanvasController, workspace: EditorWorkspace, container: Entity): void {
        const buffer = commandBufferOf(this.world), look = editorAppLookOf(this.world);
        const builder = new FieldFormBuilder(this.world, buffer, workspace, this._form, look.blueprint.details.labelColumns);
        const root = builder.child(container, "blueprintDetails.root", [columnLayout(look.inspector.rowGap)]);
        const build: BlueprintDetailsBuild = {world: this.world, buffer, builder, form: this._form, look, canvas, workspace, buttons: this._buttons, refreshers: this._refreshers};
        buffer.addComponents(root, [new Children(...view.build(build, root))]);
        this._parts = [root];
    }

    private clear(): void {
        destroyUiTrees(this.world, commandBufferOf(this.world), this._parts);
        this._parts = NO_PARTS;
        this._form.clear();
        this._buttons.clear();
        this._refreshers = [];
        this._key = NOTHING_BUILT;
    }
}

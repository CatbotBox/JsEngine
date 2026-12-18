import {commandBufferOf, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {Children, TranslationSystemGroup} from "@jsengine/engine/translation";
import {UiOffset} from "@jsengine/engine/ui";
import type {BlueprintCanvasController, BlueprintNodeLayout} from "../../model/blueprints";
import {EditorAppBlueprintInputSystem} from "./blueprintCanvasInput";
import {EditorAppBlueprintNodes} from "./blueprintComponents";
import type {EditorAppBlueprintLook} from "./blueprintLook";
import {nodeBoxesOf} from "./blueprintNodeBoxes";
import type {BlueprintNodeBox} from "./blueprintNodeBoxes";
import {nodeFactsOf} from "./blueprintNodeFacts";
import {addNodeParts, nodeRootParts} from "./blueprintNodeParts";
import {shownNodeOf} from "./blueprintShownNodes";
import type {BlueprintNodeFacts} from "./blueprintShownNodes";
import {EditorAppBlueprintViewSystem} from "./blueprintViewPanel";
import {EditorAppProject} from "./editorAppProject";
import {entitiesIncludingDisabled} from "./shownEntities";
import {destroyUiTrees} from "./uiTrees";
import {UiTreeBuilder} from "./uiTreeBuilder";

interface ShownNodeEntity {
    readonly entity: Entity;
    readonly key: string;
    left: number;
    top: number;
}

const TREE_NAME = "blueprintNode";

export class EditorAppBlueprintNodesSystem extends System {
    private readonly _layers = this.createEntityQuery([EditorAppBlueprintNodes]);
    private readonly _shown = new Map<string, ShownNodeEntity>();
    private _canvas: BlueprintCanvasController | undefined;
    private _look: EditorAppBlueprintLook | undefined;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup, EditorAppBlueprintViewSystem, EditorAppBlueprintInputSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._layers);
    }

    onUpdate(): void {
        const blueprints = this.world.resources.getOrCreate(EditorAppProject).blueprints;
        const canvas = blueprints.canvas(), look = blueprints.look, layer = entitiesIncludingDisabled(this._layers)[0];
        if (canvas !== this._canvas || look !== this._look) this.clear();
        this._canvas = canvas;
        this._look = look;
        const layout = canvas?.editor.layout, document = canvas?.editor.document;
        if (canvas === undefined || layout === undefined || document === undefined || layer === undefined) {
            this.clear();
            return;
        }
        const boxes = nodeBoxesOf(layout, blueprints.contentViewOf(canvas.view), look.placementStep), factsOf = nodeFactsOf(canvas.editor, document, layout, blueprints.debug.shownOf(canvas.editor));
        const tree = new UiTreeBuilder(this.world, TREE_NAME);
        let changed = false;
        for (const node of layout.nodes) changed = this.show(tree, layer, node, boxes.get(node.id)!, factsOf(node.id), look) || changed;
        const gone = [...this._shown].filter(([id]) => !layout.byId.has(id));
        for (const [id] of gone) this._shown.delete(id);
        destroyUiTrees(this.world, commandBufferOf(this.world), gone.map(([, shown]) => shown.entity));
        if (!changed && gone.length === 0) return;
        tree.finish();
        commandBufferOf(this.world).setComponent(layer, new Children(...layout.nodes.map(node => this._shown.get(node.id)!.entity)));
    }

    private show(tree: UiTreeBuilder, layer: Entity, node: BlueprintNodeLayout, box: BlueprintNodeBox, facts: BlueprintNodeFacts, look: EditorAppBlueprintLook): boolean {
        const shown = shownNodeOf(node, box, facts, look);
        const key = JSON.stringify(shown);
        const existing = this._shown.get(node.id);
        if (existing !== undefined && existing.key === key) {
            this.move(existing, box);
            return false;
        }
        if (existing !== undefined) destroyUiTrees(this.world, commandBufferOf(this.world), [existing.entity]);
        const entity = tree.add(layer, node.id, nodeRootParts(shown, box, look));
        addNodeParts(tree, entity, shown, look);
        this._shown.set(node.id, {entity, key, left: box.left, top: box.top});
        return true;
    }

    private move(shown: ShownNodeEntity, box: BlueprintNodeBox): void {
        if (shown.left === box.left && shown.top === box.top) return;
        const offset = this.entityManager.exists(shown.entity) ? this.entityManager.getComponent<UiOffset>(shown.entity, UiOffset) : undefined;
        if (offset === undefined) return;
        offset.x = shown.left = box.left;
        offset.y = shown.top = box.top;
    }

    private clear(): void {
        if (this._shown.size === 0) return;
        destroyUiTrees(this.world, commandBufferOf(this.world), [...this._shown.values()].map(shown => shown.entity));
        this._shown.clear();
    }
}

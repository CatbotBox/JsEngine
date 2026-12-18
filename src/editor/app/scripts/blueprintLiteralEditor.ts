import {commandBufferOf, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {Key} from "@jsengine/engine/input";
import type {KeyDownEvent} from "@jsengine/engine/input";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {KEYBOARD_FOCUS, POINTER_FOCUS, UiBox, UiEvents, UiFocus, UiKeyHandlers, UiOffset, UiScale, UiSize, UiTextField} from "@jsengine/engine/ui";
import type {UiKeyHandler} from "@jsengine/engine/ui";
import {commitLiteralText, literalEditText, pinLayoutOf, sameLiteralTarget} from "../../model/blueprints";
import type {BlueprintCanvasController, BlueprintEditableLiteral, BlueprintLiteralTarget} from "../../model/blueprints";
import {EditorAppBlueprintInputSystem} from "./blueprintCanvasInput";
import {EditorAppBlueprintLiterals} from "./blueprintComponents";
import {nodeBoxOf} from "./blueprintNodeBoxes";
import type {BlueprintNodeBox} from "./blueprintNodeBoxes";
import {nodeFactsOf} from "./blueprintNodeFacts";
import {addPin, paddedRow} from "./blueprintNodeParts";
import {shownNodeOf} from "./blueprintShownNodes";
import {EditorAppBlueprintViewSystem} from "./blueprintViewPanel";
import {fillWidth, fixedSize} from "./dialogTree";
import type {EditorAppBlueprints} from "./editorAppBlueprints";
import {EditorAppProject} from "./editorAppProject";
import {fieldBox} from "./inspectorDrawer";
import {entitiesIncludingDisabled} from "./shownEntities";
import {destroyUiTrees} from "./uiTrees";
import {UiTreeBuilder} from "./uiTreeBuilder";

interface LiteralSession {
    readonly canvas: BlueprintCanvasController;
    readonly target: BlueprintLiteralTarget;
    readonly row: Entity;
    readonly field: Entity;
    readonly startText: string;
    focused: boolean;
}

interface LiteralRow {
    readonly box: BlueprintNodeBox;
    readonly row: number;
    readonly left: number;
    readonly top: number;
}

type LiteralFinish = "commit" | "drop";

const TREE_NAME = "blueprintLiteral";
const CONSUMED = true;
const NOT_CONSUMED = false;

class BlueprintLiteralKeys implements UiKeyHandler {
    public constructor(private readonly fieldOrNone: () => Entity, private readonly cancel: () => void) {
    }

    public ownerOf(focused: Entity): Entity {
        return focused === this.fieldOrNone() ? focused : NULL_ENTITY;
    }

    public keyDown(event: KeyDownEvent, focused: Entity): boolean {
        if (event.key !== Key.Escape || focused === NULL_ENTITY || focused !== this.fieldOrNone()) return NOT_CONSUMED;
        this.cancel();
        return CONSUMED;
    }
}

export class EditorAppBlueprintLiteralSystem extends System {
    private readonly _layers = this.createEntityQuery([EditorAppBlueprintLiterals, UiScale, UiSize]);
    private _session: LiteralSession | undefined;
    private _keys!: BlueprintLiteralKeys;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup, EditorAppBlueprintViewSystem, EditorAppBlueprintInputSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._layers);
        this._keys = new BlueprintLiteralKeys(() => this._session?.field ?? NULL_ENTITY, () => this.finish("drop"));
        this.world.resources.getOrCreate(UiKeyHandlers).add(this._keys);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiKeyHandlers)?.remove(this._keys);
    }

    onUpdate(): void {
        const blueprints = this.world.resources.getOrCreate(EditorAppProject).blueprints;
        const canvas = blueprints.canvas(), layer = entitiesIncludingDisabled(this._layers)[0];
        const focus = this.world.resources.getOrCreate(UiFocus);
        const field = this._session?.field;
        if (field !== undefined && (this.world.resources.tryGet(UiEvents)?.of("submit") ?? []).some(event => event.target === field)) this.finish("commit");
        const session = this._session;
        if (session !== undefined) {
            session.focused ||= focus.focused === session.field;
            const left = session.focused && focus.focused !== session.field;
            if (left || session.canvas !== canvas || !sameLiteralTarget(canvas?.literal?.target, session.target)) this.finish("commit");
        }
        const edited = canvas?.literal;
        if (this._session === undefined && canvas !== undefined && edited !== undefined && layer !== undefined) this.open(blueprints, canvas, edited, layer);
        const opened = this._session;
        if (opened !== undefined && !opened.focused && this.entityManager.exists(opened.field)) focus.focus(opened.field, KEYBOARD_FOCUS);
        if (canvas !== undefined && layer !== undefined) this.place(blueprints, canvas, layer);
    }

    private rowOf(blueprints: EditorAppBlueprints, canvas: BlueprintCanvasController, target: BlueprintLiteralTarget): LiteralRow | undefined {
        const node = canvas.editor.layout?.byId.get(target.nodeId), placed = pinLayoutOf(node, target.pin, "in");
        if (node === undefined || placed === undefined) return undefined;
        const box = nodeBoxOf(node, blueprints.contentViewOf(canvas.view), blueprints.look.placementStep);
        return {box, row: placed.row, left: box.left, top: box.top + box.header + placed.row * box.row};
    }

    private open(blueprints: EditorAppBlueprints, canvas: BlueprintCanvasController, edited: BlueprintEditableLiteral, layer: Entity): void {
        const editor = canvas.editor, layout = editor.layout, document = editor.document, node = layout?.byId.get(edited.target.nodeId);
        const placed = this.rowOf(blueprints, canvas, edited.target);
        if (layout === undefined || document === undefined || node === undefined || placed === undefined) return;
        const look = blueprints.look, {box, row, left, top} = placed;
        const shown = shownNodeOf(node, box, nodeFactsOf(editor, document, layout, blueprints.debug.shownOf(editor))(node.id), look).rows[row];
        const tree = new UiTreeBuilder(this.world, TREE_NAME);
        const entity = tree.add(layer, "row", [Object.assign(new UiOffset(), {x: left, y: top}), fixedSize(box.width, box.row), Object.assign(new UiBox(), {background: look.body}), paddedRow(look.paddingX, look.pinGap)]);
        if (shown?.input !== undefined) addPin(tree, entity, "in", shown.input, look);
        const text = literalEditText(edited.value);
        const field = tree.add(entity, "field", [Object.assign(new UiTextField(), {text, foreground: look.text}), fillWidth(), fieldBox(this.world)]);
        if (shown?.output !== undefined) addPin(tree, entity, "out", shown.output, look);
        tree.finishReplacingChildrenOf(layer);
        this._session = {canvas, target: edited.target, row: entity, field, startText: text, focused: false};
    }

    private place(blueprints: EditorAppBlueprints, canvas: BlueprintCanvasController, layer: Entity): void {
        const entityManager = this.entityManager, size = blueprints.placement.size, layerScale = blueprints.layerScaleOf(canvas.view);
        const scale = entityManager.getComponent<UiScale>(layer, UiScale)!, layerSize = entityManager.getComponent<UiSize>(layer, UiSize)!;
        if (scale.scale !== layerScale) scale.scale = layerScale;
        if (layerSize.width !== size.width) layerSize.width = size.width;
        if (layerSize.height !== size.height) layerSize.height = size.height;
        const session = this._session, placed = session === undefined ? undefined : this.rowOf(blueprints, canvas, session.target);
        if (session === undefined || placed === undefined || !entityManager.exists(session.row)) return;
        const offset = entityManager.getComponent<UiOffset>(session.row, UiOffset)!, rowSize = entityManager.getComponent<UiSize>(session.row, UiSize)!;
        const {box, left, top} = placed;
        if (offset.x !== left) offset.x = left;
        if (offset.y !== top) offset.y = top;
        if (rowSize.width !== box.width) rowSize.width = box.width;
        if (rowSize.height !== box.row) rowSize.height = box.row;
    }

    private finish(how: LiteralFinish): void {
        const session = this._session;
        if (session === undefined) return;
        this._session = undefined;
        const project = this.world.resources.getOrCreate(EditorAppProject), focus = this.world.resources.getOrCreate(UiFocus), entityManager = this.entityManager;
        const text = entityManager.exists(session.field) ? entityManager.getComponent<UiTextField>(session.field, UiTextField)?.text : undefined;
        if (how === "commit" && text !== undefined && text !== session.startText) {
            const result = commitLiteralText(session.canvas.editor, session.target, text);
            if (result.kind === "refused") project.workspace?.notice("warn", result.reason);
        }
        if (sameLiteralTarget(session.canvas.literal?.target, session.target)) session.canvas.closeLiteral();
        if (focus.focused === session.field) focus.focus(project.blueprints.placement.canvas, POINTER_FOCUS);
        destroyUiTrees(this.world, commandBufferOf(this.world), [session.row]);
    }
}

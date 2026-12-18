import {commandBufferOf, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {Key} from "@jsengine/engine/input";
import type {KeyDownEvent} from "@jsengine/engine/input";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {KEYBOARD_FOCUS, POINTER_FOCUS, UiEvents, UiFocus, UiKeyHandlers, UiScale, UiSize, UiTextField} from "@jsengine/engine/ui";
import type {UiKeyHandler} from "@jsengine/engine/ui";
import {commitLiteralText, literalEditText, sameLiteralTarget} from "../../model/blueprints";
import type {BlueprintCanvasController, BlueprintEditableLiteral, BlueprintLiteralTarget} from "../../model/blueprints";
import {EditorAppBlueprintInputSystem} from "./blueprintCanvasInput";
import {EditorAppBlueprintLiterals} from "./blueprintComponents";
import {openLiteralRow, placeLiteralLayer, placeLiteralRow} from "./blueprintLiteralRows";
import {EditorAppBlueprintViewSystem} from "./blueprintViewPanel";
import {fillWidth} from "./dialogTree";
import type {EditorAppBlueprints} from "./editorAppBlueprints";
import {EditorAppProject} from "./editorAppProject";
import {fieldBox} from "./inspectorDrawer";
import {entitiesIncludingDisabled} from "./shownEntities";
import {destroyUiTrees} from "./uiTrees";

interface LiteralSession {
    readonly canvas: BlueprintCanvasController;
    readonly target: BlueprintLiteralTarget;
    readonly row: Entity;
    readonly field: Entity;
    readonly startText: string;
    focused: boolean;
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
        if (canvas === undefined || layer === undefined) return;
        placeLiteralLayer(this.world, blueprints, canvas, layer);
        if (this._session !== undefined) placeLiteralRow(this.world, blueprints, canvas, this._session.target, this._session.row);
    }

    private open(blueprints: EditorAppBlueprints, canvas: BlueprintCanvasController, edited: BlueprintEditableLiteral, layer: Entity): void {
        const text = literalEditText(edited.value), look = blueprints.look;
        const opened = openLiteralRow(this.world, blueprints, canvas, edited.target, layer, TREE_NAME, (tree, row) => tree.add(row, "field", [Object.assign(new UiTextField(), {text, foreground: look.text}), fillWidth(), fieldBox(this.world)]));
        if (opened !== undefined) this._session = {canvas, target: edited.target, row: opened.row, field: opened.widget, startText: text, focused: false};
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
        session.canvas.closeLiteral(session.target);
        if (focus.focused === session.field) focus.focus(project.blueprints.placement.canvas, POINTER_FOCUS);
        destroyUiTrees(this.world, commandBufferOf(this.world), [session.row]);
    }
}

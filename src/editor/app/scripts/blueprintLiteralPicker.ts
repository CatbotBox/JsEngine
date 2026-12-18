import {commandBufferOf, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {closeUiPicker, NO_PICKER_DETAIL, NO_PICKER_GROUP, openUiPicker, pickerItem, UiEvents, UiFocus, UiPicker, UiPickerState, UiScale, UiSize, UiText} from "@jsengine/engine/ui";
import {assetPicksOf, commitLiteralPick, entityPicksOf, graphPaletteOf, isEntityPinType, literalTextOf, sameLiteralTarget} from "../../model/blueprints";
import type {BlueprintCanvasController, BlueprintEditableLiteral, BlueprintLiteralPick, BlueprintLiteralTarget} from "../../model/blueprints";
import {EditorAppBlueprintInputSystem} from "./blueprintCanvasInput";
import {EditorAppBlueprintLiterals} from "./blueprintComponents";
import {EditorAppBlueprintLiteralSystem} from "./blueprintLiteralEditor";
import {openLiteralRow, placeLiteralLayer, placeLiteralRow} from "./blueprintLiteralRows";
import {EditorAppBlueprintViewSystem} from "./blueprintViewPanel";
import {fillWidth} from "./dialogTree";
import type {EditorAppBlueprints} from "./editorAppBlueprints";
import {EditorAppProject} from "./editorAppProject";
import {fieldButton} from "./inspectorDrawer";
import {ASSET_SEARCH_PLACEHOLDER} from "./referenceDrawers";
import {entitiesIncludingDisabled} from "./shownEntities";
import {destroyUiTrees} from "./uiTrees";

interface PickSession {
    readonly canvas: BlueprintCanvasController;
    readonly target: BlueprintLiteralTarget;
    readonly row: Entity;
    readonly picker: Entity;
    picksOrNone: readonly BlueprintLiteralPick[] | undefined;
    opened: boolean;
}

export const LITERAL_PICK_PLACEHOLDER = "Search";

const TREE_NAME = "blueprintLiteralPick";
const WITHOUT_CANCEL = false;
const ELLIPSIS = "ellipsis";
const NO_TEXT = "";
const NO_PATHS: readonly string[] = [];

export class EditorAppBlueprintLiteralPickSystem extends System {
    private readonly _layers = this.createEntityQuery([EditorAppBlueprintLiterals, UiScale, UiSize]);
    private _session: PickSession | undefined;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup, EditorAppBlueprintViewSystem, EditorAppBlueprintInputSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup, EditorAppBlueprintLiteralSystem];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._layers);
    }

    protected override onDestroy(): void {
        this.finish();
    }

    onUpdate(): void {
        const blueprints = this.world.resources.getOrCreate(EditorAppProject).blueprints;
        const canvas = blueprints.canvas(), layer = entitiesIncludingDisabled(this._layers)[0];
        this.follow(canvas);
        const picked = canvas?.pickedLiteral;
        if (this._session === undefined && canvas !== undefined && picked !== undefined && layer !== undefined) this.open(blueprints, canvas, picked, layer);
        if (canvas === undefined || layer === undefined) return;
        placeLiteralLayer(this.world, blueprints, canvas, layer);
        if (this._session !== undefined) placeLiteralRow(this.world, blueprints, canvas, this._session.target, this._session.row);
    }

    private follow(canvas: BlueprintCanvasController | undefined): void {
        const session = this._session;
        if (session === undefined) return;
        for (const submit of this.world.resources.tryGet(UiEvents)?.of("submit") ?? []) {
            const pick = submit.target === session.picker ? session.picksOrNone?.[submit.index] : undefined;
            if (pick !== undefined) commitLiteralPick(session.canvas.editor, session.target, pick);
        }
        const state = this.entityManager.exists(session.picker) ? this.entityManager.getComponent<UiPickerState>(session.picker, UiPickerState) : undefined;
        const closed = session.opened && (state === undefined || (state.popup === NULL_ENTITY && !state.opening));
        if (closed || session.canvas !== canvas || !sameLiteralTarget(canvas?.pickedLiteral?.target, session.target)) {
            this.finish();
            return;
        }
        const picker = this.entityManager.exists(session.picker) ? this.entityManager.getComponent<UiPicker>(session.picker, UiPicker) : undefined;
        if (session.opened || state === undefined || picker === undefined || session.picksOrNone === undefined) return;
        session.opened = true;
        picker.items = session.picksOrNone.map(pick => pickerItem(pick.label, NO_PICKER_GROUP, NO_PICKER_DETAIL));
        openUiPicker(this.world, session.picker);
    }

    private open(blueprints: EditorAppBlueprints, canvas: BlueprintCanvasController, picked: BlueprintEditableLiteral, layer: Entity): void {
        const type = picked.pin.type, entity = isEntityPinType(type);
        const text = Object.assign(new UiText(), {text: literalTextOf(type, picked.value) ?? NO_TEXT, overflow: ELLIPSIS});
        const placeholder = entity ? LITERAL_PICK_PLACEHOLDER : ASSET_SEARCH_PLACEHOLDER;
        const opened = openLiteralRow(this.world, blueprints, canvas, picked.target, layer, TREE_NAME, (tree, row) => tree.add(row, "picker", [Object.assign(new UiPicker(), {placeholder}), text, fieldButton(this.world), fillWidth()]));
        if (opened === undefined) return;
        const session: PickSession = {canvas, target: picked.target, row: opened.row, picker: opened.widget, picksOrNone: undefined, opened: false};
        this._session = session;
        if (entity) this.offer(session, entityPicksOf(graphPaletteOf(canvas.editor)));
        else void this.loadAssets(session, type);
    }

    private async loadAssets(session: PickSession, type: string): Promise<void> {
        const workspace = this.world.resources.getOrCreate(EditorAppProject).workspace;
        try {
            this.offer(session, assetPicksOf(await workspace?.assetChoices(type) ?? NO_PATHS));
        } catch (error) {
            workspace?.reportError(error);
            this.offer(session, assetPicksOf(NO_PATHS));
        }
    }

    private offer(session: PickSession, picks: readonly BlueprintLiteralPick[]): void {
        if (this._session === session) session.picksOrNone = picks;
    }

    private finish(): void {
        const session = this._session;
        if (session === undefined) return;
        this._session = undefined;
        session.canvas.closeLiteral(session.target);
        if (this.entityManager.exists(session.picker)) closeUiPicker(this.world, session.picker, WITHOUT_CANCEL);
        destroyUiTrees(this.world, commandBufferOf(this.world), [session.row]);
        const blueprints = this.world.resources.getOrCreate(EditorAppProject).blueprints;
        const focus = this.world.resources.getOrCreate(UiFocus), canvas = blueprints.placement.canvas;
        const lost = focus.focused === NULL_ENTITY || !this.entityManager.exists(focus.focused);
        if (lost && canvas !== NULL_ENTITY && blueprints.active !== undefined) focus.focus(canvas, focus.focusVisible);
    }
}

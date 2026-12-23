import type {Component, Entity} from "@jsengine/engine/core";
import type {EaseCurveKey} from "@jsengine/engine/animation";
import {UiTooltip} from "@jsengine/engine/ui";
import {UiCurveGraph} from "@jsengine/engine/ui/curve";
import type {CurvePreset} from "@jsengine/engine/ui/curve";
import type {EditorFieldValue} from "../../editorProtocol";
import {inlineCurveValue, readCurveFieldValue} from "../../model/curveEditing";
import type {CurveFieldReading} from "../../model/curveEditing";
import type {CurveFileReading} from "../../model/curveFiles";
import {LINEAR_CURVE_VALUE} from "../../model/tweenCurveCompanions";
import {shownChoiceOf} from "./choiceDrawers";
import {CompoundDrawer, WHOLE_VALUE_PART} from "./compoundDrawer";
import {clearCurveGraph, curveGraphParts, curvePresetRows, isDraggingCurve, showCurveKeys, shownCurveKeys} from "./curveGraphParts";
import type {CurveGraphAccess} from "./curveGraphParts";
import {buttonParts, columnLayout, fillWidth, NO_TEXT, showText} from "./dialogTree";
import {editorAppLookOf} from "./editorAppLook";
import {NO_EDIT, sameValueForAll, valuesEdit, widgetOf} from "./inspectorDrawer";
import type {DrawerContext, DrawerEdit, DrawerEvent, InspectorDrawer} from "./inspectorDrawer";
import {rowLayout} from "./inspectorFoldoutParts";
import {foldoutPathOf, partName} from "./nestedFieldRows";
import {showIf} from "./shownEntities";
import {wrapMessageToColumn, wrappedMessageParts} from "./wrappedMessage";

export const NEW_CURVE_TEXT = "New Curve";
export const EDIT_CURVE_FILE_TEXT = "Edit Curve File";
export const MAKE_CURVE_INLINE_TEXT = "Make Inline";
export const MIXED_CURVES_TEXT = "The selection holds different curves";

const CURVE_FIELD_GRAPH_ROWS = 9;

type ShownCurve = CurveFieldReading | {readonly kind: "mixed"};

interface CurveDrawerWidgets {
    readonly block: Entity;
    readonly graph: Entity;
    readonly message: Entity;
    readonly presetRows: readonly Entity[];
    readonly presets: ReadonlyMap<Entity, CurvePreset>;
    readonly newCurve: Entity;
    readonly editFile: Entity;
    readonly makeInline: Entity;
}

function shownCurveOf(values: readonly EditorFieldValue[]): ShownCurve {
    const shown = shownChoiceOf(values);
    if (shown.mixed) return {kind: "mixed"};
    return shown.value === undefined ? {kind: "empty"} : readCurveFieldValue(shown.value);
}

class CurveDrawer extends CompoundDrawer {
    private editsGraph = false;
    private shown: ShownCurve = {kind: "empty"};
    private shownFile: CurveFileReading | undefined;

    public constructor(picker: InspectorDrawer, private readonly context: DrawerContext, private readonly curve: CurveDrawerWidgets, values: readonly EditorFieldValue[]) {
        super([{drawer: picker, ...WHOLE_VALUE_PART}], [curve.graph, ...curve.presets.keys(), curve.newCurve, curve.editFile, curve.makeInline]);
        this.showOwn(values);
    }

    public override get coalesces(): boolean {
        return this.editsGraph || super.coalesces;
    }

    public override editing(): boolean {
        return super.editing() || isDraggingCurve(this.context.world, this.curve.graph);
    }

    public override update(): void {
        super.update();
        wrapMessageToColumn(this.context.world, this.curve.message, this.curve.block);
        if (this.shown.kind === "file" && this.context.services.curveFile(this.shown.path) !== this.shownFile) this.render();
    }

    public override edited(target: Entity, event: DrawerEvent, values: readonly EditorFieldValue[]): DrawerEdit | undefined {
        this.editsGraph = target === this.curve.graph;
        return super.edited(target, event, values);
    }

    protected override showOwn(values: readonly EditorFieldValue[]): boolean {
        if (isDraggingCurve(this.context.world, this.curve.graph)) return false;
        this.shown = shownCurveOf(values);
        this.render();
        return widgetOf(this.context.world, this.curve.graph, UiCurveGraph) !== undefined;
    }

    protected override editedOwn(target: Entity, event: DrawerEvent, values: readonly EditorFieldValue[]): DrawerEdit | undefined {
        const {graph, presets, newCurve, editFile, makeInline} = this.curve, {shown} = this;
        const keysEdit = (keys: readonly EaseCurveKey[]): DrawerEdit => valuesEdit(sameValueForAll(values, inlineCurveValue(keys)));
        if (target === graph) return event === "change" ? keysEdit(shownCurveKeys(this.context.world, graph)) : NO_EDIT;
        if (event !== "click") return NO_EDIT;
        const preset = presets.get(target);
        if (preset !== undefined) return keysEdit(preset.keys);
        if (target === newCurve) return valuesEdit(sameValueForAll(values, LINEAR_CURVE_VALUE));
        if (shown.kind !== "file") return NO_EDIT;
        if (target === editFile) this.context.services.openProjectFile(shown.path);
        const fileKeys = this.shownFile?.keys;
        return target === makeInline && fileKeys !== undefined ? keysEdit(fileKeys) : NO_EDIT;
    }

    private render(): void {
        const {shown} = this;
        this.shownFile = shown.kind === "file" ? this.context.services.curveFile(shown.path) : undefined;
        if (shown.kind === "inline") this.showGraph(shown.keys, "editable");
        else if (shown.kind === "file" && this.shownFile?.problem === undefined) this.showGraph(this.shownFile?.keys, "readOnly");
        else this.showMessage(this.shownFile?.problem ?? (shown.kind === "mixed" ? MIXED_CURVES_TEXT : shown.kind === "invalid" ? `This curve cannot be drawn: ${shown.problem}` : NO_TEXT));
        const {world} = this.context, {presetRows, newCurve, editFile, makeInline} = this.curve;
        for (const row of presetRows) showIf(world, row, shown.kind === "inline");
        showIf(world, newCurve, shown.kind === "empty");
        showIf(world, editFile, shown.kind === "file");
        showIf(world, makeInline, this.shownFile?.keys !== undefined);
    }

    private showGraph(keysOrLoading: readonly EaseCurveKey[] | undefined, access: CurveGraphAccess): void {
        const {world} = this.context, {graph, message} = this.curve;
        if (keysOrLoading === undefined) clearCurveGraph(world, graph);
        else showCurveKeys(world, graph, keysOrLoading, access);
        showIf(world, graph, true);
        showIf(world, message, false);
    }

    private showMessage(text: string): void {
        const {world} = this.context, {graph, message} = this.curve;
        showText(world, message, text);
        showIf(world, message, text !== NO_TEXT);
        showIf(world, graph, false);
    }
}

export function curveDrawer(context: DrawerContext, picker: (context: DrawerContext) => InspectorDrawer, values: readonly EditorFieldValue[]): InspectorDrawer {
    const {services, world, field} = context, look = editorAppLookOf(world), path = foldoutPathOf(context);
    const block = context.spawn("curve", [columnLayout(look.inspector.rowGap), fillWidth()]);
    const blockItems: Entity[] = [];
    const under = (parent: Entity, items: Entity[], name: string, components: readonly Component[]): Entity => {
        const widget = services.spawnUnder(parent, partName(path, name), components);
        items.push(widget);
        return widget;
    };
    const inBlock = (name: string, components: readonly Component[]): Entity => under(block, blockItems, name, components);
    const buttonRow = (name: string, buttons: readonly (readonly [name: string, text: string, tooltip: string])[]): {readonly row: Entity, readonly buttons: readonly Entity[]} => {
        const row = inBlock(name, [rowLayout(look)]), items: Entity[] = [];
        for (const [buttonName, text, tooltip] of buttons) under(row, items, buttonName, [...buttonParts(text), Object.assign(new UiTooltip(), {text: tooltip})]);
        services.adopt(row, items);
        return {row, buttons: items};
    };
    const pickerDrawer = picker({...context, spawn: inBlock});
    const graph = inBlock("curveGraph", curveGraphParts(world, CURVE_FIELD_GRAPH_ROWS));
    const message = inBlock("curveMessage", wrappedMessageParts(look.note));
    const presets = new Map<Entity, CurvePreset>();
    const presetRows = curvePresetRows().map((rowPresets, rowIndex) => {
        const {row, buttons} = buttonRow(`curvePresets${rowIndex}`, rowPresets.map(preset => [`curvePreset${preset.name}`, preset.name, `Replace this curve with ${preset.name}`]));
        rowPresets.forEach((preset, index) => presets.set(buttons[index], preset));
        return row;
    });
    const [newCurve, editFile, makeInline] = buttonRow("curveActions", [
        ["newCurve", NEW_CURVE_TEXT, `Give ${field.key} a linear curve stored in the field`],
        ["editCurveFile", EDIT_CURVE_FILE_TEXT, `Select the curve file of ${field.key} in the Project panel and edit it in the Inspector`],
        ["makeCurveInline", MAKE_CURVE_INLINE_TEXT, `Copy the keys of the curve file into ${field.key} so they can be edited here`],
    ]).buttons;
    services.adopt(block, blockItems);
    return new CurveDrawer(pickerDrawer, context, {block, graph, message, presetRows, presets, newCurve, editFile, makeInline}, values);
}

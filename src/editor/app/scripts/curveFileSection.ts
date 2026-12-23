import type {Entity} from "@jsengine/engine/core";
import type {EaseCurveKey} from "@jsengine/engine/animation";
import type {UiEvent} from "@jsengine/engine/ui";
import {UiCurveGraph} from "@jsengine/engine/ui/curve";
import type {CurvePreset} from "@jsengine/engine/ui/curve";
import {curveEditLabel} from "../../model/curveEditLabel";
import {curveFileTextWithKeys} from "../../model/curveEditing";
import type {CurveFileReading} from "../../model/curveFiles";
import {CURVE_GRAPH_HINT, curveGraphParts, curvePresetRows, isDraggingCurve, showCurveKeys, shownCurveKeys} from "./curveGraphParts";
import {buttonParts, fillWidth, NO_TEXT, showText, textOf} from "./dialogTree";
import type {FileSection, FileSectionBuild} from "./fileSection";
import {rowLayout} from "./inspectorFoldoutParts";
import {widgetOf} from "./inspectorDrawer";
import {showIf} from "./shownEntities";

const CURVE_FILE_GRAPH_ROWS = 14;
const LOADING_CURVE_TEXT = "Loading…";
const NO_KEYS: readonly EaseCurveKey[] = [];

class CurveFileSection implements FileSection {
    private readonly graph: Entity;
    private readonly message: Entity;
    private readonly editingParts: readonly Entity[];
    private readonly presets = new Map<Entity, CurvePreset>();
    private savedKeys: readonly EaseCurveKey[] = NO_KEYS;
    private shownReading: CurveFileReading | undefined;
    private writes: Promise<void> = Promise.resolve();
    private pendingWrites = 0;

    public constructor(private readonly build: FileSectionBuild) {
        const {tree, look, world, parent} = build;
        this.graph = tree.add(parent, "curveGraph", curveGraphParts(world, CURVE_FILE_GRAPH_ROWS));
        const presetRows = curvePresetRows().map((presets, rowIndex) => {
            const row = tree.add(parent, `curvePresets${rowIndex}`, [rowLayout(look)]);
            for (const preset of presets) this.presets.set(tree.add(row, `curvePreset${preset.name}`, buttonParts(preset.name)), preset);
            return row;
        });
        const hint = tree.add(parent, "curveHint", [Object.assign(textOf(CURVE_GRAPH_HINT, look.note), {wrap: "word"}), fillWidth()]);
        this.message = tree.add(parent, "curveMessage", [Object.assign(textOf(LOADING_CURVE_TEXT, look.note), {wrap: "word"}), fillWidth()]);
        this.editingParts = [...presetRows, hint];
        for (const part of [this.graph, ...this.editingParts]) showIf(world, part, false);
    }

    public handle(event: UiEvent): void {
        if (this.build.workspace.readOnly) return;
        if (event.target === this.graph && event.type === "submit") this.save(shownCurveKeys(this.build.world, this.graph));
        const preset = event.type === "click" ? this.presets.get(event.target) : undefined;
        if (preset === undefined) return;
        showCurveKeys(this.build.world, this.graph, preset.keys, "editable");
        this.save(preset.keys);
    }

    public refresh(): void {
        const {world, workspace, readings, path} = this.build;
        const reading = readings.curves.reading(path);
        if (reading === this.shownReading || isDraggingCurve(world, this.graph) || widgetOf(world, this.graph, UiCurveGraph) === undefined) return;
        this.shownReading = reading;
        if (this.pendingWrites > 0) return;
        const {keys} = reading, editable = keys !== undefined && !workspace.readOnly;
        showIf(world, this.graph, keys !== undefined);
        showIf(world, this.message, keys === undefined);
        for (const part of this.editingParts) showIf(world, part, editable);
        showText(world, this.message, keys === undefined ? reading.problem ?? LOADING_CURVE_TEXT : NO_TEXT);
        if (keys === undefined) return;
        this.savedKeys = keys;
        showCurveKeys(world, this.graph, keys, editable ? "editable" : "readOnly");
    }

    private save(keys: readonly EaseCurveKey[]): void {
        const label = curveEditLabel(this.savedKeys, keys), before = this.savedKeys;
        this.savedKeys = keys;
        this.pendingWrites++;
        this.writes = this.writes.then(() => this.write(keys, before, label));
    }

    private async write(keys: readonly EaseCurveKey[], before: readonly EaseCurveKey[], label: string): Promise<void> {
        const {workspace, path, world} = this.build;
        const written = await workspace.editProjectFile(path, label, text => curveFileTextWithKeys(text, keys, path));
        this.pendingWrites--;
        if (written || this.savedKeys !== keys) return;
        this.savedKeys = before;
        showCurveKeys(world, this.graph, before, "editable");
    }
}

export function curveFileSection(build: FileSectionBuild): FileSection {
    return new CurveFileSection(build);
}

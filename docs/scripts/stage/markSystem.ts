import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {HALF} from "@jsengine/engine/math";
import {NOT_IN_TREE, scrollIntoView, UiState, UiTreeIndex} from "@jsengine/engine/ui";
import {UiLines} from "@jsengine/engine/ui/lines";
import {drawsShapes, readerMetricsOf} from "../look/readerMetrics";
import {paletteOf} from "../look/readerLook";
import {UiNodes} from "../look/uiNodes";
import {readerOf} from "../shell/reader";
import {ReaderSystem} from "../shell/readerSystem";
import {placeAt} from "../shell/shellSize";
import {EntityOutlines, Outline} from "./entityOutlines";
import type {ScreenUnits} from "./entityOutlines";
import {ENABLED_ENTITIES} from "./exampleRun";
import type {ExampleRun, ViewSize} from "./exampleRun";
import {MarkSheet} from "./markSheet";
import type {MarkBox, MarkStyle} from "./markSheet";
import {stageOf} from "./stage";
import type {Stage} from "./stage";
import type {StageSlot} from "./stageSlot";
import {ReaderWorldListSystem} from "./worldListSystem";

const MOST_MARKS = 100;
const MARK_PADDING_COLUMNS = 0.2;
const MARK_PADDING_ROWS = 0.1;
const WORD_MARK: MarkStyle = {shape: "frame", ink: "accent", thickness: 1, shadeThickness: 3};
const WRITTEN_WORD_MARK: MarkStyle = {shape: "underline", ink: "accent", thickness: 1, shadeThickness: 0};
const CHOSEN_MARK: MarkStyle = {shape: "frame", ink: "accent", thickness: 2, shadeThickness: 4};
const PAGE_MARK: MarkStyle = {shape: "frame", ink: "accent", thickness: 2, shadeThickness: 0};
const KEYS_MARK: MarkStyle = {shape: "frame", ink: "accent", thickness: 2, shadeThickness: 0};
const FOCUS_MARK: MarkStyle = {shape: "frame", ink: "link", thickness: 2, shadeThickness: 0};

interface LookedView {
    readonly run: ExampleRun;
    readonly outlines: EntityOutlines;
}

export class ReaderMarkSystem extends ReaderSystem {
    private readonly _stageSheets = new WeakMap<StageSlot, MarkSheet>();
    private readonly _pageSheet = new MarkSheet();
    private readonly _outline = new Outline();
    private _view: LookedView | undefined;
    private _pageOutlines: EntityOutlines | undefined;
    private _pageMarks: Entity | undefined;
    private _found: Entity | undefined;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ReaderWorldListSystem];
    }

    onUpdate(): void {
        const stage = stageOf(this.world), {slot} = stage;
        if (slot !== undefined) this.markStage(stage, slot);
        this.markPage(stage);
    }

    private markStage(stage: Stage, slot: StageSlot): void {
        const {viewSize} = slot, run = slot.example.running, sheet = this._stageSheets.get(slot) ?? new MarkSheet();
        this._stageSheets.set(slot, sheet);
        if (run !== undefined && run.hasPicture) this.markEntities(stage, run, viewSize, sheet);
        const frame = this.entityManager.getComponent<UiState>(slot.frame, UiState);
        if (slot.hasKeys) sheet.add(this.frameOf(viewSize), KEYS_MARK);
        else if (frame?.focusVisible === true) sheet.add(this.frameOf(viewSize), FOCUS_MARK);
        sheet.drawInto(this.entityManager.getComponent<UiLines>(slot.marks, UiLines)!, paletteOf(this.world));
    }

    private markEntities({word, look}: Stage, run: ExampleRun, view: ViewSize, sheet: MarkSheet): void {
        const type = run.registry?.byName(word)?.ctor, {size, screenUnit} = run.hosted.frames;
        if (type === undefined && (look.showsPage || look.group === undefined) || screenUnit === undefined) return;
        if (this._view?.run !== run) this._view = {run, outlines: new EntityOutlines(run.child)};
        const {outlines} = this._view, {frameColumns, frameRows} = readerMetricsOf(this.world);
        outlines.lookFrom({x: size.width / screenUnit.x, y: size.height / screenUnit.y});
        const place = {x: frameColumns, y: frameRows};
        if (type !== undefined) {
            const style = drawsShapes(this.world) ? WORD_MARK : WRITTEN_WORD_MARK;
            for (const entity of run.entitiesWith(type, ENABLED_ENTITIES).slice(0, MOST_MARKS)) {
                if (outlines.read(entity, this._outline)) sheet.add(this.boxOf(place, view), style);
            }
        }
        if (!look.showsPage && look.group !== undefined && outlines.read(look.entity, this._outline)) sheet.add(this.boxOf(place, view), CHOSEN_MARK);
    }

    private markPage({look}: Stage): void {
        const {world, shell} = this, size = readerOf(world).shown?.layout.size, isMarked = look.showsPage && look.group !== undefined;
        if (size === undefined || !isMarked && this._pageMarks === undefined) return;
        this._pageMarks ??= new UiNodes(this.entityManager, readerMetricsOf(world), drawsShapes(world)).marks(shell.screen, "page marks");
        placeAt(world, this._pageMarks, {x: 0, y: 0, width: size.columns, height: size.rows});
        const scale = world.resources.tryGet(UiTreeIndex)?.rootScales[0], outlines = this._pageOutlines ??= new EntityOutlines(world);
        if (!isMarked) this._found = undefined;
        else if (this._found !== look.entity) this.findOnPage(look.entity);
        if (isMarked && scale !== undefined) {
            outlines.lookFrom({x: size.columns * scale, y: size.rows * scale});
            if (outlines.read(look.entity, this._outline)) this._pageSheet.add(this.boxOf({x: 0, y: 0}, size), PAGE_MARK);
        }
        this._pageSheet.drawInto(this.entityManager.getComponent<UiLines>(this._pageMarks, UiLines)!, paletteOf(world));
    }

    private findOnPage(entity: Entity): void {
        const tree = this.world.resources.tryGet(UiTreeIndex), {shown} = readerOf(this.world), article = shown === undefined ? NOT_IN_TREE : tree?.indexOf(shown.article) ?? NOT_IN_TREE;
        const node = tree?.indexOf(entity) ?? NOT_IN_TREE;
        this._found = entity;
        if (shown?.layout.stage !== undefined && article !== NOT_IN_TREE && node > article && node < tree!.subtreeEnd[article]) scrollIntoView(this.world, entity);
    }

    private boxOf(place: ScreenUnits, {columns, rows}: ViewSize): MarkBox {
        const {left, top, right, bottom} = this._outline;
        const inset = drawsShapes(this.world) ? 0 : HALF, least = {x: place.x + inset, y: place.y + inset}, most = {x: place.x + columns - inset, y: place.y + rows - inset};
        const box = {left: place.x + left * columns, top: place.y + top * rows, right: place.x + right * columns, bottom: place.y + bottom * rows};
        const around = drawsShapes(this.world)
            ? {left: box.left - MARK_PADDING_COLUMNS, top: box.top - MARK_PADDING_ROWS, right: box.right + MARK_PADDING_COLUMNS, bottom: box.bottom + MARK_PADDING_ROWS}
            : {left: Math.floor(box.left) - HALF, top: Math.floor(box.top) - HALF, right: Math.ceil(box.right) + HALF, bottom: Math.ceil(box.bottom) + HALF};
        return {left: Math.max(least.x, around.left), top: Math.max(least.y, around.top), right: Math.min(most.x, around.right), bottom: Math.min(most.y, around.bottom)};
    }

    private frameOf({columns, rows}: ViewSize): MarkBox {
        const {frameColumns, frameRows} = readerMetricsOf(this.world), left = frameColumns * HALF, top = frameRows * HALF;
        return {left, top, right: columns + frameColumns + left, bottom: rows + frameRows + top};
    }
}

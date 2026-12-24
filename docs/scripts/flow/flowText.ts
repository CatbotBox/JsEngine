import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {destroyWithDescendants} from "@jsengine/engine/translation";
import {NO_TAB_STOP, TREE_ORDER_TAB_INDEX, UiFocusable, UiInteractable, UiLayout, UiOffset, UiScale, UiSize} from "@jsengine/engine/ui";
import {UiRichText} from "@jsengine/engine/ui/richText";
import type {UiRichTextSpan} from "@jsengine/engine/ui/richText";
import type {FontWidths} from "../look/textWidth";
import {AT_START, filledBox, fixedSize, neverHit, NO_SIZE} from "../look/uiNodes";
import type {NodePlace, UiNodes} from "../look/uiNodes";
import {writeInto} from "../look/writeInto";
import type {FlowBox, FlowRun, TextRun} from "./flowRun";
import {InlineText, NO_WORD} from "./inlineText";
import {placePieces} from "./placePieces";
import type {FlowPiece, LineBreaking, PlacedPiece} from "./placePieces";

export interface FlowShape {
    readonly columns: number;
    readonly lineGapRows: number;
    readonly breaking: LineBreaking;
    readonly scale: number;
}

export interface FilledLine {
    readonly columns: number;
    readonly top: number;
    readonly rows: number;
}

interface TextLine {
    readonly place: NodePlace;
    readonly spans: UiRichTextSpan[];
    columns: number;
}

const HALF = 0.5;
const TEXT_ROWS = 1;
export const UNSCALED = 1;
const UNDERLINE_TOP_ROWS = 0.92;
const CODE_SIDE_COLUMNS = 0.2;
const SIDES = 2;
const ONLY_SPACES = /^\s*$/;

export class FlowText {
    public readonly entity: Entity;
    private readonly _boxes = new Map<number, FlowBox>();
    private readonly _leads = new Map<number, Entity>();
    private readonly _lines: Entity[] = [];
    private readonly _backs: Entity[] = [];
    private readonly _backLayer: Entity | undefined;
    private _followers: Entity[] = [];
    private _laidOutColumns: number[] = [];
    private _lineColumns: number[] = [];

    public constructor(private readonly world: World, private readonly nodes: UiNodes, private readonly widths: FontWidths, parent: Entity, private readonly runs: readonly FlowRun[], private readonly shape: FlowShape) {
        this.entity = nodes.create("flow", parent, [new UiLayout(), fixedSize(shape.columns, TEXT_ROWS), ...shape.scale === UNSCALED ? [] : [Object.assign(new UiScale(), {scale: shape.scale})]]);
        const hasBacks = nodes.drawsShapes && runs.some(run => run.kind === "text" && run.look.background !== undefined);
        this._backLayer = hasBacks ? nodes.layer(this.entity, "text backgrounds", {columns: shape.columns, rows: TEXT_ROWS}, AT_START) : undefined;
        runs.forEach((run, index) => {
            if (run.kind === "box") this._boxes.set(index, run.boxIn(this.entity));
            if (run.kind === "text" && run.target !== undefined) this._leads.set(index, this.inlineNode(run, AT_START, run.target.reach === "tabStop" ? TREE_ORDER_TAB_INDEX : NO_TAB_STOP));
        });
        this.layOut();
    }

    public get changesWidth(): boolean {
        return this._boxes.size > 0;
    }

    public get filledLines(): readonly FilledLine[] {
        const {scale} = this.shape, rows = this.pitch * scale;
        return this._lineColumns.map((columns, line) => ({columns: columns * scale, top: line * rows, rows}));
    }

    public update(): void {
        let index = 0;
        for (const box of this._boxes.values()) {
            if (box.columns === this._laidOutColumns[index++]) continue;
            this.layOut();
            return;
        }
    }

    private layOut(): void {
        const {placed, lines} = placePieces(this.runs.map((run, index) => this.pieceOf(run, index)), this.shape.columns / this.shape.scale, this.shape.breaking);
        this._laidOutColumns = [...this._boxes.values()].map(({columns}) => columns);
        this._lineColumns = Array.from({length: lines}, () => 0);
        for (const {line, x, columns} of placed) this._lineColumns[line] = Math.max(this._lineColumns[line], x + columns);
        writeInto(this.world, this.entity, UiSize, {heightMode: "fixed", height: lines * this.pitch * this.shape.scale});
        for (const follower of this._followers) destroyWithDescendants(this.world, this.world.entityManager, follower);
        this._followers = [];
        this.showLines(placed);
        this.showBacks(placed);
        const shownRuns = new Set<number>();
        for (const piece of placed) this.showPart(piece, shownRuns);
    }

    private get pitch(): number {
        return TEXT_ROWS + this.shape.lineGapRows;
    }

    private pieceOf(run: FlowRun, index: number): FlowPiece {
        if (run.kind === "break") return run;
        if (run.kind === "text") return {kind: "text", text: run.text, widthOf: this.widths[run.look.font]};
        return {kind: "box", columns: this._boxes.get(index)!.columns};
    }

    private placeOf({x, line}: PlacedPiece): NodePlace {
        return {x, y: line * this.pitch + this.shape.lineGapRows * HALF};
    }

    private plainRunOf({piece}: PlacedPiece): TextRun | undefined {
        const run = this.runs[piece];
        return run.kind === "text" && run.target === undefined ? run : undefined;
    }

    private showLines(placed: readonly PlacedPiece[]): void {
        const lines: TextLine[] = [];
        let open: TextLine | undefined;
        for (const piece of placed) {
            const run = this.plainRunOf(piece), place = this.placeOf(piece);
            if (run === undefined) {
                open = undefined;
                continue;
            }
            if (open === undefined || open.place.y !== place.y) lines.push(open = {place, spans: [], columns: 0});
            open.spans.push(this.spanOf(run, piece.text));
            open.columns += piece.columns;
        }
        const written = lines.filter(({spans}) => spans.some(({text}) => !ONLY_SPACES.test(text)));
        written.forEach(({spans, place, columns}, index) => {
            const line = this._lines[index];
            if (line === undefined) this._lines.push(this.nodes.textLine(this.entity, spans, columns, place));
            else this.rewrite(line, spans, {columns, ...place});
        });
        for (const entity of this._lines.splice(written.length)) this.world.entityManager.destroyEntity(entity);
    }

    private showBacks(placed: readonly PlacedPiece[]): void {
        if (this._backLayer === undefined) return;
        const filled = placed.flatMap(piece => {
            const run = this.runs[piece.piece];
            return run.kind === "text" && run.look.background !== undefined ? [{piece, background: run.look.background}] : [];
        });
        const {entityManager} = this.world, {keyCornerRadius} = this.nodes.metrics;
        for (const entity of this._backs.splice(0)) entityManager.destroyEntity(entity);
        for (const {piece, background} of filled) {
            const {x, y} = this.placeOf(piece);
            this._backs.push(this.nodes.layer(this._backLayer, "text background", {columns: piece.columns + SIDES * CODE_SIDE_COLUMNS, rows: TEXT_ROWS}, {x: x - CODE_SIDE_COLUMNS, y}, [filledBox(background, keyCornerRadius)]));
        }
    }

    private showPart(placed: PlacedPiece, shownRuns: Set<number>): void {
        const run = this.runs[placed.piece], place = this.placeOf(placed);
        if (run.kind === "box") writeInto(this.world, this._boxes.get(placed.piece)!.entity, UiOffset, place);
        if (run.kind !== "text" || run.target === undefined) return;
        const isFirst = !shownRuns.has(placed.piece);
        shownRuns.add(placed.piece);
        const node = isFirst ? this._leads.get(placed.piece)! : this.inlineNode(run, place, NO_TAB_STOP);
        if (!isFirst) this._followers.push(node);
        this.showInline(node, run, placed);
    }

    private inlineNode(run: TextRun, place: NodePlace, tabIndex: number): Entity {
        const {hairlineRows} = this.nodes.metrics;
        const entity = this.nodes.textLine(this.entity, [], NO_SIZE.columns, place, [
            Object.assign(new UiInteractable(), {disabled: run.target!.word !== NO_WORD}), Object.assign(new UiFocusable(), {tabIndex}),
        ]);
        const underline = this.nodes.drawsShapes
            ? this.nodes.layer(entity, "underline", {columns: NO_SIZE.columns, rows: hairlineRows}, {x: 0, y: UNDERLINE_TOP_ROWS}, [filledBox(run.look.foreground, 0), neverHit()])
            : NULL_ENTITY;
        this.world.entityManager.addComponent(entity, InlineText.of(run.target!, underline));
        return entity;
    }

    private showInline(entity: Entity, run: TextRun, placed: PlacedPiece): void {
        const inline = this.world.entityManager.getComponent<InlineText>(entity, InlineText)!;
        this.rewrite(entity, [this.spanOf(run, placed.text)], {columns: placed.columns, ...this.placeOf(placed)});
        inline.shown = "unpainted";
        if (inline.underline !== NULL_ENTITY) writeInto(this.world, inline.underline, UiSize, {width: placed.columns});
    }

    private rewrite(entity: Entity, spans: readonly UiRichTextSpan[], {columns, x, y}: NodePlace & {readonly columns: number}): void {
        this.world.entityManager.getComponent<UiRichText>(entity, UiRichText)!.spans = spans;
        writeInto(this.world, entity, UiSize, {width: columns});
        writeInto(this.world, entity, UiOffset, {x, y});
    }

    private spanOf({look: {font, foreground, background}}: TextRun, text: string): UiRichTextSpan {
        return {text, font, foreground, ...this.nodes.drawsShapes || background === undefined ? {} : {background}};
    }
}

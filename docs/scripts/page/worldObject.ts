import type {Entity} from "@jsengine/engine/core";
import type {MarkdownBlock, MarkdownCode} from "@jsengine/engine/markdown";
import {HALF} from "@jsengine/engine/math";
import type {FlowRun, TextRun} from "../flow/flowRun";
import {plainWords} from "../live/exampleControl";
import {WorldPlaceBuilder} from "../live/worldPlace";
import type {WorldPlace} from "../live/worldPlace";
import type {DeviceGrid} from "../look/deviceGrid";
import {filledBox} from "../look/uiNodes";
import type {NodeSize} from "../look/uiNodes";
import type {TextArea} from "../shell/shellLayout";
import {setShown} from "../shell/shellSize";
import type {LiveName} from "../text/exampleMarker";
import {liveNamesBefore} from "./blockBuilder";
import type {BlockBuilder} from "./blockBuilder";
import {codeAreaOf} from "./codeArea";
import type {PageParts} from "./pageParts";

export interface WorldRoom {
    readonly text: TextArea;
    readonly opening: TextArea;
    readonly grid: DeviceGrid;
    readonly isByTouch: boolean;
    readonly hasDirections: boolean;
}

export interface JoinedCode {
    readonly code: MarkdownCode;
    readonly before: MarkdownBlock;
    readonly block: number;
}

const SIDES = 2;
const VALUE_GAP = "   ";
const NO_BREAK_SPACE = "\u00a0";
const FIRST = 0;

function labelAmong(names: readonly LiveName[], {owner, path}: LiveName): string {
    const field = path[path.length - 1], isShared = names.some(other => other.owner !== owner && other.path[other.path.length - 1] === field);
    return (isShared ? `${owner} ${plainWords(field)}` : plainWords(field)).replaceAll(" ", NO_BREAK_SPACE);
}

export class WorldObjectBuilder {
    public constructor(private readonly parts: PageParts, private readonly blocks: BlockBuilder, private readonly room: WorldRoom) {
    }

    public leftOf(index: number, joined: JoinedCode | undefined): number {
        const {text, grid} = this.room;
        return grid.wholeColumns(text.left + (text.columns - this.columnsOf(index, joined)) * HALF);
    }

    public add(parent: Entity, index: number, joined: JoinedCode | undefined): WorldPlace {
        const {world, nodes, widths, palette, live} = this.parts.plan, {edgeColumns, edgeRows} = nodes.metrics, {marker: {values, shape}, image} = live.plans[index];
        const columns = this.columnsOf(index, joined), inner = columns - SIDES * edgeColumns;
        const rows = this.room.grid.wholeRows(nodes.rowsOfShape(shape, inner));
        const {drawings} = live.worlds[index], {isByTouch, hasDirections} = this.room, size: NodeSize = {columns: inner, rows};
        const isWholeObject = joined === undefined && drawings.length === 0 && values.length === 0;
        const builder = new WorldPlaceBuilder(nodes, widths, palette, {world: index, size, alt: image.alt, drawings, isByTouch, isWholeObject});
        const outline = nodes.name(this.boxIn(parent, columns, {paddingLeft: edgeColumns, paddingRight: edgeColumns, paddingTop: edgeRows, paddingBottom: edgeRows}, "line"), "world outline");
        const body = nodes.name(this.boxIn(outline, inner, {}, "raised"), "world body");
        const surface = builder.surfaceIn(body), choices = drawings.length === 0 ? [] : builder.choicesIn(body);
        if (values.length > 0) this.values(body, values, inner);
        if (joined !== undefined) this.joinedCode(body, joined, inner);
        const directions = hasDirections ? builder.directionsIn(parent) : undefined;
        if (directions !== undefined) setShown(world, directions, live.worlds[index].takesDirections);
        return {...surface, choices, directions};
    }

    private columnsOf(index: number, joined: JoinedCode | undefined): number {
        const {live, nodes: {metrics}} = this.parts.plan, {edgeColumns} = metrics, {opening, grid} = this.room, isOpening = live.worlds[index].drawings.length > 0;
        const {columns} = isOpening ? opening : codeAreaOf(this.room, joined?.code.text ?? "", metrics);
        return grid.wholeColumns(columns - SIDES * edgeColumns) + SIDES * edgeColumns;
    }

    private boxIn(parent: Entity, columns: number, padding: Parameters<PageParts["plan"]["nodes"]["column"]>[2], fill: "line" | "raised"): Entity {
        const {nodes, palette} = this.parts.plan, {cornerRadius, edgeColumns} = nodes.metrics;
        return nodes.column(parent, columns, padding, nodes.drawsShapes ? [filledBox(palette[fill], fill === "line" ? cornerRadius : cornerRadius - edgeColumns)] : []);
    }

    private joinedCode(body: Entity, {code, before, block}: JoinedCode, columns: number): void {
        this.parts.startBlock(block);
        this.blocks.code(body, code, liveNamesBefore(before), columns, "joined");
    }

    private values(body: Entity, names: readonly LiveName[], columns: number): void {
        const {nodes, palette} = this.parts.plan, {codePaddingColumns, touchPaddingRows} = nodes.metrics;
        const plain = (text: string): TextRun => ({kind: "text", text, look: {font: "prose", foreground: palette.text}});
        const runs = names.flatMap((name, index): readonly FlowRun[] => [
            plain((index === FIRST ? "" : VALUE_GAP) + labelAmong(names, name) + NO_BREAK_SPACE),
            this.parts.valueRun(name, [name.owner], "sentence"),
        ]);
        const place = nodes.column(body, columns, {paddingLeft: codePaddingColumns, paddingTop: touchPaddingRows, paddingBottom: touchPaddingRows});
        nodes.name(this.parts.flow(place, runs, columns - SIDES * codePaddingColumns), "world values");
    }
}

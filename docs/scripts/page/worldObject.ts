import type {Entity} from "@jsengine/engine/core";
import type {MarkdownBlock, MarkdownCode} from "@jsengine/engine/markdown";
import {HALF} from "@jsengine/engine/math";
import {WorldPlaceBuilder} from "../live/worldPlace";
import type {WorldPlace} from "../live/worldPlace";
import type {DeviceGrid} from "../look/deviceGrid";
import {filledBox} from "../look/uiNodes";
import type {NodeSize} from "../look/uiNodes";
import type {TextArea} from "../shell/shellLayout";
import {setShown} from "../shell/shellSize";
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

export class WorldObjectBuilder {
    public constructor(private readonly parts: PageParts, private readonly blocks: BlockBuilder, private readonly room: WorldRoom) {
    }

    public leftOf(index: number, joined: JoinedCode | undefined): number {
        const {text, grid} = this.room;
        return grid.wholeColumns(text.left + (text.columns - this.columnsOf(index, joined)) * HALF);
    }

    public add(parent: Entity, index: number, joined: JoinedCode | undefined): WorldPlace {
        const {world, nodes, widths, palette, live} = this.parts.plan, {edgeColumns, edgeRows} = nodes.metrics, {marker: {shape}, image} = live.plans[index];
        const columns = this.columnsOf(index, joined), inner = columns - SIDES * edgeColumns;
        const rows = this.room.grid.wholeRows(nodes.rowsOfShape(shape, inner));
        const {drawings} = live.worlds[index], {isByTouch, hasDirections} = this.room, size: NodeSize = {columns: inner, rows};
        const isWholeObject = joined === undefined && drawings.length === 0;
        const builder = new WorldPlaceBuilder(nodes, widths, palette, {world: index, size, alt: image?.alt ?? "", drawings, isByTouch, isWholeObject});
        const outline = nodes.name(this.boxIn(parent, columns, {paddingLeft: edgeColumns, paddingRight: edgeColumns, paddingTop: edgeRows, paddingBottom: edgeRows}, "line"), "world outline");
        const body = nodes.name(this.boxIn(outline, inner, {}, "raised"), "world body");
        const surface = builder.surfaceIn(body), choices = drawings.length === 0 ? [] : builder.choicesIn(body);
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
}

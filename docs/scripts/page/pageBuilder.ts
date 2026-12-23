import type {Entity} from "@jsengine/engine/core";
import type {MarkdownBlock} from "@jsengine/engine/markdown";
import type {FlowText} from "../flow/flowText";
import type {LiveKey} from "../live/liveKey";
import {addPageWorld} from "../live/pageWorldPlace";
import type {PageWorldPlace} from "../live/pageWorldPlace";
import type {WorldPlace} from "../live/worldPlace";
import type {PictureFinder} from "../look/pictures";
import type {NodeSize} from "../look/uiNodes";
import {BlockBuilder} from "./blockBuilder";
import {codeAreaOf} from "./codeArea";
import {PageParts} from "./pageParts";
import type {PartsPlan} from "./pageParts";
import {WorldObjectBuilder} from "./worldObject";
import type {JoinedCode, WorldRoom} from "./worldObject";

export interface PagePlan extends PartsPlan {
    readonly view: NodeSize;
    readonly pictureAt: PictureFinder;
    readonly room: WorldRoom;
}

export type SolidText = {readonly kind: "lines", readonly texts: readonly FlowText[]} | {readonly kind: "box", readonly left: number, readonly columns: number};

export interface BuiltBlock {
    readonly entity: Entity;
    readonly gapRows: number;
    readonly headingId: string | undefined;
    readonly solid: SolidText;
}

export interface BuiltPage {
    readonly blocks: readonly BuiltBlock[];
    readonly worlds: readonly WorldPlace[];
    readonly pageWorld: PageWorldPlace | undefined;
    readonly texts: readonly FlowText[];
    readonly keys: ReadonlyMap<Entity, LiveKey>;
}

const CLEARING_ROWS = 2;
const NO_GAP_ROWS = 0;
const NO_WORLD_AT = -1;

export class PageBuilder {
    private readonly _parts: PageParts;
    private readonly _simple: BlockBuilder;
    private readonly _objects: WorldObjectBuilder;
    private readonly _blocks: BuiltBlock[] = [];
    private readonly _worlds: WorldPlace[] = [];
    private _previous: MarkdownBlock | undefined;

    public constructor(private readonly plan: PagePlan) {
        this._parts = new PageParts(plan);
        this._simple = new BlockBuilder(this._parts, plan.pictureAt);
        this._objects = new WorldObjectBuilder(this._parts, this._simple, plan.room);
    }

    public build(article: Entity, controls: Entity): BuiltPage {
        const {page: {blocks}, live, room: {text}} = this.plan, wholePage = live.plans.findIndex(({isWholePage}) => isWholePage);
        const pageWorld = wholePage < 0 ? undefined : addPageWorld(this.plan, article, controls, wholePage);
        if (pageWorld !== undefined) this._worlds.push(pageWorld);
        const joinedBlocks = new Set<number>();
        blocks.forEach((block, index) => {
            if (block.kind === "comment" || joinedBlocks.has(index)) return;
            const world = live.plans.findIndex(({block: at}) => at === index);
            if (world >= 0 && world === wholePage) return;
            this._parts.startBlock(index);
            if (world === NO_WORLD_AT) {
                const {left, columns} = block.kind === "code" ? codeAreaOf(this.plan.room, block.text, this.plan.nodes.metrics) : text;
                this._simple.add(this.placeFor(article, block, left, columns), block, blocks[index - 1], columns);
                this.keepTexts(block);
                return;
            }
            const joined = this.joinedAfter(index);
            if (joined !== undefined) joinedBlocks.add(joined.block);
            this._worlds.push(this._objects.add(this.placeFor(article, block, this._objects.leftOf(world, joined), text.columns), world, joined));
        });
        return {blocks: this._blocks, worlds: this._worlds, pageWorld, texts: this._parts.texts, keys: this._parts.keys};
    }

    private joinedAfter(index: number): JoinedCode | undefined {
        const {blocks} = this.plan.page, before = blocks[index + 1], block = before?.kind === "comment" ? index + 2 : index + 1, code = blocks[block];
        return code?.kind === "code" ? {code, before, block} : undefined;
    }

    private keepTexts({kind}: MarkdownBlock): void {
        const texts = this._parts.takeBlockTexts(), last = this._blocks.length - 1;
        if (kind === "paragraph" || kind === "heading" || kind === "list") this._blocks[last] = {...this._blocks[last], solid: {kind: "lines", texts}};
    }

    private placeFor(article: Entity, block: MarkdownBlock, left: number, columns: number): Entity {
        const {nodes, room: {text}} = this.plan, gapRows = this.gapBefore(block);
        const entity = nodes.name(nodes.column(article, left + text.columns, {paddingTop: gapRows, paddingLeft: left}), block.kind);
        this._previous = block;
        this._blocks.push({entity, gapRows, headingId: block.kind === "heading" ? block.id : undefined, solid: {kind: "box", left, columns}});
        return entity;
    }

    private gapBefore(block: MarkdownBlock): number {
        const {live, isByTouch} = this.plan, isRoomy = !isByTouch || !live.plans.some(({isWholePage}) => isWholePage);
        const isBesideClearing = block.kind === "heading" || block.kind === "code" || this._previous?.kind === "code";
        return this.plainGapBefore(block) + (isRoomy || !isBesideClearing || this._previous === undefined ? NO_GAP_ROWS : CLEARING_ROWS);
    }

    private plainGapBefore(block: MarkdownBlock): number {
        const {headingGapRows, afterHeadingRows, worldGapRows, blockGapRows} = this.plan.nodes.metrics, {_previous: previous} = this;
        if (previous === undefined) return NO_GAP_ROWS;
        if (block.kind === "heading") return headingGapRows[Math.min(block.level, headingGapRows.length) - 1];
        if (previous.kind === "heading") return afterHeadingRows;
        return block.kind === "image" || previous.kind === "image" || block.kind === "code" || previous.kind === "code" ? worldGapRows : blockGapRows;
    }
}

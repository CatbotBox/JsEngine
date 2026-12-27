import {EntityQuery} from "../../core";
import type {Component, ComponentCtor} from "../../core";
import type {WorldSource} from "../../core/worldSource";
import {UiBox} from "../node/uiBox";
import type {UiContentBox} from "../node/uiContentBox";
import {clipToContent, clipToNode, nodeAreaAt} from "../node/uiContentClip";
import type {UiNodeArea} from "../node/uiContentClip";
import type {UiContentDrawer} from "../node/uiContentDrawers";
import type {UiDrawList} from "../node/uiDrawList";
import {UiRect} from "../node/uiRect";
import {filledScreenEdges} from "../node/uiScreenEdges";
import {NOT_IN_TREE} from "../node/uiTreeIndex";
import type {UiTreeIndex} from "../node/uiTreeIndex";
import {UI_HAIRLINE_EDGES, UiBoxPaint, UiBoxPaintRules} from "./uiBoxPaint";
import type {UiBoxPaintRule} from "./uiBoxPaint";
import {UiBoxPaintPainter} from "./uiBoxPaintPainter";

const INCLUDE_DISABLED = true;
const NO_RULES: readonly UiBoxPaintRule[] = [];
const PAINTED_COMPONENTS = {read: {rect: UiRect, paint: UiBoxPaint}, optional: {box: UiBox}};
const RULED_COMPONENTS = {read: {rect: UiRect}, optional: {box: UiBox}};
const PAINT_CHANGES = {read: {paint: UiBoxPaint}};
const SHOWN_NODES = {includeEntity: true as const};

export class UiBoxPaintDrawer implements UiContentDrawer {
    private readonly _painted: EntityQuery<[typeof UiRect, typeof UiBoxPaint]>;
    private readonly _ruled = new Map<ComponentCtor<Component>, EntityQuery<[typeof UiRect, ComponentCtor<Component>]>>();
    private readonly _paints: (Readonly<UiBoxPaint> | undefined)[] = [];
    private readonly _boxes: (Readonly<UiBox> | undefined)[] = [];
    private readonly _areas: UiNodeArea[] = [];
    private readonly _painters: UiBoxPaintPainter[] = [];
    private _rules = NO_RULES;

    public constructor(private readonly _source: WorldSource) {
        this._painted = new EntityQuery(_source, [UiRect, UiBoxPaint]);
    }

    public changedSince(stamp: number): boolean {
        if (this.currentRules() !== this._rules) return true;
        return this._painted.stream(PAINT_CHANGES, {filterLastUpdated: stamp, includeDisabled: INCLUDE_DISABLED}).hasAny();
    }

    public gather(index: UiTreeIndex): void {
        const count = index.count;
        this._rules = this.currentRules();
        this._paints.length = count;
        this._paints.fill(undefined);
        this._boxes.length = count;
        this._boxes.fill(undefined);
        this._painted.stream(PAINTED_COMPONENTS, SHOWN_NODES).consume(({entity, rect, paint, box}) => this.place(index, index.indexOf(entity), rect, paint, box));
        for (const rule of this._rules) {
            this.ruledQuery(rule.type).stream(RULED_COMPONENTS, SHOWN_NODES).consume(({entity, rect, box}) => this.place(index, index.indexOf(entity), rect, rule.paint, box));
        }
    }

    public hasContent(node: number): boolean {
        return this._paints[node] !== undefined;
    }

    public emit(list: UiDrawList, node: number, stateBits: number, content: UiContentBox): void {
        const area = this._areas[node];
        const painter = this.painterAt(node).configure(this._paints[node]!, this._boxes[node], stateBits, area.width, area.height);
        if (!painter.drawsAnything) return;
        clipToNode(list, area);
        list.paint(area.x, area.y, area.width, area.height, painter);
        clipToContent(list, area, content);
    }

    private place(index: UiTreeIndex, node: number, rect: Readonly<UiRect>, paint: Readonly<UiBoxPaint>, box: Readonly<UiBox> | undefined): void {
        if (node === NOT_IN_TREE || this._paints[node] !== undefined) return;
        this._paints[node] = paint;
        this._boxes[node] = box;
        const area = nodeAreaAt(this._areas, node).copyFrom(rect);
        if (paint.hairlineEdges === UI_HAIRLINE_EDGES.none) area.growToScreenEdges(filledScreenEdges(index.reachedScreenEdges[node], box));
    }

    private painterAt(node: number): UiBoxPaintPainter {
        while (this._painters.length <= node) this._painters.push(new UiBoxPaintPainter());
        return this._painters[node];
    }

    private ruledQuery(type: ComponentCtor<Component>): EntityQuery<[typeof UiRect, ComponentCtor<Component>]> {
        let query = this._ruled.get(type);
        if (query === undefined) this._ruled.set(type, query = new EntityQuery(this._source, [UiRect, type]));
        return query;
    }

    private currentRules(): readonly UiBoxPaintRule[] {
        return this._source.world.resources.tryGet(UiBoxPaintRules)?.rules ?? NO_RULES;
    }
}

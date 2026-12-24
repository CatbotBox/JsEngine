import {EntityCommandBuffer, System} from "../../core";
import type {Entity, SystemCtor} from "../../core";
import {RenderingSystemGroup} from "../../rendering/renderingSystemGroup";
import {UiContentBox} from "../node/uiContentBox";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {measuredContentOf} from "../node/uiEntityContent";
import {uiTextMetricsOf} from "../node/uiLayoutHooks";
import {UiLayoutSystem} from "../node/uiLayoutSystem";
import {UiOffset} from "../node/uiOffset";
import {UiRect} from "../node/uiRect";
import {UiSize} from "../node/uiSize";
import {UiTextMetricsWatch} from "../text/textMetricsWatch";
import type {RichTextFlow, RichTextLinkArea} from "./richTextFlow";
import {UiRichTextLink, UiRichTextLinkPiece} from "./uiRichTextLink";
import {hideLink, placeAt, richTextLinkComponents, richTextLinkPieceComponents} from "./uiRichTextLinkParts";
import {UiRichTextState} from "./uiRichTextState";

const PLACED_COMPONENTS = {read: {rect: UiRect, state: UiRichTextState}};
const LINK_OWNERS = {read: {owner: UiRichTextLink}};
const PIECE_OWNERS = {read: {owner: UiRichTextLinkPiece}};
const EVERY_PART = {includeEntity: true as const, includeDisabled: true as const};
const UNNAMED_TEXT = "richText";
const LINK_NAME_SUFFIX = ".link";

export class UiRichTextLinkSystem extends System {
    private readonly _texts = this.createEntityQuery([UiRichTextState, UiRect]);
    private readonly _links = this.createEntityQuery([UiRichTextLink]);
    private readonly _pieces = this.createEntityQuery([UiRichTextLinkPiece]);
    private readonly _changedTexts = {includeEntity: true as const, filterLastUpdated: 0, structuralFilter: "additions" as const};
    private readonly _everyText = {includeEntity: true as const};
    private readonly _metricsWatch = new UiTextMetricsWatch();
    private readonly _buffer = new EntityCommandBuffer();
    private readonly _content = new UiContentBox();
    private readonly _unplaced: Entity[] = [];

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiLayoutSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiDrawListSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._texts);
    }

    onUpdate() {
        const metrics = uiTextMetricsOf(this.world), unplaced = this._unplaced;
        unplaced.length = 0;
        this._changedTexts.filterLastUpdated = this.lastUpdateStamp;
        this._texts.stream(PLACED_COMPONENTS, this._metricsWatch.changed(metrics) ? this._everyText : this._changedTexts).forEach(({entity, rect, state}) => {
            const flow = state.flow;
            if (flow === undefined || rect.width <= 0 || (flow.links.length === 0 && state.links.length === 0)) return;
            flow.breakAt(measuredContentOf(this.entityManager, entity, this._content).width, metrics);
            if (state.placedFlow !== flow || state.placedBreakCount !== flow.breakCount) unplaced.push(entity);
        });
        for (let i = 0; i < unplaced.length; i++) this.placeLinks(unplaced[i]);
    }

    private placeLinks(richText: Entity): void {
        const state = this.stateOf(richText), flow = state.flow!, areas = flow.linkAreas();
        state.placedFlow = flow;
        state.placedBreakCount = flow.breakCount;
        const placed = flow.links.map((_, linkIndex) => areas.filter(area => area.linkIndex === linkIndex));
        if (!this.keepsLinks(state, flow)) this.rebuildLinks(richText, flow);
        const pieces = placed.flatMap(linkAreas => linkAreas.slice(1));
        if (!this.keepsPieces(richText, placed)) this.rebuildPieces(richText, placed);
        const {links, pieces: pieceEntities} = this.stateOf(richText);
        placed.forEach((linkAreas, linkIndex) => this.place(links[linkIndex], linkAreas[0], undefined));
        pieces.forEach((area, i) => this.place(pieceEntities[i], area, placed[area.linkIndex][0]));
    }

    private stateOf(richText: Entity): UiRichTextState {
        return this.entityManager.getComponent<UiRichTextState>(richText, UiRichTextState)!;
    }

    private keepsLinks(state: UiRichTextState, flow: RichTextFlow): boolean {
        const entityManager = this.entityManager;
        if (state.links.length !== flow.links.length) return false;
        for (let i = 0; i < state.links.length; i++) {
            const entity = state.links[i];
            if (!entityManager.exists(entity) || entityManager.getComponent<UiRichTextLink>(entity, UiRichTextLink)?.link !== flow.links[i].link) return false;
        }
        for (let i = 0; i < state.links.length; i++) {
            const link = entityManager.getComponent<UiRichTextLink>(state.links[i], UiRichTextLink)!;
            if (link.spanIndex !== flow.links[i].spanIndex) link.spanIndex = flow.links[i].spanIndex;
        }
        return true;
    }

    private rebuildLinks(richText: Entity, flow: RichTextFlow): void {
        const buffer = this._buffer, name = (this.entityManager.nameOf(richText) ?? UNNAMED_TEXT) + LINK_NAME_SUFFIX;
        this.destroyPieces(richText);
        this._links.stream(LINK_OWNERS, EVERY_PART).forEach(({entity, owner}) => {
            if (owner.richText === richText) buffer.destroyEntity(entity);
        });
        const links = flow.links.map(link => buffer.createEntity(name, richTextLinkComponents(richText, link)));
        buffer.playback(this.entityManager);
        const state = this.stateOf(richText);
        state.links = links;
        state.pieces = [];
    }

    private keepsPieces(richText: Entity, placed: readonly (readonly RichTextLinkArea[])[]): boolean {
        const {links, pieces} = this.stateOf(richText), entityManager = this.entityManager;
        let next = 0;
        for (let linkIndex = 0; linkIndex < placed.length; linkIndex++) {
            for (let area = 1; area < placed[linkIndex].length; area++, next++) {
                const piece = pieces[next];
                if (piece === undefined || !entityManager.exists(piece)) return false;
                if (entityManager.getComponent<UiRichTextLinkPiece>(piece, UiRichTextLinkPiece)?.link !== links[linkIndex]) return false;
            }
        }
        return next === pieces.length;
    }

    private rebuildPieces(richText: Entity, placed: readonly (readonly RichTextLinkArea[])[]): void {
        const buffer = this._buffer, links = this.stateOf(richText).links;
        this.destroyPieces(richText);
        const pieces = placed.flatMap((areas, linkIndex) => areas.slice(1).map(() => buffer.createEntity(undefined, richTextLinkPieceComponents(richText, links[linkIndex]))));
        buffer.playback(this.entityManager);
        this.stateOf(richText).pieces = pieces;
    }

    private destroyPieces(richText: Entity): void {
        this._pieces.stream(PIECE_OWNERS, EVERY_PART).forEach(({entity, owner}) => {
            if (owner.richText === richText) this._buffer.destroyEntity(entity);
        });
    }

    private place(entity: Entity, areaOrNone: RichTextLinkArea | undefined, originOrNone: RichTextLinkArea | undefined): void {
        const size = this.entityManager.getComponent<UiSize>(entity, UiSize), offset = this.entityManager.getComponent<UiOffset>(entity, UiOffset);
        if (size === undefined || offset === undefined) return;
        if (areaOrNone === undefined) hideLink(size);
        else placeAt(offset, size, areaOrNone, originOrNone);
    }
}

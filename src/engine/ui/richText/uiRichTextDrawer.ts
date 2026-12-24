import {EntityQuery} from "../../core";
import type {WorldSource} from "../../core/worldSource";
import type {UiContentBox} from "../node/uiContentBox";
import type {UiContentDrawer} from "../node/uiContentDrawers";
import type {UiDrawList} from "../node/uiDrawList";
import {UiRect} from "../node/uiRect";
import {UiState} from "../node/uiState";
import {NOT_IN_TREE} from "../node/uiTreeIndex";
import type {UiTreeIndex} from "../node/uiTreeIndex";
import {UiThemeWatch} from "../uiThemeWatch";
import {NO_LINK} from "./richTextFlow";
import type {ShownRichTextFlow} from "./richTextFlow";
import {emitRichText} from "./uiRichTextDraw";
import {UiRichTextLink} from "./uiRichTextLink";
import {UiRichTextState} from "./uiRichTextState";
import {builtInUiRichTextTheme, richTextThemeOf} from "./uiRichTextTheme";
import type {UiRichTextTheme} from "./uiRichTextTheme";

const DRAWN_COMPONENTS = {read: {state: UiRichTextState}};
const GATHERED_COMPONENTS = {read: {rect: UiRect, state: UiRichTextState}};
const LINK_COMPONENTS = {read: {link: UiRichTextLink, state: UiState}};
const WITH_ENTITY = {includeEntity: true as const};

export class UiRichTextDrawer implements UiContentDrawer {
    private readonly _texts: EntityQuery<[typeof UiRect, typeof UiRichTextState]>;
    private readonly _links: EntityQuery<[typeof UiRichTextLink, typeof UiState]>;
    private readonly _changedTexts = {filterLastUpdated: 0, includeDisabled: true as const};
    private readonly _flows: (ShownRichTextFlow | undefined)[] = [];
    private readonly _clipTops: number[] = [];
    private readonly _clipBottoms: number[] = [];
    private readonly _themeWatch = new UiThemeWatch(builtInUiRichTextTheme());
    private _theme: Readonly<UiRichTextTheme> = builtInUiRichTextTheme();

    public constructor(private readonly _source: WorldSource) {
        this._texts = new EntityQuery(_source, [UiRect, UiRichTextState]);
        this._links = new EntityQuery(_source, [UiRichTextLink, UiState]);
    }

    public changedSince(stamp: number): boolean {
        if (this._themeWatch.differs(richTextThemeOf(this._source.world))) return true;
        this._changedTexts.filterLastUpdated = stamp;
        return this._texts.stream(DRAWN_COMPONENTS, this._changedTexts).hasAny();
    }

    public gather(index: UiTreeIndex): void {
        this._theme = richTextThemeOf(this._source.world);
        this._themeWatch.record(this._theme);
        const flows = this._flows;
        flows.length = index.count;
        flows.fill(undefined);
        this._texts.stream(GATHERED_COMPONENTS, WITH_ENTITY).consume(({entity, rect, state}) => {
            const node = index.indexOf(entity);
            if (node === NOT_IN_TREE) return;
            flows[node] = state.flow;
            this._clipTops[node] = rect.clipTop;
            this._clipBottoms[node] = rect.clipBottom;
        });
        this._links.stream(LINK_COMPONENTS).consume(({link, state}) => {
            const flow = flows[index.indexOf(link.richText)], linkIndex = flow?.linkOf(link.spanIndex) ?? NO_LINK;
            if (flow !== undefined && linkIndex !== NO_LINK) flow.setLinkState(linkIndex, state.bits);
        });
    }

    public hasContent(node: number): boolean {
        return this._flows[node] !== undefined && this._clipBottoms[node] > this._clipTops[node];
    }

    public emit(list: UiDrawList, node: number, _stateBits: number, content: UiContentBox): void {
        emitRichText(list, this._flows[node]!, this._theme, content, this._clipTops[node], this._clipBottoms[node]);
    }
}

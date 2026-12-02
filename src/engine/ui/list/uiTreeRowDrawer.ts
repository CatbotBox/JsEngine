import {EntityQuery} from "../../core";
import {ComponentLookup} from "../../core/componentLookup";
import type {WorldSource} from "../../core/worldSource";
import {TextColor} from "../../rendering/textColor";
import {glyphColumnsOf} from "../text/textColumns";
import type {UiContentBox} from "../node/uiContentBox";
import type {UiContentDrawer} from "../node/uiContentDrawers";
import type {UiDrawList} from "../node/uiDrawList";
import {UiRect} from "../node/uiRect";
import {resolvedColor} from "../node/uiStyleOverrides";
import {UiText} from "../node/uiText";
import {builtInUiTreeTheme, UiTreeTheme} from "./uiTreeTheme";
import {treeIndentColumnsOf, UiTreeView} from "./uiTreeView";
import {UiTreeViewRow} from "./uiTreeViewRow";
import {NOT_IN_TREE} from "../node/uiTreeIndex";
import type {UiTreeIndex} from "../node/uiTreeIndex";

export const TREE_COLLAPSED_GLYPH = 0x25B8;
export const TREE_EXPANDED_GLYPH = 0x25BE;

const INCLUDE_DISABLED = true;
const READ_ONLY = true;
const DRAWN_ROW_COMPONENTS = {treeRow: UiTreeViewRow, text: UiText};

export class UiTreeRowDrawer implements UiContentDrawer {
    private readonly _query: EntityQuery<[typeof UiRect, typeof UiTreeViewRow, typeof UiText]>;
    private readonly _viewLookup: ComponentLookup<UiTreeView>;
    private readonly _glyphs: (number | undefined)[] = [];
    private readonly _columns: number[] = [];
    private readonly _colors: TextColor[] = [];
    private _drawnThemeSource: Readonly<UiTreeTheme> | undefined;
    private _drawnDisclosureColor: TextColor = TextColor.DEFAULT;

    public constructor(private readonly _source: WorldSource) {
        this._query = new EntityQuery(_source, [UiRect, UiTreeViewRow, UiText]);
        this._viewLookup = new ComponentLookup(_source, UiTreeView);
    }

    public changedSince(stamp: number): boolean {
        const theme = this.theme();
        if (theme !== this._drawnThemeSource || theme.disclosureColor !== this._drawnDisclosureColor) return true;
        return this._query.stream({read: DRAWN_ROW_COMPONENTS}, {filterLastUpdated: stamp, includeDisabled: INCLUDE_DISABLED}).hasAny();
    }

    public gather(index: UiTreeIndex): void {
        const theme = this.theme();
        this._drawnThemeSource = theme;
        this._drawnDisclosureColor = theme.disclosureColor;
        const count = index.count;
        this._glyphs.length = count;
        this._glyphs.fill(undefined);
        this._columns.length = count;
        this._colors.length = count;
        this._query.stream({read: DRAWN_ROW_COMPONENTS}, {includeEntity: true}).consume(({entity, treeRow, text}) => {
            const node = index.indexOf(entity);
            const view = this._viewLookup.tryGetComponent(treeRow.view, READ_ONLY);
            if (node === NOT_IN_TREE || view === undefined || !treeRow.hasChildren) return;
            this._glyphs[node] = treeRow.expanded ? TREE_EXPANDED_GLYPH : TREE_COLLAPSED_GLYPH;
            this._columns[node] = treeRow.depth * treeIndentColumnsOf(view);
            this._colors[node] = resolvedColor(theme.disclosureColor, text.foreground);
        });
    }

    public hasContent(node: number): boolean {
        return this._glyphs[node] !== undefined;
    }

    public emit(list: UiDrawList, node: number, _stateBits: number, content: UiContentBox): void {
        const glyph = this._glyphs[node]!;
        list.beginText(content.left + this._columns[node], content.top, this._colors[node]);
        list.addGlyph(glyph, glyphColumnsOf(glyph));
    }

    private theme(): Readonly<UiTreeTheme> {
        return this._source.world.resources.tryGet(UiTreeTheme) ?? builtInUiTreeTheme();
    }
}

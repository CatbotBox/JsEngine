import {EntityQuery} from "../../core";
import {ComponentLookup} from "../../core/componentLookup";
import type {WorldSource} from "../../core/worldSource";
import {TextColor} from "../../rendering/textColor";
import {HALF} from "../../math/units";
import {codeUnitLength} from "../text/codePoints";
import {glyphColumnsOf, lineWidthUnits} from "../text/textColumns";
import type {UiContentBox} from "../node/uiContentBox";
import type {UiContentDrawer} from "../node/uiContentDrawers";
import type {UiDrawList} from "../node/uiDrawList";
import {UiRect} from "../node/uiRect";
import {resolvedColor} from "../node/uiStyleOverrides";
import {UiText} from "../node/uiText";
import {treeBadgeWidth} from "./uiTreeRowBadge";
import type {UiTreeRowBadge, UiTreeRowBadgePicture} from "./uiTreeRowBadge";
import {treeThemeOf, UiTreeThemeWatch} from "./uiTreeTheme";
import type {UiTreeTheme} from "./uiTreeTheme";
import {treeIndentColumnsOf, UiTreeView} from "./uiTreeView";
import {UiTreeViewRow} from "./uiTreeViewRow";
import {NOT_IN_TREE} from "../node/uiTreeIndex";
import type {UiTreeIndex} from "../node/uiTreeIndex";

export const TREE_COLLAPSED_GLYPH = 0x25B8;
export const TREE_EXPANDED_GLYPH = 0x25BE;

const INCLUDE_DISABLED = true;
const READ_ONLY = true;
const TEXT_ROWS = 1;
const INSET_SIDES = 2;
const DRAWN_ROW_COMPONENTS = {treeRow: UiTreeViewRow, text: UiText};
const OPAQUE = 1;

export class UiTreeRowDrawer implements UiContentDrawer {
    private readonly _query: EntityQuery<[typeof UiRect, typeof UiTreeViewRow, typeof UiText]>;
    private readonly _viewLookup: ComponentLookup<UiTreeView>;
    private readonly _themeWatch = new UiTreeThemeWatch();
    private readonly _glyphs: (number | undefined)[] = [];
    private readonly _columns: number[] = [];
    private readonly _colors: TextColor[] = [];
    private readonly _badges: (UiTreeRowBadge | undefined)[] = [];
    private _theme: Readonly<UiTreeTheme> | undefined;

    public constructor(private readonly _source: WorldSource) {
        this._query = new EntityQuery(_source, [UiRect, UiTreeViewRow, UiText]);
        this._viewLookup = new ComponentLookup(_source, UiTreeView);
    }

    public changedSince(stamp: number): boolean {
        if (this._themeWatch.differs(treeThemeOf(this._source.world))) return true;
        return this._query.stream({read: DRAWN_ROW_COMPONENTS}, {filterLastUpdated: stamp, includeDisabled: INCLUDE_DISABLED}).hasAny();
    }

    public gather(index: UiTreeIndex): void {
        const theme = this._theme = treeThemeOf(this._source.world);
        this._themeWatch.record(theme);
        const count = index.count;
        this._glyphs.length = count;
        this._glyphs.fill(undefined);
        this._badges.length = count;
        this._badges.fill(undefined);
        this._columns.length = count;
        this._colors.length = count;
        this._query.stream({read: DRAWN_ROW_COMPONENTS}, {includeEntity: true}).consume(({entity, treeRow, text}) => {
            const node = index.indexOf(entity);
            const view = this._viewLookup.tryGetComponent(treeRow.view, READ_ONLY);
            if (node === NOT_IN_TREE || view === undefined) return;
            this._columns[node] = treeRow.depth * treeIndentColumnsOf(view);
            this._colors[node] = resolvedColor(theme.disclosureColor, text.foreground);
            this._badges[node] = treeRow.badge;
            if (treeRow.hasChildren) this._glyphs[node] = treeRow.expanded ? TREE_EXPANDED_GLYPH : TREE_COLLAPSED_GLYPH;
        });
    }

    public hasContent(node: number): boolean {
        return this._glyphs[node] !== undefined || this._badges[node] !== undefined;
    }

    public emit(list: UiDrawList, node: number, _stateBits: number, content: UiContentBox): void {
        const glyph = this._glyphs[node], badge = this._badges[node], left = content.left + this._columns[node];
        if (glyph !== undefined) {
            list.beginText(left, content.top, this._colors[node]);
            list.addGlyph(glyph, glyphColumnsOf(glyph));
        }
        if (badge !== undefined) this.emitBadge(list, badge, left + this._theme!.disclosureColumns, content.top);
    }

    private emitBadge(list: UiDrawList, badge: Readonly<UiTreeRowBadge>, left: number, top: number): void {
        const theme = this._theme!, metrics = list.textMetrics;
        const width = treeBadgeWidth(badge, theme, metrics), textWidth = lineWidthUnits(badge.text, metrics);
        if (!TextColor.isDefault(badge.background)) list.fillRect(left, top + theme.badgeInsetY, width, TEXT_ROWS - INSET_SIDES * theme.badgeInsetY, badge.background, theme.badgeCornerRadius);
        if (badge.pictureOrNone !== undefined) {
            this.emitPicture(list, badge.pictureOrNone, left, top);
            return;
        }
        list.beginProseText(left + (width - textWidth) * HALF, top, badge.foreground);
        for (let i = 0; i < badge.text.length;) {
            const codePoint = badge.text.codePointAt(i)!;
            list.addGlyph(codePoint, metrics.advanceOf(codePoint));
            i += codeUnitLength(codePoint);
        }
    }

    private emitPicture(list: UiDrawList, picture: Readonly<UiTreeRowBadgePicture>, left: number, top: number): void {
        list.image(left, top + (TEXT_ROWS - picture.height) * HALF, picture.image, picture.tint, OPAQUE, picture.width, picture.height);
    }
}

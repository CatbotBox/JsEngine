import type {Component, Entity, System, SystemCtor} from "@jsengine/engine/core";
import {markdownText} from "@jsengine/engine/markdown";
import {destroyWithDescendants} from "@jsengine/engine/translation";
import {scrollIntoView, UiBox, UiFocusable, UiInteractable, UiSize, UiText} from "@jsengine/engine/ui";
import type {UiRichTextFont} from "@jsengine/engine/ui/richText";
import {ReaderFocusRingSystem} from "../live/focusRingSystem";
import {Ink} from "../look/ink";
import {otherTheme, paletteOf, readerLookOf} from "../look/readerLook";
import type {InkName, ReaderTheme} from "../look/readerLook";
import {uiNodesOf} from "../look/uiNodes";
import {NO_HEADING} from "../navigation/readerHistory";
import {PageLink} from "../shell/components";
import {readerOf} from "../shell/reader";
import type {ShownPage} from "../shell/reader";
import {ReaderSystem} from "../shell/readerSystem";
import {setShown} from "../shell/shellSize";
import type {ShellKind} from "../shell/shellLayout";
import type {ReaderPage} from "../text/pageTexts";
import {DocsMenu} from "../../generated/config";
import type {DocsPalette} from "../../generated/config";

const THEME_LABELS: Readonly<Record<ReaderTheme, string>> = {dark: "Dark colours", light: "Light colours"};
const LISTED_HEADING_LEVEL = 2;
const SIDE_COLUMNS = 1;
const TEXT_LEFT_COLUMNS = 1;
const HEADING_LEFT_COLUMNS = 2.5;
const SIDES = 2;
const KEYS_SIDE_COLUMNS = 4;

interface MenuDrawing {
    readonly page: ReaderPage | undefined;
    readonly kind: ShellKind;
    readonly columns: number;
    readonly palette: Readonly<DocsPalette>;
}

interface EntryLook {
    readonly left: number;
    readonly paddingTop: number;
    readonly ink: InkName;
    readonly font: UiRichTextFont;
}

export class ReaderMenuSystem extends ReaderSystem {
    private _drawn: MenuDrawing | undefined;
    private _entries: Entity[] = [];
    private _current: Entity | undefined;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ReaderFocusRingSystem];
    }

    onUpdate(): void {
        const {world, shell} = this, {shown} = readerOf(world);
        const label = this.entityManager.getComponent<UiText>(shell.menuThemeText, UiText)!, text = THEME_LABELS[otherTheme(readerLookOf(world).theme)];
        if (label.text !== text) label.text = text;
        if (shown === undefined) return;
        setShown(world, shell.menuClose, shown.layout.kind !== "wide");
        if (this._current !== undefined) {
            scrollIntoView(world, this._current);
            this._current = undefined;
        }
        if (!this.isUpToDate(shown)) this.draw(shown);
    }

    private isUpToDate({page, layout}: ShownPage): boolean {
        const drawn = this._drawn;
        return drawn?.page === page && drawn?.kind === layout.kind && drawn.columns === layout.menu.width && drawn.palette === paletteOf(this.world);
    }

    private draw({page, layout: {kind, menu}}: ShownPage): void {
        const {world, entityManager, shell} = this, nodes = uiNodesOf(world), {metrics} = nodes, palette = paletteOf(world);
        for (const entry of this._entries) destroyWithDescendants(world, entityManager, entry);
        this._entries = [];
        const keysSize = entityManager.getComponent<UiSize>(shell.menuKeys, UiSize)!;
        if (keysSize.width !== menu.width - KEYS_SIDE_COLUMNS) keysSize.width = menu.width - KEYS_SIDE_COLUMNS;
        this._drawn = {page, kind, columns: menu.width, palette};
        const padding = kind === "wide" ? metrics.entryPaddingRows : metrics.touchPaddingRows, columns = menu.width - SIDES * SIDE_COLUMNS - metrics.edgeColumns;
        const add = (text: string, {left, paddingTop, ink, font}: EntryLook, more: readonly Component[] = []): Entity => {
            const place = nodes.row(shell.menuList, menu.width - metrics.edgeColumns, {paddingLeft: SIDE_COLUMNS});
            const row = nodes.name(nodes.column(place, columns, {paddingLeft: left, paddingTop, paddingBottom: padding}, more), "menu entry");
            nodes.name(nodes.richText(row, [{text, font, foreground: palette[ink]}], columns - left, metrics.smallScale), "menu entry text");
            this._entries.push(place);
            return row;
        };
        const addLink = (text: string, look: Omit<EntryLook, "paddingTop">, link: PageLink, fill = ""): Entity =>
            add(text, {...look, paddingTop: padding}, [new UiInteractable(), new UiFocusable(), Object.assign(new UiBox(), {cornerRadius: metrics.cornerRadius}), Ink.of({fill, activeFill: "hovered"}), link]);
        const sections = world.resources.get(DocsMenu).sections.map(section => ({...section, pages: section.pages.filter(({text}) => text !== undefined)}));
        for (const section of sections.filter(({pages}) => pages.length > 0)) {
            add(section.title, {left: TEXT_LEFT_COLUMNS, paddingTop: this._entries.length === 0 ? padding : metrics.sectionGapRows, ink: "quiet", font: "prose"});
            for (const {address, title} of section.pages) {
                if (address !== page?.address) {
                    addLink(title, {left: TEXT_LEFT_COLUMNS, ink: "text", font: "prose"}, PageLink.to(address, NO_HEADING));
                    continue;
                }
                this._current = addLink(title, {left: TEXT_LEFT_COLUMNS, ink: "strong", font: "heading"}, PageLink.to(address, NO_HEADING), "raised");
                for (const block of page.blocks) {
                    if (block.kind === "heading" && block.level === LISTED_HEADING_LEVEL) addLink(markdownText(block.spans), {left: HEADING_LEFT_COLUMNS, ink: "quiet", font: "prose"}, PageLink.to(address, block.id));
                }
            }
        }
    }
}

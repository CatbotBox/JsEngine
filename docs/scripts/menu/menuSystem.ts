import type {Component, Entity, System, SystemCtor} from "@jsengine/engine/core";
import {markdownText} from "@jsengine/engine/markdown";
import {destroyWithDescendants} from "@jsengine/engine/translation";
import {scrollIntoView, UiBox, UiFocusable, UiInteractable, UiSize, UiText} from "@jsengine/engine/ui";
import {Ink} from "../look/ink";
import {drawsShapes, readerMetricsOf} from "../look/readerMetrics";
import {otherTheme, readerLookOf} from "../look/readerLook";
import type {ReaderTheme} from "../look/readerLook";
import {fixedSize, UiNodes} from "../look/uiNodes";
import {NO_HEADING} from "../navigation/readerHistory";
import {PageLink} from "../shell/components";
import {readerOf} from "../shell/reader";
import type {ShownPage} from "../shell/reader";
import {ReaderSystem} from "../shell/readerSystem";
import {setShown} from "../shell/shellSize";
import type {ShellKind} from "../shell/shellLayout";
import {ReaderStageSystem} from "../stage/stageSystem";
import type {ReaderPage} from "../text/pageTexts";
import {DocsMenu} from "../../generated/config";

const THEME_LABELS: Readonly<Record<ReaderTheme, string>> = {dark: "Dark colours", light: "Light colours"};
const LISTED_HEADING_LEVEL = 2;
const TEXT_LEFT_COLUMNS = 2;
const HEADING_LEFT_COLUMNS = 3.5;
const RIGHT_COLUMNS = 1;
const KEYS_SIDE_COLUMNS = 4;

interface MenuDrawing {
    readonly page: ReaderPage | undefined;
    readonly kind: ShellKind;
    readonly columns: number;
}

export class ReaderMenuSystem extends ReaderSystem {
    private _drawn: MenuDrawing | undefined;
    private _entries: Entity[] = [];
    private _current: Entity | undefined;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ReaderStageSystem];
    }

    onUpdate(): void {
        const {world, shell} = this, {shown} = readerOf(world);
        const label = this.entityManager.getComponent<UiText>(shell.menuTheme, UiText)!, text = THEME_LABELS[otherTheme(readerLookOf(world).theme)];
        if (label.text !== text) label.text = text;
        if (shown === undefined) return;
        setShown(world, shell.menuClose, shown.layout.kind !== "wide");
        setShown(world, shell.menuKeys, shown.layout.kind !== "phone");
        if (this._current !== undefined) {
            scrollIntoView(world, this._current);
            this._current = undefined;
        }
        if (!this.isUpToDate(shown)) this.draw(shown);
    }

    private isUpToDate({page, layout}: ShownPage): boolean {
        return this._drawn?.page === page && this._drawn?.kind === layout.kind && this._drawn.columns === layout.menu.width;
    }

    private draw({page, layout: {kind, menu}}: ShownPage): void {
        const metrics = readerMetricsOf(this.world), nodes = new UiNodes(this.entityManager, metrics, drawsShapes(this.world));
        for (const entry of this._entries) destroyWithDescendants(this.world, this.entityManager, entry);
        this._entries = [];
        const keysSize = this.entityManager.getComponent<UiSize>(this.shell.menuKeys, UiSize)!;
        if (keysSize.width !== menu.width - KEYS_SIDE_COLUMNS) keysSize.width = menu.width - KEYS_SIDE_COLUMNS;
        this._drawn = {page, kind, columns: menu.width};
        const padding = kind === "wide" ? metrics.entryPaddingRows : metrics.touchPaddingRows, columns = menu.width - RIGHT_COLUMNS;
        const add = (text: string, left: number, paddingTop: number, ink: Ink, more: readonly Component[] = []): Entity => {
            const row = nodes.name(nodes.row(this.shell.menuList, columns, {}, more), "menu entry");
            nodes.create("menu entry mark", row, [new UiBox(), Ink.of({fill: ink.fill}), fixedSize(metrics.markColumns)]);
            const label = nodes.name(nodes.column(row, columns - metrics.markColumns, {paddingLeft: left - metrics.markColumns, paddingTop, paddingBottom: padding}), "menu entry place");
            nodes.name(nodes.plainText(label, text, columns - left, metrics.smallScale, [Ink.of({text: ink.text})]), "menu entry text");
            this._entries.push(row);
            return row;
        };
        const addLink = (text: string, left: number, link: PageLink, ink: Ink): Entity =>
            add(text, left, padding, ink, [new UiInteractable(), new UiFocusable(), new UiBox(), Ink.of({activeFill: "hovered"}), link]);
        const sections = this.world.resources.get(DocsMenu).sections.map(section => ({...section, pages: section.pages.filter(({text}) => text !== undefined)}));
        for (const section of sections.filter(({pages}) => pages.length > 0)) {
            add(section.title, TEXT_LEFT_COLUMNS, this._entries.length === 0 ? padding : metrics.sectionGapRows, Ink.of({text: "quiet"}));
            for (const {address, title} of section.pages) {
                const isCurrent = address === page?.address;
                const entry = addLink(title, TEXT_LEFT_COLUMNS, PageLink.to(address, NO_HEADING), isCurrent ? Ink.of({text: "strong", fill: "accent"}) : Ink.of({text: "text"}));
                if (!isCurrent) continue;
                this._current = entry;
                for (const block of page!.blocks) {
                    if (block.kind === "heading" && block.level === LISTED_HEADING_LEVEL) addLink(markdownText(block.spans), HEADING_LEFT_COLUMNS, PageLink.to(address, block.id), Ink.of({text: "quiet"}));
                }
            }
        }
    }
}

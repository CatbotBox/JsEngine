import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {HALF} from "@jsengine/engine/math";
import {UiFocus, UiOffset, UiSize, UiText} from "@jsengine/engine/ui";
import {readerLookOf} from "../look/readerLook";
import {drawsShapes, readerMetricsOf} from "../look/readerMetrics";
import {writeInto} from "../look/writeInto";
import {ReaderPageSystem} from "../page/pageSystem";
import {pageTextsOf} from "../text/pageTexts";
import {DocsReader} from "../../generated/resources";
import {readerOf} from "./reader";
import type {Reader, ReaderPanel} from "./reader";
import {ReaderSystem} from "./readerSystem";
import {shellLayoutOf} from "./shellLayout";
import type {ShellLayout, SideMenu} from "./shellLayout";
import {padNode, placeAt, setShown, shellSizeOf} from "./shellSize";

const LOADING = "Loading the page";
const MS_BEFORE_LOADING_IS_SAID = 400;
const HIDE_MENU = "Hide  M", CLOSE_MENU = "Close";
const TEXT_ROWS = 1;
const FOCUS_WITHOUT_MARK = false;

export class ReaderShellSystem extends ReaderSystem {
    private _panel: ReaderPanel = "none";
    private _waitedMs = 0;
    private _placed: ShellLayout | undefined;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ReaderPageSystem];
    }

    onUpdate(): void {
        const {world, shell} = this, reader = readerOf(world);
        const size = shellSizeOf(world, shell);
        if (size === undefined) return;
        const layout = reader.shown?.layout ?? shellLayoutOf(size, readerMetricsOf(world), readerLookOf(world).sideMenu);
        const before = this._placed;
        if (layout !== before) this.place(layout);
        if (before !== undefined && before.sideMenu !== layout.sideMenu) this.passFocus(layout.sideMenu);
        const isWide = layout.kind === "wide", showsSideMenu = isWide && layout.sideMenu === "shown";
        if (isWide && reader.panel === "menu") reader.panel = "none";
        setShown(world, shell.menu, showsSideMenu || reader.panel === "menu");
        setShown(world, shell.menuShow, isWide && !showsSideMenu);
        setShown(world, shell.search, reader.panel === "search");
        setShown(world, shell.backdrop, reader.panel !== "none");
        setShown(world, shell.menuPlain, reader.hasPlainPages);
        setShown(world, shell.menuKeys, !drawsShapes(world) && layout.kind !== "phone");
        const notice = reader.notice === "" && this.isLoadingLong(reader) ? LOADING : reader.notice;
        setShown(world, shell.notice, notice !== "");
        this.write(shell.noticeText, notice);
        this.write(shell.menuCloseText, isWide ? HIDE_MENU : CLOSE_MENU);
        this.write(shell.barTitle, pageTextsOf(world).titleOf(reader.history.current.place.address) || world.resources.get(DocsReader).siteName);
        if (reader.panel !== this._panel) this.turnTo(reader.panel);
    }

    private isLoadingLong({shown, history}: Reader): boolean {
        this._waitedMs = shown?.entry === history.current ? 0 : this._waitedMs + this.world.time.deltaTimeMs;
        return this._waitedMs > MS_BEFORE_LOADING_IS_SAID;
    }

    private place(layout: ShellLayout): void {
        this._placed = layout;
        const {world, shell} = this, {size, bar, kind} = layout, {edgeColumns, edgeRows, buttonRows, touchButtonRows, menuShowInset} = readerMetricsOf(world);
        const height = kind === "wide" ? buttonRows : touchButtonRows;
        for (const button of [shell.barMenu, shell.barSearch, shell.menuSearch, shell.menuShow, shell.menuClose, shell.menuPlain, shell.menuTheme, shell.searchClose]) writeInto(world, button, UiSize, {height});
        padNode(world, shell.searchField, {paddingTop: (height - TEXT_ROWS) * HALF, paddingBottom: (height - TEXT_ROWS) * HALF});
        setShown(world, shell.bar, bar !== undefined);
        if (bar !== undefined) placeAt(world, shell.bar, bar);
        placeAt(world, shell.page, layout.page);
        placeAt(world, shell.menu, layout.menu);
        writeInto(world, shell.menuShow, UiOffset, menuShowInset);
        padNode(world, shell.menu, {paddingRight: edgeColumns});
        padNode(world, shell.search, {paddingLeft: edgeColumns, paddingRight: edgeColumns, paddingTop: edgeRows, paddingBottom: edgeRows});
        placeAt(world, shell.notice, layout.notice);
        placeAt(world, shell.backdrop, {x: 0, y: 0, width: size.columns, height: size.rows});
    }

    private passFocus(sideMenu: SideMenu): void {
        const focus = this.world.resources.getOrCreate(UiFocus), {menuClose, menuShow} = this.shell;
        const [left, entered] = sideMenu === "hidden" ? [menuClose, menuShow] : [menuShow, menuClose];
        if (focus.focused === left) focus.focus(entered, focus.focusVisible);
    }

    private write(entity: Entity, text: string): void {
        const label = this.entityManager.getComponent<UiText>(entity, UiText)!;
        if (label.text !== text) label.text = text;
    }

    private turnTo(panel: ReaderPanel): void {
        const focus = this.world.resources.getOrCreate(UiFocus);
        this._panel = panel;
        if (panel === "search") focus.focus(this.shell.searchField, FOCUS_WITHOUT_MARK);
        else focus.blur();
    }
}

import {Unchanged} from "@jsengine/engine/core";
import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {Children} from "@jsengine/engine/translation";
import {UiButton, UiLayout, UiList, UiListRow, UiSize, UiTreeView} from "@jsengine/engine/ui";
import {UiGrid} from "@jsengine/engine/ui/grid";
import {EditorAppConsoleRowPart} from "./components";
import {editorAppLookOf} from "./editorAppLook";
import type {EditorAppConsoleColumns, EditorAppLook} from "./editorAppLook";
import {EditorAppSystem} from "./editorAppSystem";
import {EditorAppLookSpacing} from "./lookComponents";
import {EditorAppLookDetailsSystem} from "./lookDetailsSystem";
import {lookSpacingNamed, spacedLayout, spacedSize} from "./lookSpacing";
import type {EditorAppButtonSpacing, EditorAppSpacing} from "./lookSpacing";

const INCLUDE_DISABLED = true;
const ADDED = {includeDisabled: INCLUDE_DISABLED, includeEntity: true as const, structuralFilter: "additions" as const};
const EVERY_BUTTON = {includeDisabled: INCLUDE_DISABLED, includeEntity: true as const};
const NO_SPACING: EditorAppSpacing = {};
const SIZED_CONSOLE_PARTS: ReadonlySet<string> = new Set<keyof EditorAppConsoleColumns>(["marker", "time"]);

export function spacingOf(look: EditorAppLook, named: Readonly<EditorAppLookSpacing>): EditorAppSpacing {
    return look.spacings[lookSpacingNamed(named.spacing)] ?? NO_SPACING;
}

function hasSpacings(look: EditorAppLook): boolean {
    return Object.keys(look.spacings).length > 0;
}

export class EditorAppLookSpacingSystem extends EditorAppSystem {
    private readonly _layouts = this.createEntityQuery([EditorAppLookSpacing, UiLayout]);
    private readonly _lists = this.createEntityQuery([EditorAppLookSpacing, UiList]);
    private readonly _trees = this.createEntityQuery([EditorAppLookSpacing, UiTreeView]);
    private readonly _grids = this.createEntityQuery([EditorAppLookSpacing, UiGrid]);
    private readonly _sizes = this.createEntityQuery([EditorAppLookSpacing, UiSize]);
    private readonly _parents = this.createEntityQuery([EditorAppLookSpacing, Children]);
    private readonly _buttons = this.createEntityQuery([UiButton]);
    private readonly _rows = this.createEntityQuery([UiListRow, UiLayout]);
    private readonly _consoleParts = this.createEntityQuery([EditorAppConsoleRowPart, UiSize]);
    private readonly _buttonSpacings = new Map<Entity, EditorAppButtonSpacing>();

    override updateAfter(): readonly SystemCtor<System>[] {
        return [...super.updateAfter(), EditorAppLookDetailsSystem];
    }

    onUpdate(): void {
        const look = editorAppLookOf(this.world);
        if (!hasSpacings(look)) return;
        const added = {...ADDED, filterLastUpdated: this.lastUpdateStamp};
        this._layouts.stream({read: {named: EditorAppLookSpacing}, write: {layout: UiLayout}}, added).consume(({named, layout}) => {
            const spacing = spacingOf(look, named).layout;
            return spacing !== undefined && spacedLayout(layout, spacing) ? undefined : Unchanged;
        });
        this._lists.stream({read: {named: EditorAppLookSpacing}, write: {list: UiList}}, added).consume(({named, list}) => {
            const rowHeight = spacingOf(look, named).list?.rowHeight;
            if (rowHeight === undefined || list.rowHeight === rowHeight) return Unchanged;
            list.rowHeight = rowHeight;
            return undefined;
        });
        this._trees.stream({read: {named: EditorAppLookSpacing}, write: {tree: UiTreeView}}, added).consume(({named, tree}) => {
            const indent = spacingOf(look, named).treeIndent;
            if (indent === undefined || tree.indentColumns === indent) return Unchanged;
            tree.indentColumns = indent;
            return undefined;
        });
        this._grids.stream({read: {named: EditorAppLookSpacing}, write: {grid: UiGrid}}, added).consume(({named, grid}) => {
            const cellWidth = spacingOf(look, named).gridCellWidth;
            if (cellWidth === undefined || grid.cellWidth === cellWidth) return Unchanged;
            grid.cellWidth = cellWidth;
            return undefined;
        });
        this._sizes.stream({read: {named: EditorAppLookSpacing}, write: {size: UiSize}}, added).consume(({named, size}) => {
            const spacing = spacingOf(look, named), width = spacing.fixedWidth;
            const sized = spacing.size !== undefined && spacedSize(size, spacing.size);
            if (width === undefined || size.width === width) return sized ? undefined : Unchanged;
            size.width = width;
            return undefined;
        });
        this.spaceButtons(look, added);
        this.spaceRows(look, added);
        const columns = look.consoleColumnsOrNone;
        if (columns !== undefined) this.sizeConsoleParts(columns, added);
    }

    private spaceButtons(look: EditorAppLook, added: typeof ADDED & {filterLastUpdated: number}): void {
        const spacings = this._buttonSpacings;
        spacings.clear();
        this._parents.stream({read: {named: EditorAppLookSpacing, children: Children}}, added).consume(({named, children}) => {
            const buttons = spacingOf(look, named).buttons;
            if (buttons !== undefined) for (const child of children.children) spacings.set(child, buttons);
        });
        if (spacings.size === 0) return;
        this._buttons.stream({write: {button: UiButton}}, EVERY_BUTTON).consume(({entity, button}) => {
            const spacing = spacings.get(entity);
            if (spacing === undefined || (button.paddingX === spacing.paddingX && button.paddingY === spacing.paddingY)) return Unchanged;
            button.paddingX = spacing.paddingX;
            button.paddingY = spacing.paddingY;
            return undefined;
        });
    }

    private spaceRows(look: EditorAppLook, added: typeof ADDED & {filterLastUpdated: number}): void {
        const entityManager = this.entityManager;
        this._rows.stream({read: {row: UiListRow}, write: {layout: UiLayout}}, added).consume(({row, layout}) => {
            const named = entityManager.exists(row.list) ? entityManager.getComponent<EditorAppLookSpacing>(row.list, EditorAppLookSpacing) : undefined;
            const rows = named === undefined ? undefined : spacingOf(look, named).list?.rows;
            return rows !== undefined && spacedLayout(layout, rows) ? undefined : Unchanged;
        });
    }

    private sizeConsoleParts(columns: EditorAppConsoleColumns, added: typeof ADDED & {filterLastUpdated: number}): void {
        this._consoleParts.stream({read: {part: EditorAppConsoleRowPart}, write: {size: UiSize}}, added).consume(({part, size}) => {
            if (!SIZED_CONSOLE_PARTS.has(part.part)) return Unchanged;
            const width = columns[part.part as keyof EditorAppConsoleColumns];
            if (size.width === width) return Unchanged;
            size.width = width;
            return undefined;
        });
    }
}

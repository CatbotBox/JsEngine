import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {formatHudLines, UiLayout, UiOffset, writeUiText} from "@jsengine/engine/ui";
import type {HudValues} from "@jsengine/engine/ui";
import {SwarmUiFit} from "../look/lookComponents";
import {drawnScaleWithin, drawsInCells, enclosingScaleOf, fittedScale, ownScaleOf, uiRootOf, uiSpaceOf, uncoveredRowsAbove} from "../look/uiSpace";
import {fitLimitsOf, uprightFitOf} from "../look/uprightFit";
import type {SwarmHud} from "./hudComponents";
import {SwarmGameOverTexts} from "./hudPanelComponents";
import type {HudFrame} from "./hudValues";
import {gameOverContent} from "./gameOverContent";
import type {ContentColumns, GameOverContent} from "./gameOverContent";
import {scoreColumns} from "./hudScoreTables";
import {paintLabel, showNode, showOptionalLines} from "./hudLabels";
import {rowCount, showTable} from "./hudTable";

const LINE_SEPARATOR = "\n";
const UNSCALED = 1;
const BORDER_ROWS = 2;
const BUTTON_ROWS = 1.4;
const TOP_AND_BOTTOM = 2;
const BORDER_COLUMNS = 2;
const BOTH_SIDES = 2;
const SIDE_PADDING = 3;
const UPRIGHT_SIDE_PADDING = 1;
const UNLIMITED = Number.POSITIVE_INFINITY;
const NO_ROWS = 0;
const ONE_ROW = 1;
const NO_TEXT = "";
const FIXED_BLOCKS = 4;
const TOAST_ROWS_UNDER_PANEL = 0;
const TOAST_ROWS_OVER_FOOTER = -1.5;
const PANEL_ROWS_ABOVE_CENTRE = -1.5;
const ROWS_LOST_TO_RAISING = Math.abs(PANEL_ROWS_ABOVE_CENTRE) * TOP_AND_BOTTOM;
const CENTRED = 0;

export class HudGameOver {
    private _root: Entity = NULL_ENTITY;
    private _prompt: Entity = NULL_ENTITY;
    private _toasts: Entity = NULL_ENTITY;
    private _shown: boolean | undefined;

    public get root(): Entity {
        return this._root;
    }

    public bindTo(hud: SwarmHud | undefined): void {
        this._root = hud?.gameOver ?? NULL_ENTITY;
        this._prompt = hud?.gameOverPrompt ?? NULL_ENTITY;
        this._toasts = hud?.toasts ?? NULL_ENTITY;
        this._shown = undefined;
    }

    public show(world: World, frame: HudFrame, values: HudValues, promptLines: readonly string[]): void {
        const nodes = world.entityManager.getComponent<SwarmGameOverTexts>(this._root, SwarmGameOverTexts);
        if (nodes === undefined) return;
        const config = frame.swarmConfig.hud, banner = config.gameOver, content = this.fittedContent(world, frame, nodes, values, promptLines);
        paintLabel(world, nodes.title, banner.color);
        writeUiText(world, nodes.title, formatHudLines(banner.lines, values).join(LINE_SEPARATOR));
        writeUiText(world, nodes.score, formatHudLines(banner.scoreLines, values).join(LINE_SEPARATOR));
        showTable(world, nodes.facts, content.facts);
        showOptionalLines(world, nodes.augments, content.augments);
        showOptionalLines(world, nodes.scoresHeading, content.scores.heading);
        showTable(world, nodes.scores, scoreColumns(config.colors, content.scores.columns));
        showOptionalLines(world, nodes.online, [content.online.lineText]);
        writeUiText(world, nodes.nameButton, content.online.nameButtonText);
        showNode(world, nodes.nameButton, content.online.needsName);
        showOptionalLines(world, nodes.nextUnlock, content.nextUnlock);
        writeUiText(world, this._prompt, promptLines.join(LINE_SEPARATOR));
        const layout = world.entityManager.getComponent<UiLayout>(this._root, UiLayout), gap = content.layout.gapRows, sides = this.sidePaddingIn(world);
        if (layout === undefined || (layout.gap === gap && layout.paddingLeft === sides)) return;
        layout.gap = gap;
        layout.paddingTop = gap;
        layout.paddingBottom = gap;
        layout.paddingLeft = sides;
        layout.paddingRight = sides;
    }

    public setShown(world: World, shown: boolean): void {
        if (this._root === NULL_ENTITY || shown === this._shown) return;
        this._shown = shown;
        showNode(world, this._root, shown);
        this.moveTo(world, this._root, drawsInCells(world) ? CENTRED : PANEL_ROWS_ABOVE_CENTRE);
        this.moveTo(world, this._toasts, shown ? TOAST_ROWS_UNDER_PANEL : TOAST_ROWS_OVER_FOOTER);
    }

    public raisedPanelRows(world: World): number {
        const root = uiRootOf(world, this._root);
        return uiSpaceOf(world, root).rows + uncoveredRowsAbove(world, root) * TOP_AND_BOTTOM - ROWS_LOST_TO_RAISING;
    }

    private moveTo(world: World, node: Entity, rows: number): void {
        const offset = world.entityManager.getComponent<UiOffset>(node, UiOffset);
        if (offset !== undefined) offset.y = rows;
    }

    private sidePaddingIn(world: World): number {
        return uprightFitOf(world, this._root) === undefined ? SIDE_PADDING : UPRIGHT_SIDE_PADDING;
    }

    private contentColumns(world: World, columns: number): ContentColumns {
        const upright = uprightFitOf(world, this._root), sides = BORDER_COLUMNS + this.sidePaddingIn(world) * BOTH_SIDES;
        if (upright === undefined) return {augments: columns - sides, nextUnlock: UNLIMITED};
        const fitting = Math.min(columns, upright.columns) - sides;
        return {augments: fitting, nextUnlock: fitting};
    }

    private fittedContent(world: World, frame: HudFrame, nodes: SwarmGameOverTexts, values: HudValues, promptLines: readonly string[]): GameOverContent {
        const banner = frame.swarmConfig.hud.gameOver, inCells = drawsInCells(world);
        const fit = world.entityManager.getComponent<SwarmUiFit>(this._root, SwarmUiFit), scale = inCells || fit === undefined ? UNSCALED : fittedScale(fitLimitsOf(world, this._root, fit), frame);
        const rows = (frame.rows - (inCells ? banner.clearHudRows * TOP_AND_BOTTOM : NO_ROWS)) / scale, columns = this.contentColumns(world, frame.columns / scale);
        const buttonRows = inCells ? UNSCALED : BUTTON_ROWS;
        const headingRows = ownScaleOf(world, nodes.title) + ownScaleOf(world, nodes.score) + buttonRows + promptLines.length;
        const raisedRows = inCells ? UNLIMITED : this.raisedPanelRows(world) / drawnScaleWithin(world, scale, enclosingScaleOf(world, this._root));
        let content!: GameOverContent;
        for (const layout of banner.layouts) {
            if (inCells && !Number.isInteger(layout.gapRows)) continue;
            content = gameOverContent(world, frame, layout, values, columns);
            const roomRows = this.showsOnline(content) && !inCells ? rows - ROWS_LOST_TO_RAISING / scale : Math.min(rows, raisedRows);
            if (headingRows + this.contentRows(content, buttonRows) <= roomRows) return content;
        }
        return content;
    }

    private showsOnline({online}: GameOverContent): boolean {
        return online.needsName || online.lineText !== NO_TEXT;
    }

    private contentRows({layout, facts, augments, scores, online, nextUnlock}: GameOverContent, buttonRows: number): number {
        const blocks = [rowCount(facts.map(fact => fact.lines)), augments.length, scores.heading.length, rowCount(scores.columns), online.lineText === NO_TEXT ? NO_ROWS : ONE_ROW, online.needsName ? buttonRows : NO_ROWS, nextUnlock.length].filter(rows => rows > NO_ROWS);
        const gaps = FIXED_BLOCKS + blocks.length - 1 + TOP_AND_BOTTOM;
        return BORDER_ROWS + gaps * layout.gapRows + blocks.reduce((total, rows) => total + rows, NO_ROWS);
    }
}

import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import type {InputAction} from "@jsengine/engine/input";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {liveWorldsOf} from "../live/liveWorlds";
import {numberTypedByTouch} from "../live/typingByTouch";
import {readerLookOf} from "../look/readerLook";
import {ReaderActionSystem} from "../navigation/actionSystem";
import {readerOf} from "../shell/reader";
import {ReaderSystem} from "../shell/readerSystem";
import {projectInputActionsOf} from "../../generated/inputActions";
import type {ProjectInputActions} from "../../generated/inputActions";
import {mostScroll, rectOf, rowsToType, scrollOf, scrollTo} from "./pagePosition";
import {SmoothScroll} from "./smoothScroll";

const LINE_STEP_ROWS = 2;
const ROWS_KEPT_BETWEEN_SCREENS = 2;
const GLIDE_ROWS_PER_SECOND = 45;
const PAGE_START = 0;
const SCROLL_TOLERANCE_ROWS = 0.001;

export class ReaderScrollSystem extends ReaderSystem {
    private readonly _smooth = new SmoothScroll();
    private _actions: ProjectInputActions | undefined;
    private _scroller: Entity | undefined;
    private _written = PAGE_START;
    private _typed: Entity | undefined;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ReaderActionSystem];
    }

    onUpdate(): void {
        const {world} = this, reader = readerOf(world), {shown, panel} = reader;
        const scroll = shown === undefined ? undefined : scrollOf(world, shown.scroller);
        if (shown === undefined || scroll === undefined) return;
        const isInterrupted = shown.scroller !== this._scroller || Math.abs(scroll.scrollY - this._written) > SCROLL_TOLERANCE_ROWS;
        if (isInterrupted) this._smooth.stop();
        this._scroller = shown.scroller;
        const {deltaTimeMs} = world.time, input = world.resources.get(Input), actions = this._actions ??= projectInputActionsOf(world);
        if (panel === "none") this.takeKeys(input, actions, shown.scroller, scroll.scrollY, rectOf(world, shown.scroller)?.height ?? shown.layout.page.height);
        const typed = numberTypedByTouch(world, shown);
        if (typed !== undefined && typed !== this._typed) reader.wantedRows = rowsToType(world, shown.scroller, typed) ?? reader.wantedRows;
        this._typed = typed;
        if (reader.wantedRows !== undefined) this.moveTo(shown.scroller, scroll.scrollY, reader.wantedRows);
        reader.wantedRows = undefined;
        const glide = panel === "none" && liveWorldsOf(world).withKeys === undefined ? input.actionValue(actions.glideDown) - input.actionValue(actions.glideUp) : 0;
        if (glide !== 0) {
            this._smooth.stop();
            scrollTo(world, shown.scroller, scroll.scrollY + glide * GLIDE_ROWS_PER_SECOND * deltaTimeMs / MS_PER_SECOND);
        } else if (this._smooth.isMoving) {
            scrollTo(world, shown.scroller, this._smooth.advance(deltaTimeMs));
        }
        this._written = scroll.scrollY;
    }

    private takeKeys(input: Input, actions: ProjectInputActions, scroller: Entity, scrolled: number, viewRows: number): void {
        const screenRows = Math.max(1, viewRows - ROWS_KEPT_BETWEEN_SCREENS);
        const hasKeys = liveWorldsOf(this.world).withKeys !== undefined;
        for (const event of input.events) {
            const isKey = event.type === "keyDown" && !input.keyboardClaimed && !event.ctrl && !event.alt && !event.meta;
            if (!isKey && !(event.type === "gamepadButton" && event.pressed && !hasKeys)) continue;
            const is = (action: InputAction): boolean => input.isActionEvent(event, action);
            const from = this._smooth.isMoving ? this._smooth.target : scrolled;
            if (is(actions.lineDown)) this.moveTo(scroller, scrolled, from + LINE_STEP_ROWS);
            else if (is(actions.lineUp)) this.moveTo(scroller, scrolled, from - LINE_STEP_ROWS);
            else if (is(actions.screenUp)) this.moveTo(scroller, scrolled, from - screenRows);
            else if (is(actions.screenDown)) this.moveTo(scroller, scrolled, from + screenRows);
            else if (is(actions.pageStart)) this.moveTo(scroller, scrolled, PAGE_START);
            else if (is(actions.pageEnd)) this.moveTo(scroller, scrolled, Number.POSITIVE_INFINITY);
        }
    }

    private moveTo(scroller: Entity, from: number, rows: number): void {
        const to = Math.max(PAGE_START, Math.min(rows, mostScroll(this.world, scroller)));
        if (to === from) return;
        if (readerLookOf(this.world).movesLess) scrollTo(this.world, scroller, to);
        else this._smooth.start(from, to);
    }
}

import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {UiFocus, UiOffset, UiSize, UiText} from "@jsengine/engine/ui";
import {paletteOf} from "../look/readerLook";
import {screenRectOf} from "../look/screenRect";
import {uiNodesOf} from "../look/uiNodes";
import {writeInto} from "../look/writeInto";
import type {BuiltBlock} from "../page/pageBuilder";
import {scrollOf} from "../page/pagePosition";
import {readerOf} from "../shell/reader";
import type {ShownPage} from "../shell/reader";
import {ReaderSystem} from "../shell/readerSystem";
import {SCROLLBAR_COLUMNS} from "../shell/shellLayout";
import {setShown} from "../shell/shellSize";
import type {LiveWorld} from "./liveWorld";
import {liveWorldsOf} from "./liveWorlds";
import {PageGround} from "./pageGround";
import type {GroundLook, SolidPlace} from "./pageGround";
import {PageRun} from "./pageRun";
import {GO_ON, pageSurfaceRowOf, PAUSE} from "./pageWorldPlace";
import type {SceneRun} from "./sceneRun";
import {stripRowsOf} from "./strip";
import {numberTypedByTouch} from "./typingByTouch";
import {ReaderWordSystem} from "./wordSystem";
import type {StripNodes, WorldPlace} from "./worldPlace";

const FRAMES_BETWEEN_LOOKS_AT_THE_TEXT = 6;
const FRAMES_TO_DRAW_STILL = 6;
const PAGE_UNIT_ROWS = 0.3;
const STRIP_UNIT_ROWS = 0.2;
const STRIP_FIELD_UNITS = 260;
const STRIP_FIELD_VIEWS = 1.4;
const BOX_UNITS_DOWN = 48;
const NO_UNITS = 0;
const NO_ROWS = 0;
const NOTHING_SENT = -1;
const NOTHING_SHOWN = -Infinity;

export class ReaderPageWorldSystem extends ReaderSystem {
    private _run: SceneRun | undefined;
    private _place: WorldPlace | undefined;
    private _ground: PageGround | undefined;
    private _marbleRun: PageRun | undefined;
    private _framesToLook = 0;
    private _stillFrames = 0;
    private _seenRevision = 0;
    private _sentAtFrame = NOTHING_SENT;
    private _sentTop = 0;
    private _shownTop = NOTHING_SHOWN;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ReaderWordSystem];
    }

    onUpdate(): void {
        const {shown} = readerOf(this.world), live = liveWorldsOf(this.world).worlds.find(({belongsToPage}) => belongsToPage), place = live?.place;
        if (shown === undefined || live === undefined || place === undefined || !shown.built.worlds.includes(place)) return;
        this.showControls(shown, live, place);
        const {run} = live;
        if (run !== this._run) this.beginRun(run);
        if (place !== this._place) this.beginPlace(place);
        if (run === undefined || !run.main.isRunning || live.isFolded && place.form === "strip") return;
        const topRows = place.form === "page" ? scrollOf(this.world, shown.scroller)?.scrollY ?? 0 : 0;
        if (this._sentAtFrame !== NOTHING_SENT && run.main.hosted.frames.frameNumber > this._sentAtFrame) this.moveTo(place, this._sentTop);
        const standsStill = live.isPaused && run.isLive && place.form !== "box";
        if (standsStill && !this.hasNews(topRows, live.valueRevision)) return;
        if (Math.abs(topRows - this._shownTop) >= shown.layout.page.height) this.moveTo(place, topRows);
        this.send(shown, place, run, topRows);
        if (standsStill) run.drawStill();
    }

    private showControls({scroller, layout: {page}, built}: ShownPage, live: LiveWorld, {controls}: WorldPlace): void {
        if (controls === undefined) return;
        const {world} = this, {pause, strip} = controls;
        writeInto(world, pause.label, UiText, {text: live.isPaused ? GO_ON : PAUSE});
        if (strip === undefined) return;
        const isInTheWay = numberTypedByTouch(world, {built}) !== undefined;
        setShown(world, strip.body, !isInTheWay && !live.isFolded);
        setShown(world, strip.bar, !isInTheWay && live.isFolded);
        writeInto(world, scroller, UiSize, {height: page.height - (isInTheWay ? NO_ROWS : stripRowsOf(live))});
        this.passFocus(strip, live.isFolded);
    }

    private passFocus({fold, unfold}: StripNodes, isFolded: boolean): void {
        const focus = this.world.resources.getOrCreate(UiFocus), [left, entered] = isFolded ? [fold, unfold] : [unfold, fold];
        if (focus.focused === left) focus.focus(entered, focus.focusVisible);
    }

    private hasNews(topRows: number, revision: number): boolean {
        if (topRows !== this._sentTop || revision !== this._seenRevision) this._stillFrames = FRAMES_TO_DRAW_STILL;
        this._seenRevision = revision;
        return this._stillFrames-- > 0;
    }

    private moveTo({form, surface}: WorldPlace, topRows: number): void {
        this._shownTop = topRows;
        if (form === "page") writeInto(this.world, surface, UiOffset, {y: topRows + pageSurfaceRowOf({nodes: uiNodesOf(this.world)})});
    }

    private beginRun(run: SceneRun | undefined): void {
        this._run = run;
        this._ground = run === undefined ? undefined : new PageGround(run.main);
        this._marbleRun = undefined;
        this.lookAnew();
    }

    private beginPlace(place: WorldPlace): void {
        this._place = place;
        this.lookAnew();
    }

    private lookAnew(): void {
        this._framesToLook = 0;
        this._stillFrames = FRAMES_TO_DRAW_STILL;
        this._sentAtFrame = NOTHING_SENT;
        this._shownTop = NOTHING_SHOWN;
    }

    private send(shown: ShownPage, place: WorldPlace, run: SceneRun, topRows: number): void {
        if (this._marbleRun === undefined && PageRun.isIn(run.main)) this._marbleRun = new PageRun(this.world, run.main);
        if (this._marbleRun !== undefined) {
            this._marbleRun.show(shown, place, topRows);
            this._sentAtFrame = run.main.hosted.frames.frameNumber;
            this._sentTop = topRows;
            return;
        }
        if (!this._ground!.lookAt(this.lookOf(shown, place, topRows))) return;
        this._sentAtFrame = run.main.hosted.frames.frameNumber;
        this._sentTop = topRows;
        if (this._framesToLook-- > 0 && this._stillFrames < FRAMES_TO_DRAW_STILL - 1) return;
        this._framesToLook = FRAMES_BETWEEN_LOOKS_AT_THE_TEXT;
        this._ground!.setSolids(this.solidsIn(shown, place));
    }

    private lookOf({layout: {page}, widest}: ShownPage, {form, size}: WorldPlace, topRows: number): GroundLook {
        const placed = {picture: size, topRows, isOpen: false, colour: undefined, quiet: undefined, fieldUnits: NO_UNITS};
        if (form === "page") return {...placed, view: {columns: page.width - SCROLLBAR_COLUMNS, rows: page.height}, unitRows: PAGE_UNIT_ROWS, isOpen: true, colour: paletteOf(this.world).page, quiet: widest};
        if (form === "box") return {...placed, view: size, unitRows: size.rows / BOX_UNITS_DOWN};
        const unitsAcross = this._ground!.unitsIn(size.columns);
        return {...placed, view: size, unitRows: STRIP_UNIT_ROWS, fieldUnits: Math.max(STRIP_FIELD_UNITS, unitsAcross * STRIP_FIELD_VIEWS)};
    }

    private solidsIn(shown: ShownPage, {form, controls, reset}: WorldPlace): readonly SolidPlace[] {
        if (controls === undefined) return [];
        const down = form === "page" ? this.rectOf(shown.controls).y - this.rectOf(shown.article).y : 0, {pause, strip} = controls;
        const buttons = [pause.entity, reset, ...strip === undefined ? [] : [strip.fold]].map(button => {
            const {x, y} = this.entityManager.getComponent<UiOffset>(button, UiOffset)!, {width, height} = this.entityManager.getComponent<UiSize>(button, UiSize)!;
            return {x, y: y + down, columns: width, rows: height};
        });
        return form === "page" ? [...this.solidsOf(shown), ...this.menuButtonOver(shown), ...buttons] : buttons;
    }

    private menuButtonOver({article, layout: {kind, sideMenu}}: ShownPage): readonly SolidPlace[] {
        if (kind !== "wide" || sideMenu === "shown") return [];
        const {x, y, width, height} = this.rectOf(this.shell.menuShow), page = this.rectOf(article);
        return [{x: x - page.x, y: y - page.y, columns: width, rows: height}];
    }

    private solidsOf({article, built: {blocks}, layout: {text}}: ShownPage): readonly SolidPlace[] {
        const top = screenRectOf(this.world, article), places: SolidPlace[] = [];
        for (const block of blocks) this.addSolids(places, block, top.x, top.y);
        const last = places.at(-1), end = last === undefined ? 0 : last.y + last.rows;
        places.push({x: text.left, y: end, columns: text.columns, rows: Math.max(1, top.height - end)});
        return places;
    }

    private addSolids(places: SolidPlace[], {entity, solid, gapRows}: BuiltBlock, left: number, top: number): void {
        if (solid.kind === "box") {
            const {y, height} = this.rectOf(entity);
            places.push({x: solid.left, y: y - top + gapRows, columns: solid.columns, rows: height - gapRows});
            return;
        }
        for (const text of solid.texts) {
            const {x, y} = this.rectOf(text.entity);
            for (const line of text.filledLines) if (line.columns > 0) places.push({x: x - left, y: y - top + line.top, columns: line.columns, rows: line.rows});
        }
    }

    private rectOf(entity: Entity): ReturnType<typeof screenRectOf> {
        return screenRectOf(this.world, entity);
    }
}

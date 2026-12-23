import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {UiOffset, UiText} from "@jsengine/engine/ui";
import {paletteOf} from "../look/readerLook";
import {screenRectOf} from "../look/screenRect";
import {writeInto} from "../look/writeInto";
import type {BuiltBlock} from "../page/pageBuilder";
import {scrollOf} from "../page/pagePosition";
import {readerOf} from "../shell/reader";
import type {ShownPage} from "../shell/reader";
import {ReaderSystem} from "../shell/readerSystem";
import type {LiveWorld} from "./liveWorld";
import {liveWorldsOf} from "./liveWorlds";
import {PageGround} from "./pageGround";
import type {SolidPlace} from "./pageGround";
import {GO_ON, PAUSE} from "./pageWorldPlace";
import type {PageWorldPlace} from "./pageWorldPlace";
import type {SceneRun} from "./sceneRun";
import {ReaderWordSystem} from "./wordSystem";

const FRAMES_BETWEEN_LOOKS_AT_THE_TEXT = 6;
const UNIT_ROWS = {wide: 0.3, tablet: 0.3, phone: 0.2} as const;
const NOTHING_SENT = -1;
const NOTHING_SHOWN = -Infinity;

export class ReaderPageWorldSystem extends ReaderSystem {
    private _run: SceneRun | undefined;
    private _ground: PageGround | undefined;
    private _framesToLook = 0;
    private _sentAtFrame = NOTHING_SENT;
    private _sentTop = 0;
    private _shownTop = NOTHING_SHOWN;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ReaderWordSystem];
    }

    onUpdate(): void {
        const {shown} = readerOf(this.world), live = liveWorldsOf(this.world).worlds.find(({isWholePage}) => isWholePage), place = shown?.built.pageWorld;
        if (shown === undefined || live === undefined || place === undefined || live.place?.surface !== place.surface) return;
        writeInto(this.world, place.pause.label, UiText, {text: live.isPaused ? GO_ON : PAUSE});
        const {run} = live;
        if (run !== this._run) this.begin(run);
        if (run === undefined || !run.main.isRunning) return;
        const {frameNumber} = run.main.hosted.frames, topRows = scrollOf(this.world, shown.scroller)?.scrollY ?? 0;
        if (this._sentAtFrame !== NOTHING_SENT && frameNumber > this._sentAtFrame) this.moveTo(place, this._sentTop);
        if (live.isPaused && run.isLive) return;
        if (Math.abs(topRows - this._shownTop) >= shown.layout.page.height) this.moveTo(place, topRows);
        this.send(shown, live, run, topRows);
    }

    private moveTo({surface, surfaceRow}: PageWorldPlace, topRows: number): void {
        this._shownTop = topRows;
        writeInto(this.world, surface, UiOffset, {y: topRows + surfaceRow});
    }

    private begin(run: SceneRun | undefined): void {
        this._run = run;
        this._ground = run === undefined ? undefined : new PageGround(run.main);
        this._framesToLook = 0;
        this._sentAtFrame = NOTHING_SENT;
        this._shownTop = NOTHING_SHOWN;
    }

    private send(shown: ShownPage, live: LiveWorld, run: SceneRun, topRows: number): void {
        const {layout: {kind, page}} = shown;
        const isPlaced = this._ground!.lookAt({view: {columns: page.width, rows: page.height}, picture: live.place!.size, topRows, unitRows: UNIT_ROWS[kind], colour: paletteOf(this.world).page});
        if (!isPlaced) return;
        this._sentAtFrame = run.main.hosted.frames.frameNumber;
        this._sentTop = topRows;
        if (this._framesToLook-- > 0) return;
        this._framesToLook = FRAMES_BETWEEN_LOOKS_AT_THE_TEXT;
        this._ground!.setSolids(this.solidsOf(shown));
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

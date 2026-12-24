import type {World} from "@jsengine/engine/core";
import {HALF} from "@jsengine/engine/math";
import {UiLines} from "@jsengine/engine/ui/lines";
import {drawsShapes} from "../look/readerMetrics";
import {paletteOf} from "../look/readerLook";
import type {NodeSize} from "../look/uiNodes";
import {EntityOutlines, Outline} from "./entityOutlines";
import type {LiveWorld} from "./liveWorld";
import {MarkSheet} from "./markSheet";
import type {MarkBox, MarkStyle} from "./markSheet";
import {ENABLED_ENTITIES} from "./sceneView";
import type {SceneView} from "./sceneView";
import type {MarkedWord} from "./liveWorlds";

const MOST_FRAMES = 100;
const PADDING_COLUMNS = 0.2;
const PADDING_ROWS = 0.1;
const DRAWN_FRAME: MarkStyle = {shape: "frame", ink: "marked", thickness: 2, shadeThickness: 4};
const WRITTEN_FRAME: MarkStyle = {shape: "underline", ink: "marked", thickness: 1, shadeThickness: 0};

export class WorldFrames {
    private readonly _sheets = new Map<LiveWorld, MarkSheet>();
    private readonly _outlines = new WeakMap<SceneView, EntityOutlines>();
    private readonly _outline = new Outline();
    private _marks: number | undefined;

    public constructor(private readonly world: World) {
    }

    public draw(worlds: readonly LiveWorld[], marked: MarkedWord): void {
        for (const [live, sheet] of this._sheets) {
            if (live === worlds[marked.world]) continue;
            this.write(live, sheet);
            this._sheets.delete(live);
        }
        const live = worlds[marked.world];
        if (live === undefined) return;
        let sheet = this._sheets.get(live);
        if (sheet === undefined || live.place?.marks !== this._marks) this._sheets.set(live, sheet = new MarkSheet());
        this._marks = live.place?.marks;
        if (live.run?.isLive === true && live.place !== undefined) this.frame(live.run.main, marked.word, live.place.size, sheet);
        this.write(live, sheet);
    }

    private frame(view: SceneView, word: string, size: NodeSize, sheet: MarkSheet): void {
        const {screenUnits} = view, isDrawn = drawsShapes(this.world);
        if (screenUnits === undefined) return;
        let outlines = this._outlines.get(view);
        if (outlines === undefined) this._outlines.set(view, outlines = new EntityOutlines(view.child));
        outlines.lookFrom({x: screenUnits.width, y: screenUnits.height});
        let framed = 0;
        for (const entity of view.entitiesWith(word, ENABLED_ENTITIES)) {
            if (framed === MOST_FRAMES) return;
            if (!outlines.read(entity, this._outline)) continue;
            sheet.add(this.boxIn(size, isDrawn), isDrawn ? DRAWN_FRAME : WRITTEN_FRAME);
            framed++;
        }
    }

    private boxIn({columns, rows}: NodeSize, isDrawn: boolean): MarkBox {
        const {left, top, right, bottom} = this._outline, inset = isDrawn ? 0 : HALF;
        const box = {left: left * columns, top: top * rows, right: right * columns, bottom: bottom * rows};
        const around = isDrawn
            ? {left: box.left - PADDING_COLUMNS, top: box.top - PADDING_ROWS, right: box.right + PADDING_COLUMNS, bottom: box.bottom + PADDING_ROWS}
            : {left: Math.floor(box.left) - HALF, top: Math.floor(box.top) - HALF, right: Math.ceil(box.right) + HALF, bottom: Math.ceil(box.bottom) + HALF};
        return {left: Math.max(inset, around.left), top: Math.max(inset, around.top), right: Math.min(columns - inset, around.right), bottom: Math.min(rows - inset, around.bottom)};
    }

    private write({place}: LiveWorld, sheet: MarkSheet): void {
        const {entityManager} = this.world;
        if (place !== undefined && entityManager.exists(place.marks)) sheet.drawInto(entityManager.getComponent<UiLines>(place.marks, UiLines)!, paletteOf(this.world));
    }
}

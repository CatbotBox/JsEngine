import type {PixelFrame} from "../../../src/backends/pixels";
import type {Component, ComponentCtor, Entity, World} from "../../../src/engine/core";
import {Key, NO_MODIFIERS, PointerButton, PointerKind} from "../../../src/engine/input";
import {UiTreeIndex} from "../../../src/engine/ui";
import {UiLines} from "../../../src/engine/ui/lines";
import {InlineText} from "../../../docs/scripts/flow/inlineText";
import {WorldButton} from "../../../docs/scripts/live/components";
import type {WorldAction} from "../../../docs/scripts/live/components";
import type {LiveKey} from "../../../docs/scripts/live/liveKey";
import type {LiveWorld} from "../../../docs/scripts/live/liveWorld";
import {liveWorldsOf} from "../../../docs/scripts/live/liveWorlds";
import type {LiveWorlds} from "../../../docs/scripts/live/liveWorlds";
import {ENABLED_ENTITIES} from "../../../docs/scripts/live/sceneView";
import type {SceneView} from "../../../docs/scripts/live/sceneView";
import {drawsShapes} from "../../../docs/scripts/look/readerMetrics";
import {screenRectOf} from "../../../docs/scripts/look/screenRect";
import {NO_HEADING} from "../../../docs/scripts/navigation/readerHistory";
import {rowsToSee} from "../../../docs/scripts/page/pagePosition";
import {liveNameText} from "../../../docs/scripts/text/exampleMarker";
import type {PixelExampleRun} from "../exampleRun";
import type {ReaderRun} from "./readerRun";

export interface ScreenPoint {
    readonly x: number;
    readonly y: number;
}

export interface ScreenBox {
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
}

export interface ScreenLength {
    readonly width: number;
    readonly height: number;
}

const MOST_TICKS_TO_WAIT = 600;
const DRAG_STEPS = 4;
const TICKS_TO_ANSWER = 3;
const NUMBERS_PER_LINE = 4;
const LINES_PER_FRAME = 4;
const LINES_PER_UNDERLINE = 1;
const RGBA_BYTES = 4;
const RED_SHIFT = 16;
const GREEN_SHIFT = 8;

export class WorldRun {
    public constructor(public readonly reading: ReaderRun) {
    }

    public get live(): LiveWorlds {
        return liveWorldsOf(this.reading.world);
    }

    public world(index: number): LiveWorld {
        return this.live.worlds[index];
    }

    public view(index: number): SceneView {
        return this.world(index).run!.main;
    }

    public child(index: number): World {
        return this.view(index).child;
    }

    public async run(ticks: number): Promise<void> {
        for (let tick = 0; tick < ticks; tick++) {
            this.reading.run.runTicks(1);
            await new Promise(resolve => setTimeout(resolve, 0));
        }
    }

    public async until(what: string, isReached: () => boolean): Promise<void> {
        for (let tick = 0; tick < MOST_TICKS_TO_WAIT && !isReached(); tick++) await this.run(1);
        if (!isReached()) throw new Error(`waited in vain: ${what}`);
    }

    public open(address: string): void {
        this.reading.reader.open({address, heading: NO_HEADING});
    }

    public resize({width, height}: ScreenLength): void {
        this.pixelRun.presenter.resize(width, height);
    }

    public async seeWorld(index: number): Promise<void> {
        await this.until("the page", () => this.live.worlds.length > index);
        await this.see(this.world(index).place!.surface);
        await this.until(`world ${index} runs`, () => this.world(index).run?.isLive === true);
        await this.run(TICKS_TO_ANSWER);
    }

    public async see(entity: Entity): Promise<void> {
        const {reader, shown, world} = this.reading;
        reader.wantedRows = rowsToSee(world, shown.scroller, screenRectOf(world, entity) as Parameters<typeof rowsToSee>[2]);
        await this.run(DRAG_STEPS * TICKS_TO_ANSWER);
    }

    public keys(name: string): readonly LiveKey[] {
        return [...this.reading.shown.built.keys.values()].filter(({role}) => role.kind === "press" ? role.action === name : liveNameText(role.value.name) === name);
    }

    public valuesOf(index: number, component: string, field: string): readonly unknown[] {
        const view = this.view(index), ctor = view.registry!.byName(component)!.ctor as ComponentCtor<Component>;
        return view.entitiesWith(component, ENABLED_ENTITIES).map(entity => (view.child.entityManager.getComponent(entity, ctor) as unknown as Readonly<Record<string, unknown>>)[field]);
    }

    public count(index: number, component: string): number {
        return this.view(index).entitiesWith(component, ENABLED_ENTITIES).length;
    }

    public buttonOf(world: number, action: WorldAction, subject = ""): Entity | undefined {
        return this.reading.shownWith(WorldButton).find(entity => {
            const button = this.reading.component(entity, WorldButton);
            return button.world === world && button.action === action && button.subject === subject;
        });
    }

    public async pressButton(world: number, action: WorldAction, subject = ""): Promise<void> {
        const button = this.buttonOf(world, action, subject);
        if (button === undefined) throw new Error(`no button ${action} ${subject} is shown`);
        await this.see(button);
        this.reading.click(button);
        await this.run(TICKS_TO_ANSWER);
    }

    public words(name: string): readonly Entity[] {
        return this.reading.shownWith(InlineText).filter(entity => this.reading.component(entity, InlineText).word === name);
    }

    public async hover(at: ScreenPoint): Promise<void> {
        this.reading.run.input.enqueue({type: "pointerMove", ...at, ...NO_MODIFIERS});
        await this.run(TICKS_TO_ANSWER);
    }

    public async drag(from: ScreenPoint, to: ScreenPoint, pointerKind?: PointerKind): Promise<void> {
        const {input} = this.reading.run, pointer = {button: PointerButton.Left, pointerKind, ...NO_MODIFIERS};
        if (pointerKind !== PointerKind.Touch) input.enqueue({type: "pointerMove", ...from, ...pointer});
        input.enqueue({type: "pointerDown", ...from, ...pointer});
        await this.run(1);
        for (let step = 1; step <= DRAG_STEPS; step++) {
            input.enqueue({type: "pointerMove", x: from.x + (to.x - from.x) * step / DRAG_STEPS, y: from.y + (to.y - from.y) * step / DRAG_STEPS, ...pointer});
            await this.run(1);
        }
        input.enqueue({type: "pointerUp", ...to, ...pointer});
        await this.run(TICKS_TO_ANSWER);
    }

    public async clickIn(index: number, across: number, down: number): Promise<void> {
        const {world} = this.reading, {x, y, width, height} = screenRectOf(world, this.world(index).place!.surface), scale = world.resources.get(UiTreeIndex).rootScales[0];
        const at = {x: (x + width * across) * scale, y: (y + height * down) * scale};
        await this.drag(at, at);
    }

    public async slide(entity: Entity, columns: number, pointerKind?: PointerKind): Promise<void> {
        const from = this.reading.middleOf(entity), scale = this.reading.world.resources.get(UiTreeIndex).rootScales[0];
        await this.drag(from, {x: from.x + columns * scale, y: from.y}, pointerKind);
    }

    public async swipeUp(entity: Entity, rows: number): Promise<void> {
        const from = this.reading.middleOf(entity), scale = this.reading.world.resources.get(UiTreeIndex).rootScales[0];
        await this.drag(from, {x: from.x, y: from.y - rows * scale}, PointerKind.Touch);
    }

    public async hold(key: Key, ticks: number): Promise<void> {
        const {input} = this.reading.run;
        input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
        await this.run(ticks);
        input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
        await this.run(1);
    }

    public async press(key: Key): Promise<void> {
        this.reading.press(key);
        await this.run(TICKS_TO_ANSWER);
    }

    public framesIn(index: number): readonly ScreenBox[] {
        const {reading} = this, marks = this.world(index).place!.marks, {count, points} = reading.component(marks, UiLines), place = screenRectOf(reading.world, marks);
        const linesPerFrame = drawsShapes(reading.world) ? LINES_PER_FRAME : LINES_PER_UNDERLINE, boxes = new Map<string, ScreenBox>();
        for (let line = 0; line < count; line += linesPerFrame) {
            const [left, bottom, right] = points.slice(line * NUMBERS_PER_LINE), top = linesPerFrame === LINES_PER_FRAME ? points[(line + 1) * NUMBERS_PER_LINE + 1] : bottom;
            boxes.set([left, top, right, bottom].join(" "), {left: place.x + left, top: place.y + top, right: place.x + right, bottom: place.y + bottom});
        }
        return [...boxes.values()];
    }

    public inPixels({left, top, right, bottom}: ScreenBox): ScreenBox {
        const {widthPx, heightPx} = this.frame, {size} = this.reading.shown.layout, x = widthPx / size.columns, y = heightPx / size.rows;
        return {left: left * x, top: top * y, right: right * x, bottom: bottom * y};
    }

    public boxOf(entity: Entity): ScreenBox {
        const {x, y, width, height} = screenRectOf(this.reading.world, entity);
        return this.inPixels({left: x, top: y, right: x + width, bottom: y + height});
    }

    public colourAt(x: number, y: number): number {
        const {rgba, widthPx} = this.frame, at = (Math.floor(y) * widthPx + Math.floor(x)) * RGBA_BYTES;
        return rgba[at] << RED_SHIFT | rgba[at + 1] << GREEN_SHIFT | rgba[at + 2];
    }

    public get frames(): readonly PixelFrame[] {
        return this.pixelRun.presenter.frames;
    }

    public get frame(): PixelFrame {
        return this.pixelRun.presenter.lastFrame!;
    }

    private get pixelRun(): PixelExampleRun {
        return this.reading.run as PixelExampleRun;
    }
}

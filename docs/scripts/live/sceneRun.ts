import type {Entity, World} from "@jsengine/engine/core";
import {hostedProjectWorld, HostedWorldClock} from "@jsengine/engine/hostedWorlds";
import type {InputEvent} from "@jsengine/engine/input";
import {DevicePixelRatio} from "@jsengine/engine/rendering";
import {destroyWithDescendants, Parent, setParent} from "@jsengine/engine/translation";
import {UiDisplaySettings, UiLayout, UiOffset, UiSize} from "@jsengine/engine/ui";
import {drawsShapes} from "../look/readerMetrics";
import {AT_START, fixedSize} from "../look/uiNodes";
import type {NodeSize} from "../look/uiNodes";
import {writeInto} from "../look/writeInto";
import type {ExampleDrawing} from "../text/exampleMarker";
import type {BandEdges} from "./bandEdges";
import {sceneDrawingsOf} from "./drawings";
import type {FrameTime} from "./frameTime";
import type {LiveValue} from "./liveValue";
import {SceneInput} from "./sceneInput";
import {SceneView} from "./sceneView";

type RunPhase = "loading" | "settling" | "waitingForPicture" | "live" | "stopped";

export interface ScenePlan {
    readonly project: string;
    readonly startScene: string | undefined;
    readonly drawings: readonly ExampleDrawing[];
}

export interface RunConditions {
    readonly isSeen: boolean;
    readonly isHeld: boolean;
}

const SETTLE_TICKS = 3;
const FIRST = 0;
const NO_TIME_MS = 0;
const LEAST_TEXT_ROW_PX = 18;
const UNSCALED = 1;

export class SceneRun {
    public readonly layer: Entity;
    public readonly input: SceneInput;
    private readonly _bands: readonly Entity[];
    private readonly _views: readonly SceneView[];
    private readonly _clock: HostedWorldClock;
    private readonly _drawnTextScales = new Map<SceneView, number>();
    private _phase: RunPhase = "loading";
    private _ticksToSettle = SETTLE_TICKS;
    private _writingMs = NO_TIME_MS;

    public constructor(private readonly world: World, place: Entity, {project, startScene, drawings}: ScenePlan, private _size: NodeSize, time: FrameTime) {
        const {entityManager} = world, {columns, rows} = _size;
        this._clock = new HostedWorldClock(time.now);
        this._clock.pause();
        this.layer = entityManager.createEntity("scene run", [new Parent(place, FIRST), Object.assign(new UiOffset(), AT_START), fixedSize(columns, rows), new UiLayout()]);
        const planned = sceneDrawingsOf(world, project, startScene, drawings);
        this._bands = planned.map(() => entityManager.createEntity("scene band", [new Parent(this.layer), Object.assign(new UiOffset(), AT_START), Object.assign(new UiLayout(), {clip: true}), fixedSize(columns, rows)]));
        this._views = planned.map(({backends, drawnBy, letterShape, leastCells, pixelSize}, index) => new SceneView(world, this._bands[index], {
            project, world: hostedProjectWorld(world, {clock: this._clock}), backends, drawnBy, letterShape,
            ...leastCells === undefined ? {} : {leastCells},
            ...pixelSize === undefined ? {} : {pixelSize},
        }, _size));
        this.input = new SceneInput(this._views);
    }

    public get views(): readonly SceneView[] {
        return this._views;
    }

    public get main(): SceneView {
        return this._views[this._views.length - 1];
    }

    public get isStarting(): boolean {
        return this._phase === "loading" || this._phase === "settling";
    }

    public get isReady(): boolean {
        return this._phase === "waitingForPicture" || this._phase === "live" || this._phase === "settling";
    }

    public get isLive(): boolean {
        return this._phase === "live";
    }

    public get hasStopped(): boolean {
        return this._phase === "stopped";
    }

    public get frameMs(): number {
        return this._views.reduce((total, {hosted}) => total + hosted.lastFrameMs, this._writingMs);
    }

    public get problem(): unknown {
        return this._views.find(({hasStopped}) => hasStopped)?.hosted.error;
    }

    public update(conditions: RunConditions, values: readonly LiveValue[]): void {
        if (this._phase === "stopped") return;
        if (this._views.some(({hasStopped}) => hasStopped)) {
            this._phase = "stopped";
            return;
        }
        if (this._phase === "loading") {
            if (!this._views.every(({isRunning}) => isRunning)) return;
            for (const value of values) this.main.readStart(value);
            this._phase = "settling";
        }
        this.write(values);
        for (const view of this._views) {
            view.matchLetterShape();
            this.fitText(view);
        }
        if (this._phase === "settling") this.settle();
        else if (this._phase === "waitingForPicture") this.waitForPicture(conditions);
        if (this._phase === "live") this.go(conditions);
    }

    public show({columns, rows}: NodeSize, edges: BandEdges): void {
        this._size = {columns, rows};
        writeInto(this.world, this.layer, UiSize, {width: columns, height: rows});
        this._views.forEach((view, index) => {
            const left = edges[index] * columns, width = Math.max(0, edges[index + 1] * columns - left);
            writeInto(this.world, this._bands[index], UiOffset, {x: left});
            writeInto(this.world, this._bands[index], UiSize, {width, height: rows});
            view.place(this._size, {x: -left, y: 0});
        });
    }

    public moveTo(place: Entity): void {
        setParent(this.world.entityManager, this.layer, place, FIRST);
    }

    public send(events: readonly InputEvent[]): void {
        for (const view of this._views) view.send(events);
    }

    public drawStill(): void {
        for (const {child, hosted} of this._views) {
            child.stepSimulation(NO_TIME_MS);
            hosted.drawAgain();
        }
    }

    public freeze(): void {
        if (!this._clock.paused) this._clock.pause();
        for (const {hosted} of this._views) hosted.rest();
    }

    public end(): void {
        if (this.world.entityManager.exists(this.layer)) destroyWithDescendants(this.world, this.world.entityManager, this.layer);
    }

    private write(values: readonly LiveValue[]): void {
        const {platform} = this.world, startedAtMs = platform.now();
        for (const value of values) for (const view of this._views) view.write(value);
        this._writingMs = platform.now() - startedAtMs;
    }

    private settle(): void {
        if (this._ticksToSettle === 0) {
            this._phase = "waitingForPicture";
            return;
        }
        this._ticksToSettle--;
        this._clock.stepTick(this.main.child);
    }

    private waitForPicture({isSeen}: RunConditions): void {
        for (const {hosted} of this._views) {
            if (isSeen) hosted.goOn();
            else hosted.rest();
        }
        if (isSeen && this._views.every(({hasPicture, hosted}) => hasPicture || hosted.frames.hidden)) this._phase = "live";
    }

    private go({isSeen, isHeld}: RunConditions): void {
        const goesOn = isSeen && !isHeld;
        if (goesOn && this._clock.paused) this._clock.resume();
        else if (!goesOn && !this._clock.paused) this._clock.pause();
        for (const view of this._views) {
            if (goesOn) view.hosted.goOn();
            else view.hosted.rest();
            view.keepScreenSize();
        }
        if (goesOn) this.input.deliver();
    }

    private fitText(view: SceneView): void {
        const {screenUnit} = view.hosted.frames, {resources} = view.child;
        if (screenUnit === undefined || view !== this.main || !drawsShapes(this.world)) return;
        const display = resources.getOrCreate(UiDisplaySettings), ratio = this.world.resources.tryGet(DevicePixelRatio)?.ratio ?? UNSCALED;
        const own = this._drawnTextScales.get(view) ?? display.scale, scale = own * Math.max(UNSCALED, LEAST_TEXT_ROW_PX * ratio / screenUnit.y);
        this._drawnTextScales.set(view, own);
        if (display.scale !== scale) display.scale = scale;
    }
}

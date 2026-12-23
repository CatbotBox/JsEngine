import {EntityQuery} from "@jsengine/engine/core";
import type {Component, ComponentCtor, Entity, World} from "@jsengine/engine/core";
import {HostedProject, HostedProjects, hostedProjectWorld, HostedWorldClock, HostedWorldView, NORMAL_CLOCK_SPEED} from "@jsengine/engine/hostedWorlds";
import {DevicePixelRatio} from "@jsengine/engine/rendering";
import type {ComponentSchemaRegistry} from "@jsengine/engine/scene";
import {destroyWithDescendants, Parent} from "@jsengine/engine/translation";
import {NO_TAB_STOP, UiDisplaySettings, UiFocusable, UiInteractable, UiOffset} from "@jsengine/engine/ui";
import {drawsShapes} from "../look/readerMetrics";
import {fixedSize} from "../look/uiNodes";
import {resizeNode} from "../shell/shellSize";

const SLOW_SPEED = 0.25;
const LEAST_TEXT_ROW_PX = 18;
const EXAMPLE_CELLS = {width: 80, height: 24};

export type EntityChoice = Readonly<{includeEntity: true, includeDisabled: boolean}>;

export const EVERY_ENTITY: EntityChoice = {includeEntity: true, includeDisabled: true};
export const ENABLED_ENTITIES: EntityChoice = {includeEntity: true, includeDisabled: false};

export interface RunPace {
    readonly goesOn: boolean;
    readonly isSlow: boolean;
}

export interface ViewSize {
    readonly columns: number;
    readonly rows: number;
}

export class ExampleRun {
    public readonly view: Entity;
    public readonly child: World;
    public readonly hosted: HostedWorldView;
    private readonly _clock: HostedWorldClock;
    private _textScale: number | undefined;
    private readonly _queries = new Map<ComponentCtor<Component>, EntityQuery<[ComponentCtor<Component>]>>();

    public constructor(private readonly parent: World, place: Entity, project: string, {columns, rows}: ViewSize) {
        this._clock = new HostedWorldClock(() => parent.platform.now());
        this.child = hostedProjectWorld(parent, {clock: this._clock});
        this.hosted = new HostedWorldView({world: this.child, backends: parent.resources.get(HostedProjects).backendsOf(project), leastCells: EXAMPLE_CELLS});
        this.view = parent.entityManager.createEntity("running example", [
            new Parent(place),
            this.hosted,
            Object.assign(new UiInteractable(), {click: false, press: true}),
            Object.assign(new UiFocusable(), {tabIndex: NO_TAB_STOP}),
            new UiOffset(),
            fixedSize(columns, rows),
        ]);
    }

    public get isRunning(): boolean {
        return this.hosted.state === "running" && this.registry !== undefined;
    }

    public get hasStopped(): boolean {
        return this.hosted.state === "failed" || this.hosted.state === "closed";
    }

    public get hasPicture(): boolean {
        return this.hosted.frames.frameNumber > 0;
    }

    public get registry(): ComponentSchemaRegistry | undefined {
        return this.child.resources.tryGet(HostedProject)?.game.registry;
    }

    public run({goesOn, isSlow}: RunPace): void {
        const speed = isSlow ? SLOW_SPEED : NORMAL_CLOCK_SPEED;
        if (this._clock.speed !== speed) this._clock.runAtSpeed(speed);
        if (goesOn && this._clock.paused) this._clock.resume();
        else if (!goesOn && !this._clock.paused) this._clock.pause();
        if (goesOn) this.hosted.goOn();
        else this.hosted.rest();
    }

    public fitText(): void {
        const {screenUnit} = this.hosted.frames, {resources} = this.child;
        if (screenUnit === undefined || !drawsShapes(this.parent)) return;
        const display = resources.getOrCreate(UiDisplaySettings), ratio = this.parent.resources.tryGet(DevicePixelRatio)?.ratio ?? 1;
        this._textScale ??= display.scale;
        const scale = this._textScale * Math.max(1, LEAST_TEXT_ROW_PX * ratio / screenUnit.y);
        if (display.scale !== scale) display.scale = scale;
    }

    public stepTick(): void {
        this._clock.stepTick(this.child);
        this.hosted.drawAgain();
    }

    public entitiesWith(type: ComponentCtor<Component>, choice: EntityChoice): Entity[] {
        let query = this._queries.get(type);
        if (query === undefined) this._queries.set(type, query = new EntityQuery(this.child, [type]));
        const found: Entity[] = [];
        query.stream({}, choice).consume(({entity}) => void found.push(entity));
        return found;
    }

    public resize({columns, rows}: ViewSize): void {
        resizeNode(this.parent, this.view, columns, rows);
    }

    public end(): void {
        if (this.parent.entityManager.exists(this.view)) destroyWithDescendants(this.parent, this.parent.entityManager, this.view);
    }
}

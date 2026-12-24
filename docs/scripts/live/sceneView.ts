import {EntityQuery} from "@jsengine/engine/core";
import type {Component, ComponentCtor, Entity, World} from "@jsengine/engine/core";
import {HostedProject, HostedWorldView} from "@jsengine/engine/hostedWorlds";
import type {HostedWorldViewOptions, HostedWorldViewSize} from "@jsengine/engine/hostedWorlds";
import {Input} from "@jsengine/engine/input";
import type {InputEvent} from "@jsengine/engine/input";
import {Camera, ScreenSize} from "@jsengine/engine/rendering";
import type {RenderBackendKind} from "@jsengine/engine/rendering";
import type {ComponentSchemaRegistry} from "@jsengine/engine/scene";
import {Parent} from "@jsengine/engine/translation";
import {NO_TAB_STOP, UiFocusable, UiInteractable, UiOffset, UiSize} from "@jsengine/engine/ui";
import {AT_START, fixedSize, neverHit} from "../look/uiNodes";
import type {NodePlace, NodeSize} from "../look/uiNodes";
import {writeInto} from "../look/writeInto";
import type {LetterShape} from "./letterShape";
import {holdsSetting, liveFieldOf, readSetting, writeSetting} from "./liveField";
import type {LiveField, SettableValue} from "./liveField";
import type {LiveValue} from "./liveValue";

export type EntityChoice = Readonly<{includeEntity: true, includeDisabled: boolean}>;

const EVERY_ENTITY: EntityChoice = {includeEntity: true, includeDisabled: true};
export const ENABLED_ENTITIES: EntityChoice = {includeEntity: true, includeDisabled: false};

const SLEEPING_BODY = "Sleeping";
const NO_LENGTH = 0;

interface WrittenValue {
    readonly value: SettableValue;
    readonly stamp: number;
    readonly originals: Map<Entity, SettableValue>;
}

export interface SceneViewPlan extends Omit<HostedWorldViewOptions, "drawnBy"> {
    readonly drawnBy: RenderBackendKind | undefined;
    readonly letterShape: LetterShape | undefined;
}

export class SceneView {
    public readonly entity: Entity;
    public readonly child: World;
    public readonly hosted: HostedWorldView;
    private readonly letterShape: LetterShape | undefined;
    private readonly _cameras: EntityQuery<[typeof Camera, typeof ScreenSize]>;
    private readonly _queries = new Map<string, EntityQuery>();
    private readonly _found: Entity[] = [];
    private readonly _written = new Map<LiveValue, WrittenValue>();
    private _screenUnits: HostedWorldViewSize | undefined;

    public constructor(private readonly parent: World, band: Entity, {drawnBy, letterShape, ...options}: SceneViewPlan, {columns, rows}: NodeSize) {
        this.child = options.world;
        this.letterShape = letterShape;
        this.hosted = new HostedWorldView({...options, ...drawnBy === undefined ? {} : {drawnBy}});
        this._cameras = new EntityQuery(this.child, [Camera, ScreenSize]);
        this.entity = parent.entityManager.createEntity("running example", [
            new Parent(band),
            this.hosted,
            neverHit(),
            Object.assign(new UiInteractable(), {click: false}),
            Object.assign(new UiFocusable(), {tabIndex: NO_TAB_STOP, focusOnClick: false}),
            Object.assign(new UiOffset(), AT_START),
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

    public get screenUnits(): HostedWorldViewSize | undefined {
        const {size, screenUnit, hidden} = this.hosted.frames;
        if (screenUnit === undefined || hidden) return this._screenUnits;
        const width = Math.fround(size.width / screenUnit.x), height = Math.fround(size.height / screenUnit.y);
        if (this._screenUnits?.width !== width || this._screenUnits.height !== height) this._screenUnits = {width, height};
        return this._screenUnits;
    }

    public matchLetterShape(): void {
        const {size, hidden} = this.hosted.frames, camera = this._cameras.firstEntity();
        if (!hidden && camera !== undefined) this.letterShape?.match(this.child, camera, size);
    }

    public keepScreenSize(): void {
        const {screenUnits} = this, camera = this._cameras.firstEntity();
        if (screenUnits === undefined || camera === undefined || !this.hosted.frames.hidden) return;
        const screen = this.child.entityManager.getComponent<ScreenSize>(camera, ScreenSize)!;
        if (screen.x > NO_LENGTH && screen.y > NO_LENGTH) return;
        screen.x = screenUnits.width;
        screen.y = screenUnits.height;
    }

    public send(events: readonly InputEvent[]): void {
        const input = this.child.resources.getOrCreate(Input);
        for (const event of events) input.enqueue(event);
    }

    public place({columns, rows}: NodeSize, place: NodePlace): void {
        writeInto(this.parent, this.entity, UiSize, {width: columns, height: rows});
        writeInto(this.parent, this.entity, UiOffset, place);
    }

    public hasComponent(name: string): boolean {
        const type = this.registry?.byName(name)?.ctor;
        return type !== undefined && this.queryOf(name, [type]).hasEntity();
    }

    public entitiesWith(name: string, choice: EntityChoice): readonly Entity[] {
        const type = this.registry?.byName(name)?.ctor;
        this._found.length = 0;
        if (type !== undefined) this.find(this.queryOf(name, [type]), choice);
        return this._found;
    }

    public readStart(value: LiveValue): void {
        const {registry} = this, field = registry === undefined ? undefined : liveFieldOf(registry, value.name);
        if (field === undefined) return;
        const owner = field.resource === undefined ? this.firstOwner(value) ?? field.component?.create() : this.child.resources.tryGet(field.resource.ctor);
        const start = owner === undefined ? undefined : readSetting(owner, field.path);
        if (start !== undefined) value.startAt(field, start);
    }

    public write(value: LiveValue): void {
        const {field, wanted, current} = value, written = this._written.get(value);
        if (field === undefined || current === undefined || wanted === undefined && written === undefined) return;
        const {changeStamps} = this.child, stamp = changeStamps.advance(), originals = written?.originals ?? new Map<Entity, SettableValue>();
        if (field.resource !== undefined) {
            const resource = this.child.resources.tryGet(field.resource.ctor);
            if (resource !== undefined && writeSetting(resource, field.path, current)) this.wake(this.entitiesWith(SLEEPING_BODY, EVERY_ENTITY));
        } else if (wanted === undefined) {
            this.putBack(field, originals);
        } else {
            this.writeOwners(value, field, wanted, originals, written?.value === wanted ? written.stamp : undefined);
        }
        if (wanted === undefined) this._written.delete(value);
        else this._written.set(value, {value: wanted, stamp, originals});
    }

    private writeOwners(value: LiveValue, {component, path}: LiveField, wanted: SettableValue, originals: Map<Entity, SettableValue>, changedSince: number | undefined): void {
        const {ctor} = component!;
        for (const entity of this.ownersWithout(value, ctor, wanted, changedSince)) {
            const owner = this.child.entityManager.getComponent(entity, ctor)!, original = readSetting(owner, path);
            if (original !== undefined && !originals.has(entity)) originals.set(entity, original);
            if (writeSetting(owner, path, wanted)) this.wakeOne(entity);
        }
    }

    private putBack({component, path}: LiveField, originals: ReadonlyMap<Entity, SettableValue>): void {
        const {entityManager} = this.child, {ctor} = component!;
        for (const [entity, original] of originals) {
            const owner = entityManager.exists(entity) ? entityManager.getComponent(entity, ctor) : undefined;
            if (owner !== undefined && writeSetting(owner, path, original)) this.wakeOne(entity);
        }
    }

    private firstOwner(value: LiveValue): object | undefined {
        const schema = this.registry?.byName(value.name.owner), [first] = this.ownersOf(value);
        return schema === undefined || first === undefined ? undefined : this.child.entityManager.getComponent(first, schema.ctor);
    }

    private ownersOf({scope}: LiveValue): readonly Entity[] {
        const query = this.queryOfScope(scope);
        this._found.length = 0;
        if (query !== undefined) this.find(query, EVERY_ENTITY);
        return this._found;
    }

    private ownersWithout({scope, field}: LiveValue, ctor: ComponentCtor<Component>, wanted: SettableValue, changedSince: number | undefined): readonly Entity[] {
        const query = this.queryOfScope(scope), choice = changedSince === undefined ? EVERY_ENTITY : {...EVERY_ENTITY, filterLastUpdated: changedSince};
        this._found.length = 0;
        query?.stream({read: {owner: ctor}}, choice).consume(({entity, owner}) => {
            if (!holdsSetting(owner, field!.path, wanted)) this._found.push(entity);
        });
        return this._found;
    }

    private queryOfScope(scope: readonly string[]): EntityQuery | undefined {
        const {registry} = this, types = scope.flatMap(name => registry?.byName(name)?.ctor ?? []);
        return types.length === 0 ? undefined : this.queryOf(scope.join(), types);
    }

    private find(query: EntityQuery, choice: EntityChoice): void {
        query.stream({}, choice).consume(({entity}) => void this._found.push(entity));
    }

    private queryOf(key: string, types: readonly ComponentCtor<Component>[]): EntityQuery {
        let query = this._queries.get(key);
        if (query === undefined) this._queries.set(key, query = new EntityQuery(this.child, types) as unknown as EntityQuery);
        return query;
    }

    private wake(entities: readonly Entity[]): void {
        for (const entity of entities) this.wakeOne(entity);
    }

    private wakeOne(entity: Entity): void {
        const type = this.registry?.byName(SLEEPING_BODY)?.ctor;
        if (type !== undefined && this.child.entityManager.hasComponent(entity, type)) this.child.entityManager.removeComponent(entity, type);
    }
}

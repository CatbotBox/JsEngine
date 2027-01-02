import {type Component, type ComponentCtor, ComponentType} from "./component";
import {EntityArchetype, NO_SOURCE_COLUMN, type OccupancyWatcher} from "./entityArchetype";
import {World} from "./world";
import {Entity} from "./entity";
import {EntityFilterOptions, EntityStreamOptions} from "./entityStreamOptions";
import {
    AnyCT,
    CompMap,
    IncU,
    RowFromSpec,
    TokensFrom,
    TokensOfList,
    toTokens,
    TupleToUnion
} from "../util/tokenUtils";
import {EntityQueryStream} from "./entityQueryStream";
import {StreamColumns} from "./streamColumns";
import {WorldSource} from "./worldSource";

type TokenOrCtor = AnyCT | ComponentCtor<Component>;

function typeNames(tokens: readonly AnyCT[]): string {
    return tokens.map(token => token.ctor.name).join(", ");
}

const AMBIGUOUS = Symbol("ambiguous singleton");
const NO_ENTITIES = 0;
const FIRST_ROW = 0;

export interface QueryStreamSpec {
    readonly read?: CompMap;
    readonly write?: CompMap;
    readonly optional?: CompMap;
}

export type QueryStreamObserver = (query: EntityQuery, spec: QueryStreamSpec) => void;

let streamObserver: QueryStreamObserver | undefined;

export function observeQueryStreams(observer: QueryStreamObserver | undefined): void {
    streamObserver = observer;
}

export function queryStreamObserver(): QueryStreamObserver | undefined {
    return streamObserver;
}

export class EntityQuery<
    IncSpec extends readonly TokenOrCtor[] = readonly[],
    ExcSpec extends readonly TokenOrCtor[] = readonly[],
    Inc extends readonly AnyCT[] = TokensOfList<IncSpec>,
    Exc extends readonly AnyCT[] = TokensOfList<ExcSpec>,
> {
    private readonly _include: readonly TupleToUnion<Inc>[];
    private readonly _exclude: readonly TupleToUnion<Exc>[];

    private _lazyLoaded: {
        world: World;
        cachedArchetypes: EntityArchetype<AnyCT>[]
    } = {
        world: undefined!,
        cachedArchetypes: []
    }

    private _streamColumns: StreamColumns[] = [];
    private _tracked: boolean = false;
    private _occupiedArchetypes: number = 0;
    private _occupancyWatchers: readonly OccupancyWatcher[] = [];
    private readonly _archetypeWatcher: OccupancyWatcher = {
        onOccupancyChanged: occupied => this.countArchetypeOccupancyChange(occupied),
    };

    constructor(private _source: WorldSource, include: IncSpec, exclude?: ExcSpec) {
        this._include = toTokens(include) as TokensOfList<IncSpec>;
        this._exclude = toTokens(exclude ?? []) as TokensOfList<ExcSpec>;
        _source.adoptQuery(this as unknown as EntityQuery);
    }

    public get source(): WorldSource {
        return this._source;
    }

    public get includedTypes(): readonly AnyCT[] {
        return this._include;
    }

    public get excludedTypes(): readonly AnyCT[] {
        return this._exclude;
    }

    public describeTypes(): string {
        return `include [${typeNames(this._include)}], exclude [${typeNames(this._exclude)}]`;
    }

    private bindToWorld() {
        if (!this._source.world) throw new Error("World not set")
        this._lazyLoaded.world = this._source.world;
        this.getWorld = () => this._lazyLoaded.world;
        this.getCachedArchetypes = () => this._lazyLoaded.cachedArchetypes;
        this.refreshCache();
        this._lazyLoaded.world.archetypes.onCreateArchetype.add(this.onArchetypeCreated);
        this._lazyLoaded.world.archetypes.onPruneArchetype.add(this.onArchetypePruned);
    }

    private getWorld() {
        this.bindToWorld()
        return this._lazyLoaded.world
    }

    private getCachedArchetypes(): EntityArchetype<AnyCT>[] {
        this.bindToWorld()
        return this._lazyLoaded.cachedArchetypes
    }

    public get archetypes(): readonly EntityArchetype<AnyCT>[] {
        return this.getCachedArchetypes();
    }

    public noteAccess(spec: QueryStreamSpec): void {
        if (streamObserver !== undefined) streamObserver(this as unknown as EntityQuery, spec);
    }

    public track(): void {
        if (this._tracked) return;
        const archetypes = this.getCachedArchetypes();
        let occupied = 0;
        for (let i = 0; i < archetypes.length; i++) {
            const arch = archetypes[i];
            arch.addOccupancyWatcher(this._archetypeWatcher);
            if (arch.enabledEntityCount > 0) occupied++;
        }
        this._occupiedArchetypes = occupied;
        this._tracked = true;
    }

    public addOccupancyWatcher(watcher: OccupancyWatcher): void {
        this.track();
        this._occupancyWatchers = [...this._occupancyWatchers, watcher];
    }

    public removeOccupancyWatcher(watcher: OccupancyWatcher): void {
        this._occupancyWatchers = this._occupancyWatchers.filter(existing => existing !== watcher);
    }

    private countArchetypeOccupancyChange(occupied: boolean): void {
        const wasOccupied = this._occupiedArchetypes > 0;
        if (occupied) this._occupiedArchetypes++;
        else this._occupiedArchetypes--;
        const isOccupied = this._occupiedArchetypes > 0;
        if (wasOccupied !== isOccupied) this.notifyOccupancyWatchers(isOccupied);
    }

    private notifyOccupancyWatchers(occupied: boolean): void {
        const watchers = this._occupancyWatchers;
        for (let i = 0; i < watchers.length; i++) watchers[i].onOccupancyChanged(occupied);
    }

    public dispose(): void {
        const world = this._lazyLoaded.world;
        if (world !== undefined) {
            world.archetypes.onCreateArchetype.remove(this.onArchetypeCreated);
            world.archetypes.onPruneArchetype.remove(this.onArchetypePruned);
        }
        if (this._tracked) {
            const cached = this._lazyLoaded.cachedArchetypes;
            for (let i = 0; i < cached.length; i++) cached[i].removeOccupancyWatcher(this._archetypeWatcher);
            this._tracked = false;
            this._occupiedArchetypes = 0;
        }
        this._occupancyWatchers = [];
        this._streamColumns = [];
        this._lazyLoaded.world = undefined!;
        this._lazyLoaded.cachedArchetypes = [];
        this.getWorld = this.getCachedArchetypes = this.throwDisposed;
    }

    private throwDisposed(): never {
        throw new Error(`EntityQuery used after dispose(): ${this.describeTypes()}`);
    }

    private onArchetypeCreated = (arch: EntityArchetype<AnyCT>) => {
        if (!this.matches(arch)) return;
        this._lazyLoaded.cachedArchetypes.push(arch);
        if (this._tracked) arch.addOccupancyWatcher(this._archetypeWatcher);
    };

    private onArchetypePruned = (arch: EntityArchetype<AnyCT>) => {
        const cached = this._lazyLoaded.cachedArchetypes;
        const index = cached.indexOf(arch);
        if (index === -1) return;
        cached.splice(index, 1);
        for (const columns of this._streamColumns) columns.forgetArchetypeAt(index);
        if (this._tracked) arch.removeOccupancyWatcher(this._archetypeWatcher);
    };

    public matches(arch: EntityArchetype<AnyCT>): boolean {
        const include = this._include, exclude = this._exclude;
        for (let i = 0; i < include.length; i++) if (arch.columnIndexOf(include[i]) === NO_SOURCE_COLUMN) return false;
        for (let i = 0; i < exclude.length; i++) if (arch.columnIndexOf(exclude[i]) !== NO_SOURCE_COLUMN) return false;
        return true;
    }

    private refreshCache(): void {
        const next: EntityArchetype<AnyCT>[] = [];
        for (const arch of this.getWorld().archetypes.values()) {
            if (this.matches(arch)) next.push(arch);
        }
        this._lazyLoaded.cachedArchetypes = next;
    }

    private findSingletonRowOrAmbiguous(
        specOrConstructors: Record<string, TokenOrCtor>,
        options?: EntityStreamOptions<boolean>,
    ): any {
        if (streamObserver !== undefined && Object.keys(specOrConstructors).length > 0) this.noteAccess({read: specOrConstructors});
        let occupied: EntityArchetype<AnyCT> | undefined;
        const archetypes = this.getCachedArchetypes();
        for (let i = 0; i < archetypes.length; i++) {
            const arch = archetypes[i], entityCount = options?.includeDisabled ? arch.entityCountIncludingDisabled : arch.enabledEntityCount;
            if (entityCount === NO_ENTITIES) continue;
            if (entityCount > 1 || occupied !== undefined) return AMBIGUOUS;
            occupied = arch;
        }
        if (occupied === undefined) return undefined;
        const row: any = {};
        if (options?.includeEntity) row.entity = occupied.getEntityAtIndex(FIRST_ROW);
        for (const key in specOrConstructors) {
            const type = specOrConstructors[key];
            row[key] = occupied.getColumn(typeof type === "function" ? ComponentType.of(type) : type)?.get(FIRST_ROW);
        }
        return row;
    }

    public tryGetSingleton<
        S extends Record<string, TokenOrCtor>,
        IncludeEntity extends boolean = false
    >(specOrConstructors: S,
      options?: EntityStreamOptions<IncludeEntity>): (RowFromSpec<TokensFrom<S>, IncU<Inc>> &
        (IncludeEntity extends true ? { entity: Entity } : {})) | undefined {
        const row = this.findSingletonRowOrAmbiguous(specOrConstructors, options);
        if (row === AMBIGUOUS || row === undefined) return undefined;
        return row;
    }

    public getSingleton<
        S extends Record<string, TokenOrCtor>,
        IncludeEntity extends boolean = false
    >(specOrConstructors: S,
      options?: EntityStreamOptions<IncludeEntity>): RowFromSpec<TokensFrom<S>, IncU<Inc>> &
        (IncludeEntity extends true ? { entity: Entity } : {}) {
        const row = this.findSingletonRowOrAmbiguous(specOrConstructors, options);
        if (row === AMBIGUOUS) throw new Error("More than 1 singleton entity found");
        if (row === undefined) throw new Error("No entity found");
        return row;
    }

    public hasEntity(): boolean {
        if (this._tracked) return this._occupiedArchetypes > 0;
        for (const arch of this.archetypes) {
            if (arch.enabledEntityCount > 0) return true;
        }
        return false;
    }

    public enabledEntityCount(): number {
        let count = 0;
        for (const arch of this.archetypes) {
            const n = arch.enabledEntityCount;
            count += n;
        }
        return count;
    }

    public entityCountIncludingDisabled(): number {
        let count = 0;
        for (const arch of this.archetypes) {
            const n = arch.entityCountIncludingDisabled;
            count += n;
        }
        return count;
    }

    public firstEntity(options?: EntityFilterOptions): Entity | undefined {
        const includeDisabled = options?.includeDisabled === true;
        for (const arch of this.archetypes) {
            const count = includeDisabled ? arch.entityCountIncludingDisabled : arch.enabledEntityCount;
            if (count > NO_ENTITIES) return arch.getEntityAtIndex(FIRST_ROW);
        }
        return undefined;
    }

    public* [Symbol.iterator](): IterableIterator<Entity> {
        for (const arch of this.archetypes) {
            const n = arch.enabledEntityCount;
            for (let i = 0; i < n; i++) yield arch.getEntityAtIndex(i);
        }
    }

    public stream<
        R extends CompMap = {},
        W extends CompMap = {},
        O extends CompMap = {},
        IncludeEntity extends boolean = false
    >(
        spec: { read?: R; write?: W; optional?: O },
        options?: EntityStreamOptions<IncludeEntity>
    ): EntityQueryStream<R, W, O, IncludeEntity> {
        this.noteAccess(spec);
        return new EntityQueryStream<R, W, O, IncludeEntity>(this.getCachedArchetypes(), spec, options, this.columnsFor(spec, options?.filterBlackList));
    }

    private columnsFor(spec: QueryStreamSpec, ignoredChanges: readonly TokenOrCtor[] | undefined): StreamColumns {
        const known = this._streamColumns;
        for (let i = 0; i < known.length; i++) if (known[i].servesStreamOf(spec, ignoredChanges)) return known[i];
        const columns = new StreamColumns(spec, ignoredChanges);
        this._streamColumns.push(columns);
        return columns;
    }
}


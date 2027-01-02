import {toTokens} from "../util/tokenUtils";
import type {AnyCT, CompMap, TokenOrCtor} from "../util/tokenUtils";
import type {ComponentStore} from "./componentStore";
import type {EntityArchetype} from "./entityArchetype";

type Store = ComponentStore<AnyCT>;

export interface StreamedComponents {
    readonly read?: CompMap;
    readonly write?: CompMap;
    readonly optional?: CompMap;
}

export interface ArchetypeColumns {
    readonly archetype: EntityArchetype<AnyCT>;
    readonly read: readonly Store[];
    readonly write: readonly Store[];
    readonly optional: readonly (Store | undefined)[];
    readonly watched: readonly Store[];
}

export interface ArchetypeVisit {
    readonly columns: ArchetypeColumns;
    readonly visitEveryBlock: boolean;
}

export interface ArchetypeVisits {
    readonly everyBlock: ArchetypeVisit;
    readonly changedBlocks: ArchetypeVisit;
}

interface StreamedArchetype {
    readonly archetype: EntityArchetype<AnyCT>;
    readonly visitsOrNoneIfIncomplete: ArchetypeVisits | undefined;
}

const NO_COMPONENTS: CompMap = {};
const NOTHING_IGNORED: readonly TokenOrCtor[] = [];

class ComponentList {
    public readonly keys: readonly string[];
    public readonly tokens: readonly AnyCT[];
    private readonly types: readonly TokenOrCtor[];

    public constructor(components: CompMap = NO_COMPONENTS) {
        this.keys = Object.keys(components);
        this.types = this.keys.map(key => components[key]);
        this.tokens = toTokens(this.types);
    }

    public lists(components: CompMap = NO_COMPONENTS): boolean {
        let count = 0;
        for (const key in components) {
            if (key !== this.keys[count] || components[key] !== this.types[count]) return false;
            count++;
        }
        return count === this.keys.length;
    }
}

function sameTypes(a: readonly TokenOrCtor[], b: readonly TokenOrCtor[]): boolean {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
}

export class StreamColumns {
    private readonly reads: ComponentList;
    private readonly writes: ComponentList;
    private readonly optionals: ComponentList;
    private readonly ignored: ReadonlySet<AnyCT>;
    private readonly streamed: StreamedArchetype[] = [];

    public constructor(components: StreamedComponents, private readonly ignoredChanges: readonly TokenOrCtor[] = NOTHING_IGNORED) {
        this.reads = new ComponentList(components.read);
        this.writes = new ComponentList(components.write);
        this.optionals = new ComponentList(components.optional);
        this.ignored = new Set(toTokens(ignoredChanges));
    }

    public get readKeys(): readonly string[] {
        return this.reads.keys;
    }

    public get writeKeys(): readonly string[] {
        return this.writes.keys;
    }

    public get optionalKeys(): readonly string[] {
        return this.optionals.keys;
    }

    public servesStreamOf(components: StreamedComponents, ignoredChanges: readonly TokenOrCtor[] = NOTHING_IGNORED): boolean {
        return this.reads.lists(components.read) && this.writes.lists(components.write) && this.optionals.lists(components.optional) && sameTypes(this.ignoredChanges, ignoredChanges);
    }

    public visitsOf(archetype: EntityArchetype<AnyCT>, position: number): ArchetypeVisits | undefined {
        let streamed = this.streamed[position];
        if (streamed === undefined || streamed.archetype !== archetype) {
            this.streamed[position] = streamed = {archetype, visitsOrNoneIfIncomplete: this.visitsIn(archetype)};
        }
        return streamed.visitsOrNoneIfIncomplete;
    }

    public forgetArchetypeAt(position: number): void {
        this.streamed.splice(position, 1);
    }

    private visitsIn(archetype: EntityArchetype<AnyCT>): ArchetypeVisits | undefined {
        const columns = this.columnsIn(archetype);
        if (columns === undefined) return undefined;
        return {everyBlock: {columns, visitEveryBlock: true}, changedBlocks: {columns, visitEveryBlock: false}};
    }

    private columnsIn(archetype: EntityArchetype<AnyCT>): ArchetypeColumns | undefined {
        const read: Store[] = [], write: Store[] = [], watched: Store[] = [];
        const collect = (tokens: readonly AnyCT[], stores: Store[]): boolean => tokens.every(token => {
            const store = archetype.getColumn(token);
            if (store === undefined) return false;
            stores.push(store);
            if (!this.ignored.has(token)) watched.push(store);
            return true;
        });
        if (!collect(this.reads.tokens, read) || !collect(this.writes.tokens, write)) return undefined;
        const optional = this.optionals.tokens.map(token => {
            const store = archetype.getColumn(token);
            if (store !== undefined && !this.ignored.has(token)) watched.push(store);
            return store;
        });
        return {archetype, read, write, optional, watched};
    }
}

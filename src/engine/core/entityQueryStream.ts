import type {AnyCT, CompMap, RWRow} from "../util/tokenUtils";
import {BLOCK_SHIFT, BLOCK_SIZE, ComponentStore} from "./componentStore";
import {EntityArchetype} from "./entityArchetype";
import {EntityStreamOptions} from "./entityStreamOptions";
import type {Entity} from "./entity";
import {StreamColumns} from "./streamColumns";
import type {ArchetypeVisit} from "./streamColumns";

const FRESH_ROW_PER_ENTITY = false;
const REUSED_ROW = true;
const NO_ENTITIES = 0;
const EVERY_STAMP = Number.NEGATIVE_INFINITY;

export type ColumnSpan<K extends string> = {
    start: number;
    end: number;
    entities: readonly Entity[];
    cols: Record<K, Float32Array | undefined>;
    stores: Record<K, ComponentStore<AnyCT> | undefined>;
};

export const Unchanged: unique symbol = Symbol("Unchanged");

function anyChangedSince(stores: readonly ComponentStore<AnyCT>[], since: number): boolean {
    for (let i = 0; i < stores.length; i++) if (stores[i].lastChangeStamp >= since) return true;
    return false;
}

export class EntityQueryStream<R extends CompMap, W extends CompMap, O extends CompMap, IncludeEntity extends boolean> {
    private _visits: ArchetypeVisit[] | undefined;
    private readonly since: number;

    constructor(
        private arches: readonly EntityArchetype<AnyCT>[],
        spec: { read?: R; write?: W; optional?: O },
        private options?: EntityStreamOptions<IncludeEntity>,
        private readonly columns: StreamColumns = new StreamColumns(spec, options?.filterBlackList),
    ) {
        this.since = options?.filterLastUpdated ?? EVERY_STAMP;
    }

    private visits(): readonly ArchetypeVisit[] {
        if (this._visits !== undefined) return this._visits;
        const visits: ArchetypeVisit[] = [], since = this.since, arches = this.arches;
        const filtering = this.options?.filterLastUpdated !== undefined, additionsOnly = this.options?.structuralFilter === "additions";
        for (let position = 0; position < arches.length; position++) {
            const arch = arches[position];
            if (arch.entityCountIncludingDisabled === NO_ENTITIES) continue;
            const archetypeVisits = this.columns.visitsOrNullIfIncomplete(arch, position);
            if (archetypeVisits === null) continue;
            const structureChanged = (additionsOnly ? arch.lastEntityAddedStamp : arch.lastStructuralChangeStamp) >= since;
            if (filtering && !structureChanged && !anyChangedSince(archetypeVisits.everyBlock.columns.watched, since)) continue;
            visits.push(!filtering || (structureChanged && !additionsOnly) ? archetypeVisits.everyBlock : archetypeVisits.changedBlocks);
        }
        this._visits = visits;
        return visits;
    }

    public count(): number {
        let count = 0;
        const visits = this.visits();
        for (let v = 0; v < visits.length; v++) {
            const arch = visits[v].columns.archetype;
            count += this.options?.includeDisabled ? arch.entityCountIncludingDisabled : arch.enabledEntityCount;
        }
        return count;
    }

    public hasAny(): boolean {
        const includeDisabled = this.options?.includeDisabled;
        const visits = this.visits();
        for (let v = 0; v < visits.length; v++) {
            const arch = visits[v].columns.archetype;
            if ((includeDisabled ? arch.entityCountIncludingDisabled : arch.enabledEntityCount) > 0) return true;
        }
        return false;
    }

    public forEach(cb: (row: RWRow<R, W, O, IncludeEntity>) => unknown): void {
        this.run(cb, FRESH_ROW_PER_ENTITY);
    }

    public consume(cb: (row: RWRow<R, W, O, IncludeEntity>) => unknown): void {
        this.run(cb, REUSED_ROW);
    }

    public consumeSpans(cb: (span: ColumnSpan<(keyof R | keyof W | keyof O) & string>) => unknown): void {
        const includeDisabled = !!this.options?.includeDisabled, since = this.since;
        const {readKeys, writeKeys, optionalKeys: optKeys} = this.columns;
        const span: ColumnSpan<string> = {
            start: 0, end: 0, entities: [],
            cols: {} as Record<string, Float32Array | undefined>,
            stores: {} as Record<string, ComponentStore<AnyCT> | undefined>,
        };
        const cols = span.cols, stores = span.stores;

        const visits = this.visits();
        for (let v = 0; v < visits.length; v++) {
            const {columns: {archetype: arch, read: readCols, write: writeCols, optional: optCols, watched: watchCols}, visitEveryBlock} = visits[v];
            const n = includeDisabled ? arch.entityCountIncludingDisabled : arch.enabledEntityCount;
            if (n === 0) continue;
            const hasWrites = writeCols.length > 0;
            const stamp = hasWrites ? arch.changeStamps.current : 0;

            for (let k = 0; k < readKeys.length; k++) {
                cols[readKeys[k]] = readCols[k].f32Data;
                stores[readKeys[k]] = readCols[k];
            }
            for (let k = 0; k < writeKeys.length; k++) {
                cols[writeKeys[k]] = writeCols[k].f32Data;
                stores[writeKeys[k]] = writeCols[k];
            }
            for (let k = 0; k < optKeys.length; k++) {
                cols[optKeys[k]] = optCols[k]?.f32Data;
                stores[optKeys[k]] = optCols[k];
            }
            span.entities = arch.entityHandles;

            const singleSpan = visitEveryBlock && !hasWrites;
            const blocks = singleSpan ? 1 : (n + BLOCK_SIZE - 1) >> BLOCK_SHIFT;

            for (let b = 0; b < blocks; b++) {
                if (!visitEveryBlock) {
                    let dirty = false;
                    for (let k = 0; k < watchCols.length; k++) {
                        if (watchCols[k].blockChangedSince(b, since)) {
                            dirty = true;
                            break;
                        }
                    }
                    if (!dirty) continue;
                }

                const start = singleSpan ? 0 : b << BLOCK_SHIFT;
                span.start = start;
                span.end = singleSpan ? n : Math.min(start + BLOCK_SIZE, n);

                if (cb(span as ColumnSpan<(keyof R | keyof W | keyof O) & string>) !== Unchanged && hasWrites) {
                    for (let k = 0; k < writeCols.length; k++) writeCols[k].markBlockAt(start, stamp);
                }
            }
        }
    }

    private run(cb: (row: any) => unknown, reuseRow: boolean): void {
        const includeEntity = !!this.options?.includeEntity;
        const includeDisabled = !!this.options?.includeDisabled, since = this.since;
        const {readKeys, writeKeys, optionalKeys: optKeys} = this.columns;
        const shared: any = reuseRow ? {} : undefined;

        const visits = this.visits();
        for (let v = 0; v < visits.length; v++) {
            const {columns: {archetype: arch, read: readCols, write: writeCols, optional: optCols, watched: watchCols}, visitEveryBlock} = visits[v];
            const n = includeDisabled ? arch.entityCountIncludingDisabled : arch.enabledEntityCount;
            const hasWrites = writeCols.length > 0;
            const stamp = hasWrites ? arch.changeStamps.current : 0;

            const singleSpan = visitEveryBlock && !hasWrites;
            const blocks = singleSpan ? 1 : (n + BLOCK_SIZE - 1) >> BLOCK_SHIFT;

            for (let b = 0; b < blocks; b++) {
                if (!visitEveryBlock) {
                    let dirty = false;
                    for (let k = 0; k < watchCols.length; k++) {
                        if (watchCols[k].blockChangedSince(b, since)) {
                            dirty = true;
                            break;
                        }
                    }
                    if (!dirty) continue;
                }

                const start = singleSpan ? 0 : b << BLOCK_SHIFT;
                const end = singleSpan ? n : Math.min(start + BLOCK_SIZE, n);

                let anyRowWrote = false;

                for (let i = start; i < end; i++) {
                    const row: any = reuseRow ? shared : {};
                    if (includeEntity) row.entity = arch.getEntityAtIndex(i);
                    for (let k = 0; k < readKeys.length; k++) row[readKeys[k]] = readCols[k].get(i);
                    for (let k = 0; k < writeKeys.length; k++) row[writeKeys[k]] = writeCols[k].get(i);
                    for (let k = 0; k < optKeys.length; k++) row[optKeys[k]] = optCols[k]?.get(i);
                    if (cb(row) !== Unchanged) anyRowWrote = true;
                }

                if (anyRowWrote && hasWrites) {
                    for (let k = 0; k < writeCols.length; k++) writeCols[k].markBlockAt(start, stamp);
                }
            }
        }
    }
}

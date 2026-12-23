import type {AnyCT, CompMap, RWRow} from "../util/tokenUtils";
import {BLOCK_SHIFT, BLOCK_SIZE, ComponentStore} from "./componentStore";
import {EntityArchetype} from "./entityArchetype";
import {EntityStreamOptions} from "./entityStreamOptions";
import type {Entity} from "./entity";
import {StreamColumns} from "./streamColumns";
import type {ArchetypeColumns} from "./streamColumns";

const FRESH_ROW_PER_ENTITY = false;
const REUSED_ROW = true;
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

interface Plan {
    readonly columns: ArchetypeColumns;
    readonly visitEveryBlock: boolean;
    readonly since: number;
}

export class EntityQueryStream<R extends CompMap, W extends CompMap, O extends CompMap, IncludeEntity extends boolean> {
    private _plans: Plan[] | null = null;

    constructor(
        private arches: Iterable<EntityArchetype<AnyCT>>,
        spec: { read?: R; write?: W; optional?: O },
        private options?: EntityStreamOptions<IncludeEntity>,
        private readonly columns: StreamColumns = new StreamColumns(spec, options?.filterBlackList),
    ) {
    }

    private plans(): Plan[] {
        if (this._plans) return this._plans;
        const plans: Plan[] = [], since = this.options?.filterLastUpdated ?? EVERY_STAMP;
        const filtering = this.options?.filterLastUpdated !== undefined, additionsOnly = this.options?.structuralFilter === "additions";
        let position = 0;
        for (const arch of this.arches) {
            const columns = this.columns.ofArchetype(arch, position++);
            if (!columns.complete) continue;
            const structureChanged = (additionsOnly ? arch.lastEntityAddedStamp : arch.lastStructuralChangeStamp) >= since;
            if (filtering && !structureChanged && !anyChangedSince(columns.watched, since)) continue;
            plans.push({columns, visitEveryBlock: !filtering || (structureChanged && !additionsOnly), since});
        }
        this._plans = plans;
        return plans;
    }

    public count(): number {
        let count = 0;
        for (const {columns: {archetype: arch}} of this.plans()) {
            count += this.options?.includeDisabled ? arch.entityCountIncludingDisabled : arch.enabledEntityCount;
        }
        return count;
    }

    public hasAny(): boolean {
        const includeDisabled = this.options?.includeDisabled;
        for (const {columns: {archetype: arch}} of this.plans()) {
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
        const includeDisabled = !!this.options?.includeDisabled;
        const {readKeys, writeKeys, optionalKeys: optKeys} = this.columns;
        const span: ColumnSpan<string> = {
            start: 0, end: 0, entities: [],
            cols: {} as Record<string, Float32Array | undefined>,
            stores: {} as Record<string, ComponentStore<AnyCT> | undefined>,
        };
        const cols = span.cols, stores = span.stores;

        for (const {columns: {archetype: arch, read: readCols, write: writeCols, optional: optCols, watched: watchCols}, visitEveryBlock, since} of this.plans()) {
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
        const includeDisabled = !!this.options?.includeDisabled;
        const {readKeys, writeKeys, optionalKeys: optKeys} = this.columns;
        const shared: any = reuseRow ? {} : undefined;

        for (const {columns: {archetype: arch, read: readCols, write: writeCols, optional: optCols, watched: watchCols}, visitEveryBlock, since} of this.plans()) {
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

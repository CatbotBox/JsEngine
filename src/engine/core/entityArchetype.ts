import {ComponentType, ComponentOf} from "./component";
import {persistentTrackComponent} from "./trackedComponent";
import {Entity} from "./entity";
import {getEntityName, getEntityRow, setEntityRow} from "./ownership";
import type {ChangeStampCounter} from "./changeStampCounter";
import {ComponentStore} from "./componentStore";

export const NO_SOURCE_COLUMN = -1;

function mapsColumn(columnMap: Int32Array, mappedColumns: number, column: number): boolean {
    for (let i = 0; i < mappedColumns; i++) if (columnMap[i] === column) return true;
    return false;
}

export interface ArchetypeEdge<CT extends ComponentType<any> = ComponentType<any>> {
    readonly target: EntityArchetype<CT>;
    readonly columnMap: Int32Array;
}

export interface RemovedRows<CT extends ComponentType<any> = ComponentType<any>> {
    readonly entities: readonly Entity[];
    readonly componentsByHookType: readonly (readonly ComponentOf<CT>[])[];
}

export interface OccupancyWatcher {
    onOccupancyChanged(occupied: boolean): void;
}

export class EntityArchetype<CT extends ComponentType<any> = ComponentType<any>> {
    public readonly addEdges: Map<CT, ArchetypeEdge<CT>> = new Map();
    public readonly removeEdges: Map<CT, ArchetypeEdge<CT>> = new Map();
    private readonly _componentData: ComponentStore<CT>[];
    private _componentTypes: Map<CT, number>;
    private readonly _uniqueTypes: CT[]
    public readonly removalHookTypes: readonly CT[];
    public readonly sortedTypeIds: Int32Array;
    private _entities: Entity[] = [];
    private _enabledCount: number = 0;
    private _occupancyWatchers: readonly OccupancyWatcher[] = [];

    private _lastStructuralChangeStamp: number = 0;

    private _lastEntityAddedStamp: number = 0;

    public get enabledEntityCount(): number {
        return this._enabledCount;
    }

    private setEnabledCount(count: number): void {
        const wasOccupied = this._enabledCount !== 0;
        this._enabledCount = count;
        if (this._occupancyWatchers.length === 0) return;
        const isOccupied = count !== 0;
        if (wasOccupied !== isOccupied) this.notifyOccupancyWatchers(isOccupied);
    }

    private notifyOccupancyWatchers(occupied: boolean): void {
        const watchers = this._occupancyWatchers;
        for (let i = 0; i < watchers.length; i++) watchers[i].onOccupancyChanged(occupied);
    }

    public get occupancyWatcherCount(): number {
        return this._occupancyWatchers.length;
    }

    public addOccupancyWatcher(watcher: OccupancyWatcher): void {
        this._occupancyWatchers = [...this._occupancyWatchers, watcher];
    }

    public removeOccupancyWatcher(watcher: OccupancyWatcher): void {
        this._occupancyWatchers = this._occupancyWatchers.filter(existing => existing !== watcher);
    }

    public get entityCountIncludingDisabled(): number {
        return this._entities.length;
    }

    public get lastStructuralChangeStamp(): number {
        return this._lastStructuralChangeStamp;
    }

    public get lastEntityAddedStamp(): number {
        return this._lastEntityAddedStamp;
    }

    public columnIndexOf(token: CT): number {
        return this._componentTypes.get(token) ?? NO_SOURCE_COLUMN;
    }

    public getColumn(token: CT) {
        const index = this._componentTypes.get(token);
        if (index === undefined || index === -1) return;
        return this._componentData[index];
    }

    public constructor(types: CT[], public readonly changeStamps: ChangeStampCounter) {
        const seen = new Set<CT>();
        const uniqueTypes = types.filter(t => (seen.has(t) ? false : (seen.add(t) || true)));
        const map = new Map<CT, number>();
        for (let i = 0; i < uniqueTypes.length; i++) {
            map.set(uniqueTypes[i], i);
        }
        this._componentTypes = map;
        this._componentData = uniqueTypes.map(t => new ComponentStore<CT>(t));
        this._uniqueTypes = uniqueTypes;
        this.removalHookTypes = uniqueTypes.filter(type => type.onRemoved !== undefined);
        this.sortedTypeIds = Int32Array.from(uniqueTypes, t => t.id).sort();
    }

    public addEntity(entity: Entity, components: Map<CT, ComponentOf<CT>>, enabled: boolean | undefined) {
        const stamp = this.changeStamps.current;
        const row = this.pushEntity(entity);
        this._uniqueTypes.forEach((type, idx) => {
            const component = components.get(type);
            if (!component) throw new Error("component of required type is missing");
            this._componentData[idx].add(component, stamp);
        });
        this.commitAppendedRow(row, enabled, stamp);
    }

    public addEntityFromList(entity: Entity, tokens: readonly CT[], components: readonly ComponentOf<CT>[], enabled: boolean | undefined) {
        const stamp = this.changeStamps.current;
        const row = this.pushEntity(entity);
        const types = this._uniqueTypes, cols = this._componentData;
        for (let i = 0; i < types.length; i++) {
            const at = tokens.indexOf(types[i]);
            if (at < 0) throw new Error("component of required type is missing");
            cols[i].add(components[at], stamp);
        }
        this.commitAppendedRow(row, enabled, stamp);
    }

    public moveRowTo(entity: Entity, target: EntityArchetype<CT>, edge: ArchetypeEdge<CT>, added: ComponentOf<CT> | undefined) {
        const stamp = this.changeStamps.current;
        const row = this.getIndexOfEntity(entity);
        if (row === undefined) throw new Error("Entity does not exist");
        const columnMap = edge.columnMap;
        if (columnMap.length < this._componentData.length) this.detachDroppedAt(row, columnMap, columnMap.length);
        target.appendRowFrom(entity, this, row, columnMap, added, undefined, row < this._enabledCount, stamp);
        this.vacateRow(row);
        this._lastStructuralChangeStamp = stamp;
    }

    public moveRowWith(entity: Entity, target: EntityArchetype<CT>, columnMap: Int32Array, supplied: readonly (ComponentOf<CT> | undefined)[]) {
        if (target === this) throw new Error("moveRowWith needs a different archetype; rewrite the row in place instead");
        const stamp = this.changeStamps.current;
        const row = this.getIndexOfEntity(entity);
        if (row === undefined) throw new Error("Entity does not exist");
        this.detachDroppedAt(row, columnMap, target._componentData.length);
        target.appendRowFrom(entity, this, row, columnMap, undefined, supplied, row < this._enabledCount, stamp);
        this.vacateRow(row);
        this._lastStructuralChangeStamp = stamp;
    }

    private appendRowFrom(entity: Entity, source: EntityArchetype<CT>, sourceRow: number, columnMap: Int32Array, added: ComponentOf<CT> | undefined, supplied: readonly (ComponentOf<CT> | undefined)[] | undefined, enabled: boolean, stamp: number) {
        const row = this.pushEntity(entity);
        const cols = this._componentData, sourceCols = source._componentData;
        for (let i = 0; i < cols.length; i++) {
            const from = columnMap[i];
            if (from >= 0) {
                cols[i].addFrom(sourceCols[from], sourceRow, stamp);
                continue;
            }
            const component = supplied !== undefined ? supplied[i] : added;
            if (component === undefined) throw new Error("component of required type is missing");
            cols[i].add(component, stamp);
        }
        this.commitAppendedRow(row, enabled, stamp);
    }

    private detachDroppedAt(row: number, columnMap: Int32Array, mappedColumns: number) {
        const cols = this._componentData;
        for (let i = 0; i < cols.length; i++) {
            if (cols[i].f32Width > 0 && !mapsColumn(columnMap, mappedColumns, i)) cols[i].detachAt(row);
        }
    }

    private pushEntity(entity: Entity): number {
        const row = this._entities.length;
        this._entities.push(entity);
        setEntityRow(entity, row);
        return row;
    }

    private commitAppendedRow(row: number, enabled: boolean | undefined, stamp: number) {
        if (enabled !== undefined) {
            this.setEnabledStateAtIndex(row, enabled, stamp);
        }

        this._lastStructuralChangeStamp = stamp;
        this._lastEntityAddedStamp = stamp;
    }

    public setEntity(entity: Entity, components: Map<CT, ComponentOf<CT>>, enabled: boolean | undefined) {
        const index = this.getIndexOfEntity(entity);
        if (index === undefined) throw new Error("Entity does not exist");

        const stamp = this.changeStamps.current;
        if (enabled !== undefined) {
            this.setEnabledStateAtIndex(index, enabled, stamp);
        }

        this._uniqueTypes.forEach((type, idx) => {
            const component = components.get(type);
            if (!component) throw new Error("component of required type is missing");
            this._componentData[idx].set(index, component, stamp);
        });

        this._lastStructuralChangeStamp = stamp;
        this._lastEntityAddedStamp = stamp;
    }

    public get hasRemovalHooks(): boolean {
        return this.removalHookTypes.length > 0;
    }

    public removalHookComponentsOf(entity: Entity): ComponentOf<CT>[] {
        const row = this.getIndexOfEntity(entity);
        if (row === undefined) throw new Error("Entity does not exist");
        return this.removalHookTypes.map(type => this.getColumn(type)!.get(row));
    }

    public removalHookRows(): RemovedRows<CT> {
        const count = this._entities.length;
        const componentsByHookType = this.removalHookTypes.map(type => {
            const column = this.getColumn(type)!;
            const components: ComponentOf<CT>[] = new Array(count);
            for (let row = 0; row < count; row++) components[row] = column.get(row);
            return components;
        });
        return {entities: this._entities.slice(), componentsByHookType};
    }

    public removeAll() {
        const stamp = this.changeStamps.current;
        for (let i = 0; i < this._entities.length; i++) setEntityRow(this._entities[i], -1);
        this._entities.length = 0;
        this.setEnabledCount(0);
        this._componentData.forEach((component) => component.removeAll(stamp));
        this._lastStructuralChangeStamp = stamp;
    }

    public removeEntity(entity: Entity) {
        const index = this.getIndexOfEntity(entity);
        if (index === undefined) throw new Error("Entity does not exist");

        const cols = this._componentData;
        for (let i = 0; i < cols.length; i++) cols[i].detachAt(index);
        setEntityRow(entity, -1);
        this.vacateRow(index);
        this._lastStructuralChangeStamp = this.changeStamps.current;
    }

    private vacateRow(row: number) {
        const last = this._entities.length - 1;
        if (row < this._enabledCount) {
            const lastEnabled = this._enabledCount - 1;
            this.setEnabledCount(lastEnabled);
            this.moveRowWithin(lastEnabled, row);
            this.moveRowWithin(last, lastEnabled);
        } else {
            this.moveRowWithin(last, row);
        }
        this._entities.length = last;
        const cols = this._componentData;
        for (let i = 0; i < cols.length; i++) cols[i].dropLast();
    }

    private moveRowWithin(from: number, to: number) {
        if (from === to) return;
        const cols = this._componentData;
        for (let i = 0; i < cols.length; i++) cols[i].moveValue(from, to);
        const moved = this._entities[from];
        this._entities[to] = moved;
        setEntityRow(moved, to);
    }

    private markAllColumnsAt(index: number, stamp: number) {
        const cols = this._componentData;
        for (let i = 0; i < cols.length; i++) cols[i].markBlockAt(index, stamp);
    }

    private swapDataAtIndices(a: number, b: number) {
        if (a === b) return;
        this._componentData.forEach(col => {
            col.swapValues(a, b);
        });
        const ents = this._entities;
        const ea = ents[a], eb = ents[b];
        ents[a] = eb;
        ents[b] = ea;
        setEntityRow(ea, b);
        setEntityRow(eb, a);
    }

    setEnabledStateForAll(enabled: boolean) {
        const stamp = this.changeStamps.current;
        this.setEnabledCount(enabled ? this._entities.length : 0);
        this._lastStructuralChangeStamp = stamp;
        if (enabled) {
            this._lastEntityAddedStamp = stamp;
            for (const col of this._componentData) col.lastChangeStamp = stamp;
        }
    }

    public setEnabledState(entity: Entity, enabled: boolean): boolean {
        const entityIndex = this.getIndexOfEntity(entity);
        if (entityIndex === undefined) throw new Error("invalid entity");
        return this.setEnabledStateAtIndex(entityIndex, enabled, this.changeStamps.current);
    }

    public setEnabledStateAtIndex(index: number, enabled: boolean, stamp: number): boolean {
        if (index < 0 || index >= this._entities.length) throw new Error("Index out of bounds");
        let boundary: number;
        if (enabled) {
            if (index < this._enabledCount) return false;
            boundary = this._enabledCount;
            this.swapDataAtIndices(index, boundary);
            this.setEnabledCount(boundary + 1);
        } else {
            if (index >= this._enabledCount) return false;
            boundary = this._enabledCount - 1;
            this.swapDataAtIndices(index, boundary);
            this.setEnabledCount(boundary);
        }
        this._lastStructuralChangeStamp = stamp;
        this.markAllColumnsAt(index, stamp);
        this.markAllColumnsAt(boundary, stamp);
        if (enabled) this._lastEntityAddedStamp = stamp;
        return true;
    }

    public isEntityEnabled(entity: Entity): boolean {
        const entityIndex = this.getIndexOfEntity(entity);
        if (entityIndex === undefined) throw new Error("invalid entity");
        return this.isEntityIndexEnabled(entityIndex);
    }

    public isEntityIndexEnabled(index: number): boolean {
        if (index < 0 || index >= this._entities.length) throw new Error("Index out of bounds");
        return index < this._enabledCount;
    }

    public getIndexOfEntity(entity: Entity): number | undefined {
        const row = getEntityRow(entity);
        if (row < 0 || row >= this._entities.length) return undefined;
        return this._entities[row] === entity ? row : undefined;
    }

    public getDataAtEntityUntracked(entity: Entity): Map<CT, ComponentOf<CT>> {
        const entityIndex = this.getIndexOfEntity(entity);
        if (entityIndex === undefined) throw new Error("invalid entity");
        return this.getDataAtIndexUntracked(entityIndex);
    }

    public getDataAtEntity(entity: Entity): Map<CT, ComponentOf<CT>> {
        const entityIndex = this.getIndexOfEntity(entity);
        if (entityIndex === undefined) throw new Error(`invalid entity ${getEntityName(entity) ?? entity}`);
        return this.getDataAtIndex(entityIndex);
    }

    public getDataAtIndexUntracked(index: number): Map<CT, ComponentOf<CT>> {
        const map = new Map<CT, ComponentOf<CT>>();
        this._uniqueTypes.forEach((type, idx) => {
            const comp = this._componentData[idx].get(index);
            if (comp !== undefined) map.set(type, comp);
        });
        return map;
    }

    public getDataAtIndex(index: number): Map<CT, ComponentOf<CT>> {
        const map = new Map<CT, ComponentOf<CT>>();
        const entity = this._entities[index];
        this._uniqueTypes.forEach((type, idx) => {
            const comp = this._componentData[idx].get(index);
            if (comp !== undefined) map.set(type, persistentTrackComponent(entity, comp));
        });
        return map;
    }

    public getEntityAtIndex(index: number): Entity {
        const entity = this._entities[index];
        if (entity === undefined) throw new Error("No entity found at index");
        return entity;
    }

    public get componentTypes(): readonly CT[] {
        return this._uniqueTypes;
    }

    public get entityHandles(): readonly Entity[] {
        return this._entities;
    }
}

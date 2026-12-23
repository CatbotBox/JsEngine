import {beforeEach, describe, expect, test} from "../testing/harness";
import {Dice} from "../testing/dice";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "./world";
import {Component} from "./component";
import type {EntityManager} from "./entityManager";
import {EntityQuery} from "./entityQuery";
import {Unchanged} from "./entityQueryStream";
import {EntityCommandBuffer} from "./entityCommandBuffer";
import {INCLUDING_DISABLED} from "./entityStreamOptions";
import type {EntityFilterOptions} from "./entityStreamOptions";
import type {Entity} from "./entity";
import {LocalPosition} from "../translation/localPosition";
import {LocalScale} from "../translation/localScale";
import {rowsChangedSince} from "./coreTestFixtures";

class Label extends Component {
    constructor(public x = 0, public y = 0, public z = 0) {
        super();
    }
}

type Valued = Component & {x: number, y: number, z: number};
type ValuedType = new (x: number, y: number, z: number) => Valued;

const COLUMN_TYPES = [LocalPosition, LocalScale] as const;
const TYPES: readonly ValuedType[] = [...COLUMN_TYPES, Label];
const SEED = 0x50a;
const STEPS = 400;
const MOST_ENTITIES = 40;
const BUFFERED_CHANCE = 0.5, CREATE_CHANCE = 0.4, HELD_CHANCE = 0.6, ENABLED_CHANCE = 0.8, REMOVE_CHANCE = 0.4;
const ENABLED_ONLY = {};

interface Held {
    readonly instance: Valued;
    value: number;
}

interface Row {
    enabled: boolean;
    readonly held: Map<ValuedType, Held>;
}

let world: World;
let em: EntityManager;

beforeEach(() => {
    world = new World({platform: new MemoryPlatform()});
    em = world.entityManager;
});

class StorageModel {
    private readonly dice = new Dice(SEED);
    private readonly rows = new Map<Entity, Row>();
    private readonly left: Held[] = [];
    private nextValue = 1;

    public step(): void {
        const {dice, rows} = this;
        if (rows.size === 0 || (rows.size < MOST_ENTITIES && dice.chance(CREATE_CHANCE))) {
            this.create();
            return;
        }
        const entity = dice.pick([...rows.keys()]), row = rows.get(entity)!;
        dice.pick([
            () => this.destroy(entity, row),
            () => this.changeTypes(entity, row),
            () => this.changeTypes(entity, row),
            () => this.replace(entity, row),
            () => this.toggle(entity, row),
            () => this.writeThroughHandles(row),
        ])();
    }

    public expectStored(): void {
        for (const [entity, row] of this.rows) {
            expect(em.isEnabled(entity)).toBe(row.enabled);
            for (const type of TYPES) {
                const held = row.held.get(type), stored = em.getComponent<Valued>(entity, type);
                expect(stored === undefined ? undefined : [stored.x, stored.y, stored.z]).toEqual(held === undefined ? undefined : valuesOf(held.value));
            }
        }
        for (const type of COLUMN_TYPES) {
            expect(columnOf(type, ENABLED_ONLY)).toEqual(this.expectedColumn(type, row => row.enabled));
            expect(columnOf(type, INCLUDING_DISABLED)).toEqual(this.expectedColumn(type, () => true));
        }
        for (const {instance, value} of this.left) expect([instance.x, instance.y, instance.z]).toEqual(valuesOf(value));
    }

    public destroyPositioned(): void {
        em.destroyQuery(new EntityQuery(world, [LocalPosition]) as never);
        for (const [entity, row] of this.rows) {
            expect(em.exists(entity)).toBe(!row.held.has(LocalPosition));
            if (row.held.has(LocalPosition)) this.forget(entity, row);
        }
    }

    private expectedColumn(type: ValuedType, include: (row: Row) => boolean): Map<Entity, number[]> {
        const column = new Map<Entity, number[]>();
        for (const [entity, row] of this.rows) {
            const held = row.held.get(type);
            if (held !== undefined && include(row)) column.set(entity, valuesOf(held.value));
        }
        return sorted(column);
    }

    private make(type: ValuedType): Held {
        const value = this.nextValue++;
        const [x, y, z] = valuesOf(value);
        return {instance: new type(x, y, z), value};
    }

    private write(change: (writer: EntityManager | EntityCommandBuffer) => void): void {
        if (!this.dice.chance(BUFFERED_CHANCE)) return change(em);
        const buffer = new EntityCommandBuffer();
        change(buffer);
        buffer.playback(em);
    }

    private create(): void {
        const held = new Map(TYPES.filter(() => this.dice.chance(HELD_CHANCE)).map((type): [ValuedType, Held] => [type, this.make(type)]));
        const enabled = this.dice.chance(ENABLED_CHANCE);
        this.write(writer => {
            const entity = writer.createEntity(undefined, [...held.values()].map(({instance}) => instance));
            if (!enabled) writer.setEnabledState(entity, enabled);
            this.rows.set(entity, {enabled, held});
        });
    }

    private destroy(entity: Entity, row: Row): void {
        this.write(writer => writer.destroyEntity(entity));
        this.forget(entity, row);
    }

    private forget(entity: Entity, row: Row): void {
        this.left.push(...row.held.values());
        this.rows.delete(entity);
    }

    private changeTypes(entity: Entity, row: Row): void {
        const removed = TYPES.filter(type => row.held.has(type) && this.dice.chance(REMOVE_CHANCE));
        const added = TYPES.filter(type => !row.held.has(type) && this.dice.chance(HELD_CHANCE)).map((type): [ValuedType, Held] => [type, this.make(type)]);
        this.write(writer => {
            for (const type of removed) writer.removeComponent(entity, type);
            writer.addComponents(entity, added.map(([, {instance}]) => instance));
        });
        for (const type of removed) this.left.push(row.held.get(type)!);
        for (const type of removed) row.held.delete(type);
        for (const [type, held] of added) row.held.set(type, held);
    }

    private replace(entity: Entity, row: Row): void {
        const type = this.dice.pick(TYPES), old = row.held.get(type);
        if (old === undefined) return;
        const held = this.make(type);
        this.write(writer => writer.setComponent(entity, held.instance));
        this.left.push(old);
        row.held.set(type, held);
    }

    private toggle(entity: Entity, row: Row): void {
        row.enabled = !row.enabled;
        this.write(writer => writer.setEnabledState(entity, row.enabled));
    }

    private writeThroughHandles(row: Row): void {
        const written = [...row.held.values()];
        if (this.left.length > 0) written.push(this.dice.pick(this.left));
        for (const held of written) {
            held.value = this.nextValue++;
            [held.instance.x, held.instance.y, held.instance.z] = valuesOf(held.value);
        }
    }
}

function valuesOf(value: number): [number, number, number] {
    return [value, -value, value / 2];
}

function sorted(column: Map<Entity, number[]>): Map<Entity, number[]> {
    return new Map([...column].sort(([a], [b]) => Number(a) - Number(b)));
}

function columnOf(type: ValuedType, options: EntityFilterOptions): Map<Entity, number[]> {
    const column = new Map<Entity, number[]>();
    new EntityQuery(world, [type]).stream({read: {c: type}}, options).consumeSpans(({start, end, cols, entities}) => {
        for (let i = start; i < end; i++) column.set(entities[i], [...cols.c!.subarray(i * 3, i * 3 + 3)]);
    });
    return sorted(column);
}

describe("component storage", () => {
    test("held instances, lookups and raw columns agree through creates, destroys, adds, removes, replacements and enabling, and an instance that left keeps its own values", () => {
        const model = new StorageModel();
        for (let step = 0; step < STEPS; step++) {
            if (step === STEPS / 2) model.destroyPositioned();
            else model.step();
            model.expectStored();
        }
    });
});

describe("consumeSpans", () => {
    test("a write to a raw column reaches the instances and wakes change filters unless its span returns Unchanged", () => {
        const entities = Array.from({length: 5}, (_, i) => em.createEntity(undefined, [new LocalPosition(i)]));
        const positions = new EntityQuery(world, [LocalPosition]);
        const mark = world.changeStamps.advance();

        positions.stream({write: {pos: LocalPosition}}).consumeSpans(() => Unchanged);
        expect(rowsChangedSince(world, mark, [LocalPosition])).toEqual([]);

        positions.stream({write: {pos: LocalPosition}}).consumeSpans(({start, end, cols}) => {
            for (let i = start; i < end; i++) cols.pos![i * 3 + 1] = cols.pos![i * 3] * 2;
        });
        expect(rowsChangedSince(world, mark, [LocalPosition])).toEqual(entities);
        expect(entities.map(e => em.getComponent<LocalPosition>(e, LocalPosition)!.y)).toEqual([0, 2, 4, 6, 8]);
    });

    test("components without a column come through stores, on the same rows as the columns and entities", () => {
        const labelled = [1, 2, 3].map(n => em.createEntity(undefined, [new LocalPosition(n), new Label(n * 10)]));
        em.createEntity(undefined, [new LocalPosition(4)]);
        const seen: unknown[] = [];
        new EntityQuery(world, [LocalPosition]).stream({read: {pos: LocalPosition}, optional: {label: Label}}, INCLUDING_DISABLED)
            .consumeSpans(({start, end, cols, stores, entities}) => {
                expect(cols.label).toBeUndefined();
                for (let i = start; i < end; i++) seen.push([labelled.indexOf(entities[i]), cols.pos![i * 3], (stores.label?.get(i) as Label | undefined)?.x]);
            });
        expect(seen).toEqual([[0, 1, 10], [1, 2, 20], [2, 3, 30], [-1, 4, undefined]]);
    });
});

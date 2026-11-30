import {deflateRawSync} from "node:zlib";
import {App, EntityQuery} from "../src/engine/core";
import type {Entity, World} from "../src/engine/core";
import {Input, Key, NO_MODIFIERS} from "../src/engine/input";
import {LocalPosition} from "../src/engine/translation";
import {Sprite} from "../src/engine/rendering/2d";
import {MemoryPlatform} from "../src/engine/testing/memoryPlatform";
import {nodePlatform} from "../src/hosts/terminal";
import {SWARM_PROJECT} from "../tests/support/demoProjects";
import {seededSwarmFiles} from "../tests/support/demoFrameHashLaunch";
import {pendingWorkSettled} from "../tests/support/demoFrameHashScripts";
import {Bullet, Enemy, Ship, Spark} from "../demo/swarm/scripts/components";
import {SwarmPhase, SwarmState} from "../demo/swarm/scripts/resources";
import {formatMs, median} from "./_harness";

const SEED = 20261113;
const MS_PER_SECOND = 1000;
const TICKS_PER_SECOND = 60;
const TICK_MS = MS_PER_SECOND / TICKS_PER_SECOND;
const MEASURED_WAVE = 10;
const SAFE_LIVES = 99;
const SPAWNED_FRACTION_BEFORE_MEASURING = 0.6;
const MAX_WAIT_SECONDS = 90;
const MAX_WAIT_TICKS = MAX_WAIT_SECONDS * TICKS_PER_SECOND;
const MEASURED_TICKS = 360;
const BOMB_TICK = 300;
const SNAPSHOT_INTERVALS_TICKS = [1, 2, 3];
const ACK_AGE_MS = 150;
const MIN_LAG_SNAPSHOTS = 1;
const HISTORY_TICKS = 12;
const FIRE_AND_MOVE_KEYS: readonly Key[] = [Key.Right, Key.Up, Key.A];

const POSITION_STEPS_PER_UNIT = 32;
const OPACITY_STEPS = 255;
const RGB_BYTES = 3;
const RAW_FLOAT_BYTES = 4;
const RAW_ID_BYTES = 4;
const RAW_PREFAB_BYTES = 2;
const RAW_HEADER_BYTES = 8;
const QUANTIZED_HEADER_BYTES = 4;
const VARINT_PAYLOAD_BITS = 7;
const VARINT_PAYLOAD_MASK = 0x7F;
const VARINT_CONTINUE = 0x80;
const BYTE_MASK = 0xFF;
const BITS_PER_BYTE = 8;
const NEW_GHOST_FLAG = 0x80;
const INITIAL_CAPACITY = 1024;
const INITIAL_WRITER_BYTES = 1 << 16;
const SORT_SLOT = 1 << 16;
const BYTES_PER_KB = 1024;
const KB_DECIMALS = 1;
const PERCENT = 100;
const SIZE_COLUMN_WIDTH = 14;
const BYTE_DECIMALS = 1;

const FIELD_X = 0;
const FIELD_Y = 1;
const FIELD_Z = 2;
const FIELD_HIT_POINTS = 3;
const FIELD_TINT = 4;
const FIELD_OPACITY = 5;
const FIELD_COUNT = 6;

const KIND_SHIP = 0;
const KIND_ENEMY = 1;
const KIND_BULLET = 2;
const KIND_SPARK = 3;
const KIND_NAMES = ["ship", "enemy", "bullet", "spark"];
const NO_EXCLUDED_KINDS = 0;
const SPARKS_EXCLUDED = 1 << KIND_SPARK;

const POSITION_MASK = (1 << FIELD_X) | (1 << FIELD_Y) | (1 << FIELD_Z);
const KIND_FIELD_MASKS = [
    POSITION_MASK | (1 << FIELD_OPACITY),
    POSITION_MASK | (1 << FIELD_HIT_POINTS) | (1 << FIELD_TINT),
    POSITION_MASK,
    POSITION_MASK | (1 << FIELD_TINT) | (1 << FIELD_OPACITY),
];

function log(message: string): void {
    process.stdout.write(message + "\n");
}

function fieldCount(mask: number): number {
    let count = 0;
    for (let field = 0; field < FIELD_COUNT; field++) if ((mask & (1 << field)) !== 0) count++;
    return count;
}

const RAW_BYTES_BY_KIND = KIND_FIELD_MASKS.map(mask => RAW_ID_BYTES + RAW_PREFAB_BYTES + fieldCount(mask) * RAW_FLOAT_BYTES);

class ByteWriter {
    public bytes = new Uint8Array(INITIAL_WRITER_BYTES);
    public length = 0;

    public reset(): void {
        this.length = 0;
    }

    public u8(value: number): void {
        if (this.length === this.bytes.length) this.grow();
        this.bytes[this.length++] = value & BYTE_MASK;
    }

    public varuint(value: number): void {
        while (value > VARINT_PAYLOAD_MASK) {
            this.u8((value & VARINT_PAYLOAD_MASK) | VARINT_CONTINUE);
            value >>>= VARINT_PAYLOAD_BITS;
        }
        this.u8(value);
    }

    public varint(value: number): void {
        this.varuint(((value << 1) ^ (value >> 31)) >>> 0);
    }

    public rgb(value: number): void {
        for (let byte = RGB_BYTES - 1; byte >= 0; byte--) this.u8(value >>> (byte * BITS_PER_BYTE));
    }

    public view(): Uint8Array {
        return this.bytes.subarray(0, this.length);
    }

    private grow(): void {
        const grown = new Uint8Array(this.bytes.length * 2);
        grown.set(this.bytes);
        this.bytes = grown;
    }
}

class Snapshot {
    public count = 0;
    public ids = new Int32Array(INITIAL_CAPACITY);
    public kinds = new Uint8Array(INITIAL_CAPACITY);
    public values = new Int32Array(INITIAL_CAPACITY * FIELD_COUNT);

    public ensureCapacity(count: number): void {
        if (count <= this.ids.length) return;
        let capacity = this.ids.length;
        while (capacity < count) capacity *= 2;
        const ids = this.ids, kinds = this.kinds, values = this.values;
        this.ids = new Int32Array(capacity);
        this.kinds = new Uint8Array(capacity);
        this.values = new Int32Array(capacity * FIELD_COUNT);
        this.ids.set(ids);
        this.kinds.set(kinds);
        this.values.set(values);
    }
}

class SnapshotGatherer {
    private readonly ships: EntityQuery;
    private readonly enemies: EntityQuery;
    private readonly bullets: EntityQuery;
    private readonly sparks: EntityQuery;
    private readonly idsByEntity = new Map<Entity, number>();
    private nextId = 1;
    private scratch = new Snapshot();
    private sortKeys = new Float64Array(INITIAL_CAPACITY);

    public constructor(world: World) {
        this.ships = new EntityQuery(world, [Ship, LocalPosition, Sprite]);
        this.enemies = new EntityQuery(world, [Enemy, LocalPosition, Sprite]);
        this.bullets = new EntityQuery(world, [Bullet, LocalPosition]);
        this.sparks = new EntityQuery(world, [Spark, LocalPosition, Sprite]);
    }

    public gatherInto(out: Snapshot): void {
        const scratch = this.scratch;
        scratch.count = 0;
        this.ships.stream({read: {position: LocalPosition, sprite: Sprite}}).consumeSpans(({start, end, entities, cols, stores}) => {
            const positions = cols.position!, sprites = stores.sprite!;
            for (let i = start; i < end; i++) {
                const row = this.pushRow(entities[i], KIND_SHIP, positions, i);
                scratch.values[row + FIELD_OPACITY] = Math.round((sprites.get(i) as Sprite).opacity * OPACITY_STEPS);
            }
        });
        this.enemies.stream({read: {position: LocalPosition, enemy: Enemy, sprite: Sprite}}).consumeSpans(({start, end, entities, cols, stores}) => {
            const positions = cols.position!, enemies = stores.enemy!, sprites = stores.sprite!;
            for (let i = start; i < end; i++) {
                const row = this.pushRow(entities[i], KIND_ENEMY, positions, i);
                scratch.values[row + FIELD_HIT_POINTS] = (enemies.get(i) as Enemy).hitPoints;
                scratch.values[row + FIELD_TINT] = (sprites.get(i) as Sprite).tint;
            }
        });
        this.bullets.stream({read: {position: LocalPosition}}).consumeSpans(({start, end, entities, cols}) => {
            const positions = cols.position!;
            for (let i = start; i < end; i++) this.pushRow(entities[i], KIND_BULLET, positions, i);
        });
        this.sparks.stream({read: {position: LocalPosition, sprite: Sprite}}).consumeSpans(({start, end, entities, cols, stores}) => {
            const positions = cols.position!, sprites = stores.sprite!;
            for (let i = start; i < end; i++) {
                const row = this.pushRow(entities[i], KIND_SPARK, positions, i);
                const sprite = sprites.get(i) as Sprite;
                scratch.values[row + FIELD_TINT] = sprite.tint;
                scratch.values[row + FIELD_OPACITY] = Math.round(sprite.opacity * OPACITY_STEPS);
            }
        });
        this.sortById(out);
    }

    private pushRow(entity: Entity, kind: number, positions: Float32Array, index: number): number {
        const scratch = this.scratch;
        let id = this.idsByEntity.get(entity);
        if (id === undefined) {
            id = this.nextId++;
            this.idsByEntity.set(entity, id);
        }
        scratch.ensureCapacity(scratch.count + 1);
        const slot = scratch.count++;
        scratch.ids[slot] = id;
        scratch.kinds[slot] = kind;
        const row = slot * FIELD_COUNT;
        const p = index * LocalPosition.f32Width;
        scratch.values.fill(0, row, row + FIELD_COUNT);
        scratch.values[row + FIELD_X] = Math.round(positions[p] * POSITION_STEPS_PER_UNIT);
        scratch.values[row + FIELD_Y] = Math.round(positions[p + 1] * POSITION_STEPS_PER_UNIT);
        scratch.values[row + FIELD_Z] = Math.round(positions[p + 2] * POSITION_STEPS_PER_UNIT);
        return row;
    }

    private sortById(out: Snapshot): void {
        const scratch = this.scratch, count = scratch.count;
        if (this.sortKeys.length < count) this.sortKeys = new Float64Array(count * 2);
        const keys = this.sortKeys.subarray(0, count);
        for (let slot = 0; slot < count; slot++) keys[slot] = scratch.ids[slot] * SORT_SLOT + slot;
        keys.sort();
        out.ensureCapacity(count);
        out.count = count;
        for (let sorted = 0; sorted < count; sorted++) {
            const slot = keys[sorted] % SORT_SLOT;
            out.ids[sorted] = scratch.ids[slot];
            out.kinds[sorted] = scratch.kinds[slot];
            out.values.set(scratch.values.subarray(slot * FIELD_COUNT, (slot + 1) * FIELD_COUNT), sorted * FIELD_COUNT);
        }
    }
}

function isExcluded(kind: number, excludedKinds: number): boolean {
    return (excludedKinds & (1 << kind)) !== 0;
}

function rawFullBytes(snapshot: Snapshot, excludedKinds: number): number {
    let bytes = RAW_HEADER_BYTES;
    for (let slot = 0; slot < snapshot.count; slot++) {
        const kind = snapshot.kinds[slot];
        if (!isExcluded(kind, excludedKinds)) bytes += RAW_BYTES_BY_KIND[kind];
    }
    return bytes;
}

function writeAbsoluteFields(writer: ByteWriter, values: Int32Array, row: number, mask: number): void {
    for (let field = FIELD_X; field <= FIELD_Z; field++) if ((mask & (1 << field)) !== 0) writer.varint(values[row + field]);
    if ((mask & (1 << FIELD_HIT_POINTS)) !== 0) writer.varuint(values[row + FIELD_HIT_POINTS]);
    if ((mask & (1 << FIELD_TINT)) !== 0) writer.rgb(values[row + FIELD_TINT]);
    if ((mask & (1 << FIELD_OPACITY)) !== 0) writer.u8(values[row + FIELD_OPACITY]);
}

function writeQuantizedFull(writer: ByteWriter, snapshot: Snapshot, excludedKinds: number): void {
    writer.reset();
    writer.varuint(snapshot.count);
    let previousId = 0;
    for (let slot = 0; slot < snapshot.count; slot++) {
        const kind = snapshot.kinds[slot];
        if (isExcluded(kind, excludedKinds)) continue;
        const id = snapshot.ids[slot];
        writer.varuint(id - previousId);
        previousId = id;
        writer.u8(kind);
        writeAbsoluteFields(writer, snapshot.values, slot * FIELD_COUNT, KIND_FIELD_MASKS[kind]);
    }
}

interface DeltaCounts {
    unchanged: number;
    matched: number;
}

function changedFieldMask(current: Snapshot, currentSlot: number, baseline: Snapshot, baselineSlot: number, kindMask: number): number {
    const row = currentSlot * FIELD_COUNT, baseRow = baselineSlot * FIELD_COUNT;
    let mask = 0;
    for (let field = 0; field < FIELD_COUNT; field++) {
        if ((kindMask & (1 << field)) !== 0 && current.values[row + field] !== baseline.values[baseRow + field]) mask |= 1 << field;
    }
    return mask;
}

function writeDeltaFields(writer: ByteWriter, current: Snapshot, currentSlot: number, baseline: Snapshot, baselineSlot: number, mask: number): void {
    const row = currentSlot * FIELD_COUNT, baseRow = baselineSlot * FIELD_COUNT;
    for (let field = FIELD_X; field <= FIELD_HIT_POINTS; field++) {
        if ((mask & (1 << field)) !== 0) writer.varint(current.values[row + field] - baseline.values[baseRow + field]);
    }
    if ((mask & (1 << FIELD_TINT)) !== 0) writer.rgb(current.values[row + FIELD_TINT]);
    if ((mask & (1 << FIELD_OPACITY)) !== 0) writer.u8(current.values[row + FIELD_OPACITY]);
}

function writeDelta(changes: ByteWriter, removals: ByteWriter, current: Snapshot, baseline: Snapshot, excludedKinds: number, counts: DeltaCounts): number {
    changes.reset();
    removals.reset();
    counts.unchanged = 0;
    counts.matched = 0;
    let base = 0, previousChangedId = 0, previousRemovedId = 0, changedCount = 0, removedCount = 0;
    for (let slot = 0; slot < current.count; slot++) {
        const id = current.ids[slot], kind = current.kinds[slot];
        while (base < baseline.count && baseline.ids[base] < id) {
            if (!isExcluded(baseline.kinds[base], excludedKinds)) {
                removals.varuint(baseline.ids[base] - previousRemovedId);
                previousRemovedId = baseline.ids[base];
                removedCount++;
            }
            base++;
        }
        if (isExcluded(kind, excludedKinds)) continue;
        const kindMask = KIND_FIELD_MASKS[kind];
        if (base < baseline.count && baseline.ids[base] === id) {
            counts.matched++;
            const mask = changedFieldMask(current, slot, baseline, base, kindMask);
            base++;
            if (mask === 0) {
                counts.unchanged++;
                continue;
            }
            changes.varuint(id - previousChangedId);
            changes.u8(mask);
            writeDeltaFields(changes, current, slot, baseline, base - 1, mask);
        } else {
            changes.varuint(id - previousChangedId);
            changes.u8(NEW_GHOST_FLAG);
            changes.u8(kind);
            writeAbsoluteFields(changes, current.values, slot * FIELD_COUNT, kindMask);
        }
        previousChangedId = id;
        changedCount++;
    }
    for (; base < baseline.count; base++) {
        if (isExcluded(baseline.kinds[base], excludedKinds)) continue;
        removals.varuint(baseline.ids[base] - previousRemovedId);
        previousRemovedId = baseline.ids[base];
        removedCount++;
    }
    return QUANTIZED_HEADER_BYTES + varuintBytes(changedCount) + changes.length + varuintBytes(removedCount) + removals.length;
}

function varuintBytes(value: number): number {
    let bytes = 1;
    while (value > VARINT_PAYLOAD_MASK) {
        value >>>= VARINT_PAYLOAD_BITS;
        bytes++;
    }
    return bytes;
}

function deflatedBytes(...parts: Uint8Array[]): number {
    let total = 0;
    for (const part of parts) total += part.length;
    const joined = new Uint8Array(total);
    let offset = 0;
    for (const part of parts) {
        joined.set(part, offset);
        offset += part.length;
    }
    return deflateRawSync(joined).length;
}

class SizeSeries {
    public readonly rawFull: number[] = [];
    public readonly quantizedFull: number[] = [];
    public readonly deltaPrevious: number[] = [];
    public readonly deltaAcked: number[] = [];
    public readonly deflatedFull: number[] = [];
    public readonly deflatedDeltaAcked: number[] = [];
    public readonly unchangedFraction: number[] = [];
}

class TimingSeries {
    public readonly gatherMs: number[] = [];
    public readonly fullMs: number[] = [];
    public readonly deltaMs: number[] = [];
    public readonly deflateMs: number[] = [];
    public readonly stepMs: number[] = [];
}

function kb(bytes: number): string {
    return (bytes / BYTES_PER_KB).toFixed(KB_DECIMALS);
}

function max(values: readonly number[]): number {
    return values.reduce((best, value) => Math.max(best, value), 0);
}

function lagSnapshots(intervalTicks: number): number {
    return Math.max(MIN_LAG_SNAPSHOTS, Math.round(ACK_AGE_MS / (intervalTicks * TICK_MS)));
}

function tap(input: Input, key: Key): void {
    input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
    input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
}

function hold(input: Input, keys: readonly Key[]): void {
    for (const key of keys) input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
}

async function startHeadlessSwarm(): Promise<World> {
    const platform = new MemoryPlatform({fileSource: seededSwarmFiles(nodePlatform().files, SEED)});
    const world = new App({platform}).createWorld();
    await SWARM_PROJECT.startProject(world, {directory: SWARM_PROJECT.directory, backendSystems: [], hostSchemas: SWARM_PROJECT.cells.schemas});
    return world;
}

async function reachMeasuredWave(world: World): Promise<SwarmState> {
    const input = world.resources.getOrCreate(Input);
    const state = world.resources.get(SwarmState);
    world.step(TICK_MS);
    tap(input, Key.Enter);
    world.step(TICK_MS);
    await pendingWorkSettled();
    world.step(TICK_MS);
    if (state.phase !== SwarmPhase.Playing) throw new Error(`Swarm did not start (${state.phase})`);
    state.wave = MEASURED_WAVE;
    state.lives = SAFE_LIVES;
    hold(input, FIRE_AND_MOVE_KEYS);
    for (let tick = 0; tick < MAX_WAIT_TICKS; tick++) {
        if (state.waveEnemyTarget > 0 && state.waveEnemiesSpawned >= state.waveEnemyTarget * SPAWNED_FRACTION_BEFORE_MEASURING) return state;
        world.step(TICK_MS);
    }
    throw new Error(`wave ${MEASURED_WAVE} did not spawn within ${MAX_WAIT_TICKS} ticks`);
}

async function main(): Promise<void> {
    const world = await startHeadlessSwarm();
    const state = await reachMeasuredWave(world);
    const input = world.resources.getOrCreate(Input);
    const gatherer = new SnapshotGatherer(world);
    const history = Array.from({length: HISTORY_TICKS}, () => new Snapshot());
    const full = new ByteWriter(), changes = new ByteWriter(), removals = new ByteWriter();
    const counts: DeltaCounts = {unchanged: 0, matched: 0};
    const variants = [NO_EXCLUDED_KINDS, SPARKS_EXCLUDED];
    const sizes = SNAPSHOT_INTERVALS_TICKS.map(() => variants.map(() => new SizeSeries()));
    const timing = new TimingSeries();
    const kindCounts = KIND_NAMES.map((): number[] => []);
    const peakKindCounts = KIND_NAMES.map(() => 0);

    for (let tick = 0; tick < MEASURED_TICKS; tick++) {
        if (tick === BOMB_TICK) tap(input, Key.Space);
        const stepStarted = performance.now();
        world.step(TICK_MS);
        timing.stepMs.push(performance.now() - stepStarted);

        const current = history[tick % HISTORY_TICKS];
        const gatherStarted = performance.now();
        gatherer.gatherInto(current);
        timing.gatherMs.push(performance.now() - gatherStarted);

        const perKind = KIND_NAMES.map(() => 0);
        for (let slot = 0; slot < current.count; slot++) perKind[current.kinds[slot]]++;
        for (let kind = 0; kind < perKind.length; kind++) {
            kindCounts[kind].push(perKind[kind]);
            peakKindCounts[kind] = Math.max(peakKindCounts[kind], perKind[kind]);
        }
        if (tick % TICKS_PER_SECOND === 0) {
            const lastAcked = sizes[SNAPSHOT_INTERVALS_TICKS.length - 1][0].deltaAcked;
            log(`tick ${tick}: phase ${state.phase}, wave ${state.wave}, spawned ${state.waveEnemiesSpawned}/${state.waveEnemyTarget}, kills ${state.kills}, `
                + `${KIND_NAMES.map((name, kind) => `${name} ${perKind[kind]}`).join(" ")}, step ${formatMs(timing.stepMs[tick])} ms, `
                + `last 20 Hz acked delta ${lastAcked.length === 0 ? "-" : kb(lastAcked[lastAcked.length - 1])} KB`);
        }

        const fullStarted = performance.now();
        writeQuantizedFull(full, current, NO_EXCLUDED_KINDS);
        timing.fullMs.push(performance.now() - fullStarted);

        SNAPSHOT_INTERVALS_TICKS.forEach((interval, intervalIndex) => {
            const ackLagTicks = interval * lagSnapshots(interval);
            if (tick % interval !== 0 || tick < ackLagTicks) return;
            const previous = history[(tick - interval) % HISTORY_TICKS];
            const acked = history[(tick - ackLagTicks) % HISTORY_TICKS];
            variants.forEach((excluded, variantIndex) => {
                const series = sizes[intervalIndex][variantIndex];
                series.rawFull.push(rawFullBytes(current, excluded));
                writeQuantizedFull(full, current, excluded);
                series.quantizedFull.push(QUANTIZED_HEADER_BYTES + full.length);
                series.deflatedFull.push(QUANTIZED_HEADER_BYTES + deflatedBytes(full.view()));
                series.deltaPrevious.push(writeDelta(changes, removals, current, previous, excluded, counts));
                series.unchangedFraction.push(counts.matched === 0 ? 0 : counts.unchanged / counts.matched);
                const deltaStarted = performance.now();
                const ackedBytes = writeDelta(changes, removals, current, acked, excluded, counts);
                if (intervalIndex === SNAPSHOT_INTERVALS_TICKS.length - 1 && variantIndex === 0) timing.deltaMs.push(performance.now() - deltaStarted);
                series.deltaAcked.push(ackedBytes);
                const deflateStarted = performance.now();
                series.deflatedDeltaAcked.push(QUANTIZED_HEADER_BYTES + deflatedBytes(changes.view(), removals.view()));
                if (intervalIndex === SNAPSHOT_INTERVALS_TICKS.length - 1 && variantIndex === 0) timing.deflateMs.push(performance.now() - deflateStarted);
            });
        });
    }

    log(`swarm wave ${state.wave}, headless (no renderer), seed ${SEED}, ${MEASURED_TICKS} ticks at ${TICKS_PER_SECOND} Hz, bomb at tick ${BOMB_TICK}`);
    log(`ghosts per tick (median / peak): ${KIND_NAMES.map((name, kind) => `${name} ${median(kindCounts[kind])} / ${peakKindCounts[kind]}`).join(", ")}`);
    log(`position quantization 1/${POSITION_STEPS_PER_UNIT} unit, opacity ${OPACITY_STEPS} steps, acked baseline ${ACK_AGE_MS} ms old`);
    log("");
    log("sizes per snapshot in KB, median / peak; KB/s = acked delta x snapshot rate");
    log("rate   variant     raw full      quant full    deflate full  delta prev    delta acked   deflate acked  unchanged  KB/s acked");
    SNAPSHOT_INTERVALS_TICKS.forEach((interval, intervalIndex) => {
        const snapshotsPerSecond = TICKS_PER_SECOND / interval;
        variants.forEach((excluded, variantIndex) => {
            const series = sizes[intervalIndex][variantIndex];
            const name = excluded === NO_EXCLUDED_KINDS ? "all ghosts" : "no sparks ";
            const pair = (values: number[]) => `${kb(median(values))} / ${kb(max(values))}`.padEnd(SIZE_COLUMN_WIDTH);
            log(`${String(snapshotsPerSecond).padStart(2)} Hz  ${name}  ${pair(series.rawFull)}${pair(series.quantizedFull)}${pair(series.deflatedFull)}`
                + `${pair(series.deltaPrevious)}${pair(series.deltaAcked)}${pair(series.deflatedDeltaAcked)} `
                + `${(median(series.unchangedFraction) * PERCENT).toFixed(0).padStart(4)} %     `
                + `${kb(median(series.deltaAcked) * snapshotsPerSecond)} / ${kb(max(series.deltaAcked) * snapshotsPerSecond)}`);
        });
    });
    const enemiesMedian = median(kindCounts[KIND_ENEMY]);
    const slowest = sizes[SNAPSHOT_INTERVALS_TICKS.length - 1][1];
    log(`bytes per ghost, no sparks at ${TICKS_PER_SECOND / SNAPSHOT_INTERVALS_TICKS[SNAPSHOT_INTERVALS_TICKS.length - 1]} Hz (median enemies ${enemiesMedian}): `
        + `raw full ${(median(slowest.rawFull) / enemiesMedian).toFixed(BYTE_DECIMALS)}, quant full ${(median(slowest.quantizedFull) / enemiesMedian).toFixed(BYTE_DECIMALS)}, `
        + `acked delta ${(median(slowest.deltaAcked) / enemiesMedian).toFixed(BYTE_DECIMALS)}`);
    log("");
    log(`step (headless sim) median ${formatMs(median(timing.stepMs))} ms, max ${formatMs(max(timing.stepMs))} ms`);
    log(`gather median ${formatMs(median(timing.gatherMs))} ms, full encode median ${formatMs(median(timing.fullMs))} ms, `
        + `acked delta encode median ${formatMs(median(timing.deltaMs))} ms, max ${formatMs(max(timing.deltaMs))} ms, `
        + `deflate of it median ${formatMs(median(timing.deflateMs))} ms (one client)`);
}

void main();

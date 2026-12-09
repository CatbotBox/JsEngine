import type {Component} from "../core/component";
import {ACTION_HELD, ACTION_VALUE_STEPS} from "./actionInput";
import type {ReadonlyActionInput} from "./actionInput";
import {ACTION_INPUT_COMMAND_INDEX, FIRST_COMPONENT_COMMAND_INDEX} from "./inputCommandLayout";
import type {InputCommandLayout} from "./inputCommandLayout";
import type {InputMapActionOrder} from "./inputMapActionOrder";
import {NetworkByteReader, NetworkByteWriter} from "./networkBytes";
import {NO_NETWORK_ID} from "./networkId";
import {decodeReplicatedComponentSlots, encodeReplicatedComponent} from "./replicatedFieldCodec";
import type {ReplicatedComponentLayout} from "./replicationLayout";

export const FIRST_INPUT_TICK = 1;
export const VIEW_TICK_STEPS_PER_TICK = 16;
export const NO_VIEW_TICK = 0;

export function quantizedViewTick(clockTick: number): number {
    const steps = Math.round(clockTick * VIEW_TICK_STEPS_PER_TICK);
    return steps > NO_VIEW_STEPS ? steps / VIEW_TICK_STEPS_PER_TICK : NO_VIEW_TICK;
}

export interface InputCommandSink {
    actionInput(ghostId: number, held: Uint8Array, values: Uint8Array, actionCount: number): void;

    component(component: ReplicatedComponentLayout, ghostId: number, slots: Float64Array): void;
}

type ActionBit = (input: ReadonlyActionInput, action: number) => boolean;

const INPUT_COMMANDS_LABEL = "InputCommands";
const INITIAL_CAPACITY_BYTES = 256;
const BITS_PER_BYTE = 8;
const NO_BITS = 0;
const LOWEST_BIT = 1;
const BIT_CLEAR = 0;
const NO_SECTION = -1;
const NO_VALUE = 0;
const NO_TICK = 0;
const NO_VIEW_STEPS = 0;
const NO_ACTIONS = 0;
const HELD_MASK_NAME = "held";
const EXPLICIT_VALUE_MASK_NAME = "explicit value";

export function impliedActionValue(held: boolean): number {
    return held ? ACTION_VALUE_STEPS : NO_VALUE;
}

function isHeld(input: ReadonlyActionInput, action: number): boolean {
    return input.held[action] === ACTION_HELD;
}

function valueAt(input: ReadonlyActionInput, action: number): number {
    return action < input.values.length ? input.values[action] : NO_VALUE;
}

function hasExplicitValue(input: ReadonlyActionInput, action: number): boolean {
    return valueAt(input, action) !== impliedActionValue(isHeld(input, action));
}

export class InputCommandWriter {
    private readonly writer = new NetworkByteWriter(INITIAL_CAPACITY_BYTES);

    public begin(tick: number, ackedSnapshotTick: number, viewTick: number, sectionCount: number): void {
        if (tick < FIRST_INPUT_TICK) throw new RangeError(`InputCommandWriter: input tick ${tick} is before the first tick ${FIRST_INPUT_TICK}`);
        const writer = this.writer;
        writer.reset();
        writer.varuint(tick);
        writer.varuint(ackedSnapshotTick);
        writer.varuint(Math.round(viewTick * VIEW_TICK_STEPS_PER_TICK));
        writer.varuint(sectionCount);
    }

    public actionInputSection(actionCount: number, entryCount: number): void {
        const writer = this.writer;
        writer.varuint(ACTION_INPUT_COMMAND_INDEX);
        writer.varuint(actionCount);
        writer.varuint(entryCount);
    }

    public actionInput(ghostId: number, input: ReadonlyActionInput, order: InputMapActionOrder): void {
        const writer = this.writer;
        writer.varuint(ghostId);
        this.mask(input, order, isHeld);
        this.mask(input, order, hasExplicitValue);
        for (let i = 0; i < order.count; i++) {
            const action = order.handleAt(i);
            if (hasExplicitValue(input, action)) writer.u8(valueAt(input, action));
        }
    }

    public componentSection(component: ReplicatedComponentLayout, entryCount: number): void {
        this.writer.varuint(FIRST_COMPONENT_COMMAND_INDEX + component.index);
        this.writer.varuint(entryCount);
    }

    public component(ghostId: number, component: ReplicatedComponentLayout, instance: Component): void {
        this.writer.varuint(ghostId);
        encodeReplicatedComponent(this.writer, component, instance);
    }

    public finish(): Uint8Array {
        return this.writer.bytes();
    }

    private mask(input: ReadonlyActionInput, order: InputMapActionOrder, bitOf: ActionBit): void {
        const count = order.count;
        for (let first = 0; first < count; first += BITS_PER_BYTE) {
            let byte = NO_BITS;
            for (let bit = 0; bit < BITS_PER_BYTE && first + bit < count; bit++) {
                if (bitOf(input, order.handleAt(first + bit))) byte |= LOWEST_BIT << bit;
            }
            this.writer.u8(byte);
        }
    }
}

export class InputCommandReader {
    private readonly reader = new NetworkByteReader(INPUT_COMMANDS_LABEL);
    private held = new Uint8Array(NO_ACTIONS);
    private explicit = new Uint8Array(NO_ACTIONS);
    private values = new Uint8Array(NO_ACTIONS);
    private slots = new Float64Array(NO_ACTIONS);
    private _tick = NO_TICK;
    private _ackedSnapshotTick = NO_TICK;
    private _viewTick = NO_VIEW_TICK;

    public get tick(): number {
        return this._tick;
    }

    public get ackedSnapshotTick(): number {
        return this._ackedSnapshotTick;
    }

    public get viewTick(): number {
        return this._viewTick;
    }

    public read(body: Uint8Array, layout: InputCommandLayout, sink: InputCommandSink | undefined): void {
        const reader = this.reader;
        reader.reset(body);
        const tick = reader.varuint();
        if (tick < FIRST_INPUT_TICK) throw reader.malformed(`names input tick ${tick}, before the first tick ${FIRST_INPUT_TICK}`);
        this._tick = tick;
        this._ackedSnapshotTick = reader.varuint();
        this._viewTick = reader.varuint() / VIEW_TICK_STEPS_PER_TICK;
        let previous = NO_SECTION;
        for (let n = reader.varuint(); n > 0; n--) {
            const index = reader.varuint();
            if (index <= previous) throw reader.malformed(`lists input command ${index} after input command ${previous}; they must increase`);
            if (index >= layout.commandKindCount) throw reader.malformed(`names input command ${index}, but this side has ${layout.commandKindCount}`);
            previous = index;
            if (index === ACTION_INPUT_COMMAND_INDEX) this.readActionInputs(layout, sink);
            else this.readComponents(layout.components[index - FIRST_COMPONENT_COMMAND_INDEX], sink);
        }
        reader.finish();
    }

    private readActionInputs(layout: InputCommandLayout, sink: InputCommandSink | undefined): void {
        const reader = this.reader;
        const actionCount = reader.varuint();
        if (actionCount !== layout.actionCount) {
            throw reader.malformed(`carries ${actionCount} input actions, but this side's InputMap has ${layout.actionCount}`);
        }
        this.sizeActionScratch(actionCount);
        const held = this.held, explicit = this.explicit, values = this.values;
        for (let n = reader.varuint(); n > 0; n--) {
            const ghostId = this.readGhostId();
            this.readMask(held, actionCount, HELD_MASK_NAME);
            this.readMask(explicit, actionCount, EXPLICIT_VALUE_MASK_NAME);
            for (let i = 0; i < actionCount; i++) values[i] = explicit[i] === BIT_CLEAR ? impliedActionValue(held[i] === ACTION_HELD) : reader.u8();
            sink?.actionInput(ghostId, held, values, actionCount);
        }
    }

    private readComponents(component: ReplicatedComponentLayout, sink: InputCommandSink | undefined): void {
        const reader = this.reader;
        if (this.slots.length < component.slotCount) this.slots = new Float64Array(component.slotCount);
        const slots = this.slots;
        for (let n = reader.varuint(); n > 0; n--) {
            const ghostId = this.readGhostId();
            decodeReplicatedComponentSlots(reader, component, slots, 0);
            sink?.component(component, ghostId, slots);
        }
    }

    private readGhostId(): number {
        const ghostId = this.reader.varuint();
        if (ghostId === NO_NETWORK_ID) throw this.reader.malformed(`names ghost ${NO_NETWORK_ID}, which no ghost has`);
        return ghostId;
    }

    private readMask(target: Uint8Array, actionCount: number, name: string): void {
        const reader = this.reader;
        for (let first = 0; first < actionCount; first += BITS_PER_BYTE) {
            const byte = reader.u8();
            for (let bit = 0; bit < BITS_PER_BYTE; bit++) {
                const action = first + bit, set = (byte >>> bit) & LOWEST_BIT;
                if (action < actionCount) target[action] = set;
                else if (set !== BIT_CLEAR) throw reader.malformed(`sets ${name} bit ${action}, but it carries ${actionCount} input actions`);
            }
        }
    }

    private sizeActionScratch(actionCount: number): void {
        if (this.held.length >= actionCount) return;
        this.held = new Uint8Array(actionCount);
        this.explicit = new Uint8Array(actionCount);
        this.values = new Uint8Array(actionCount);
    }
}

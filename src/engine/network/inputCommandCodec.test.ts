import {describe, expect, test} from "../testing/harness";
import {Component} from "../core";
import {Input} from "../input/input";
import {inputMapOf} from "../input/inputMapDefinitions";
import type {InputMap} from "../input/inputMap";
import {Key} from "../input/key";
import {componentSchema} from "../scene/componentSchemaBuilder";
import {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import {ACTION_HELD, ACTION_VALUE_STEPS, ActionInput, actionInputHeld, actionInputValue, sizeActionInput} from "./actionInput";
import {InputCommandReader, InputCommandWriter, NO_VIEW_TICK, quantizedViewTick, VIEW_TICK_STEPS_PER_TICK} from "./inputCommandCodec";
import {inputCommandLayoutOf} from "./inputCommandLayout";
import type {InputCommandLayout} from "./inputCommandLayout";
import {InputCommandStage, NO_STAGED_TICK} from "./inputCommandStage";
import {InputMapActionOrder} from "./inputMapActionOrder";
import {NetworkByteWriter} from "./networkBytes";
import {MalformedNetworkMessageError} from "./networkMessages";
import {writeStagedActionInput, writeStagedComponentInput} from "./stagedInputs";

const STEER_STEP = 0.25;
const TICK = 300;
const ACKED_SNAPSHOT_TICK = 297;
const SHIP_ID = 5;
const DRONE_ID = 140;
const HALF_VALUE_STEPS = 128;
const THIRD_VALUE_STEPS = 85;
const TURN = 1.3;
const QUANTIZED_TURN = 1.25;
const NO_SECTIONS = 0;
const ONE_SECTION = 1;
const TWO_SECTIONS = 2;
const ONE_ENTRY = 1;
const TWO_ENTRIES = 2;
const ACTION_INPUT_SECTION = 0;
const STEER_SECTION = 1;
const UNKNOWN_SECTION = 2;
const WRONG_ACTION_COUNT = 3;
const STRAY_HELD_BYTE = 0b10000;
const NO_GHOST = 0;
const NO_ACK = 0;
const OUT_OF_RANGE_BOOLEAN = 2;
const TRAILING_BYTE = 9;
const MAP_ORDER = {up: {keys: [Key.W]}, down: {keys: [Key.S]}, fire: {keys: [Key.Space]}, aim: {keys: [Key.E]}};
const RESOLVED_FIRST_ON_THE_READING_SIDE = ["fire", "aim"];
const UP = 0;
const DOWN = 1;
const AIM = 3;
const ACTION_COUNT = 4;
const NO_VIEW_STEPS = 0;
const VIEW_CLOCK_TICK = 291.37;
const QUANTIZED_VIEW_CLOCK_TICK = 291.375;
const WHOLE_CLOCK_TICK = 120;
const BELOW_HALF_A_STEP = 0.03;
const NEGATIVE_CLOCK_TICK = -4.5;
const ONE_STEP_TICKS = 1 / VIEW_TICK_STEPS_PER_TICK;
const EXPECTED_BODY_BYTES = 16;

class Steer extends Component {
    public static readonly isInputCommand = true;

    public turn = 0;
    public brake = false;
}

function steerRegistry(): ComponentSchemaRegistry {
    const registry = new ComponentSchemaRegistry();
    registry.register(componentSchema(Steer, "Steer").number("turn").replicated({quantizeStep: STEER_STEP}).boolean("brake").replicated().build());
    return registry;
}

interface Side {
    readonly input: Input;
    readonly order: InputMapActionOrder;
}

function sideOf(map: InputMap, resolvedFirst: readonly string[] = []): Side {
    const input = new Input();
    input.useInputMap(map);
    for (const name of resolvedFirst) input.action(name);
    const order = new InputMapActionOrder();
    order.bind(input, map);
    return {input, order};
}

function actionInputOf(side: Side, held: readonly string[], values: Readonly<Record<string, number>>): ActionInput {
    const actionInput = new ActionInput();
    sizeActionInput(actionInput, side.input.actionCount);
    for (const name of held) {
        actionInput.held[side.input.action(name)] = ACTION_HELD;
        actionInput.values[side.input.action(name)] = ACTION_VALUE_STEPS;
    }
    for (const name of Object.keys(values)) actionInput.values[side.input.action(name)] = values[name];
    return actionInput;
}

function failureOf(read: () => void): string {
    try {
        read();
    } catch (error) {
        expect(error instanceof MalformedNetworkMessageError).toBe(true);
        return (error as Error).message;
    }
    return "(no error)";
}

function readerFailure(bytes: readonly number[], layout: InputCommandLayout): string {
    return failureOf(() => new InputCommandReader().read(new Uint8Array(bytes), layout, undefined));
}

describe("input command codec", () => {
    test("ActionInput travels in InputMap order and lands in the reading world's own handles", () => {
        const map = inputMapOf(MAP_ORDER);
        const layout = inputCommandLayoutOf(steerRegistry(), map);
        const writing = sideOf(map), reading = sideOf(map, RESOLVED_FIRST_ON_THE_READING_SIDE);
        expect(writing.input.action("fire")).not.toBe(reading.input.action("fire"));
        const writer = new InputCommandWriter();
        writer.begin(TICK, ACKED_SNAPSHOT_TICK, NO_VIEW_TICK, ONE_SECTION);
        writer.actionInputSection(writing.order.count, TWO_ENTRIES);
        writer.actionInput(SHIP_ID, actionInputOf(writing, ["up", "fire"], {aim: HALF_VALUE_STEPS}), writing.order);
        writer.actionInput(DRONE_ID, actionInputOf(writing, ["down"], {fire: THIRD_VALUE_STEPS}), writing.order);
        const body = writer.finish().slice();
        const reader = new InputCommandReader(), stage = new InputCommandStage();
        stage.stage(reader, body, layout);
        expect([reader.tick, reader.ackedSnapshotTick, stage.tick]).toEqual([TICK, ACKED_SNAPSHOT_TICK, TICK]);
        const ship = new ActionInput(), drone = new ActionInput();
        expect(writeStagedActionInput(stage.actionInputOf(SHIP_ID)!, ship, reading.order, reading.input.actionCount)).toBe(true);
        expect(writeStagedActionInput(stage.actionInputOf(SHIP_ID)!, ship, reading.order, reading.input.actionCount)).toBe(false);
        writeStagedActionInput(stage.actionInputOf(DRONE_ID)!, drone, reading.order, reading.input.actionCount);
        const held = (input: ActionInput) => ["up", "down", "fire", "aim"].map(name => actionInputHeld(input, reading.input.action(name)));
        const values = (input: ActionInput) => ["up", "down", "fire", "aim"].map(name => actionInputValue(input, reading.input.action(name)) * ACTION_VALUE_STEPS);
        expect([held(ship), values(ship)]).toEqual([[true, false, true, false], [ACTION_VALUE_STEPS, 0, ACTION_VALUE_STEPS, HALF_VALUE_STEPS]]);
        expect([held(drone), values(drone)]).toEqual([[false, true, false, false], [0, ACTION_VALUE_STEPS, THIRD_VALUE_STEPS, 0]]);
    });

    test("an ActionInput entry is a held mask, an explicit-value mask and one byte per explicit value", () => {
        const map = inputMapOf(MAP_ORDER);
        const side = sideOf(map);
        const writer = new InputCommandWriter();
        writer.begin(TICK, NO_ACK, NO_VIEW_TICK, ONE_SECTION);
        writer.actionInputSection(side.order.count, ONE_ENTRY);
        writer.actionInput(SHIP_ID, actionInputOf(side, ["up", "aim"], {down: HALF_VALUE_STEPS, aim: THIRD_VALUE_STEPS}), side.order);
        const heldMask = (1 << UP) | (1 << AIM), explicitMask = (1 << DOWN) | (1 << AIM);
        expect(Array.from(writer.finish())).toEqual([0xac, 0x02, NO_ACK, NO_VIEW_STEPS, ONE_SECTION, ACTION_INPUT_SECTION, ACTION_COUNT, ONE_ENTRY, SHIP_ID, heldMask, explicitMask, HALF_VALUE_STEPS, THIRD_VALUE_STEPS]);
    });

    test("an input-command component travels with its replicated fields only, quantized", () => {
        const layout = inputCommandLayoutOf(steerRegistry(), undefined);
        const steer = new Steer();
        steer.turn = TURN;
        steer.brake = true;
        const writer = new InputCommandWriter();
        writer.begin(TICK, NO_ACK, NO_VIEW_TICK, ONE_SECTION);
        writer.componentSection(layout.components[0], ONE_ENTRY);
        writer.component(SHIP_ID, layout.components[0], steer);
        const stage = new InputCommandStage();
        stage.stage(new InputCommandReader(), writer.finish().slice(), layout);
        const applied = new Steer();
        writeStagedComponentInput(stage.componentInputOf(0, SHIP_ID)!, layout.components[0], applied);
        expect([applied.turn, applied.brake]).toEqual([QUANTIZED_TURN, true]);
        expect(stage.componentInputOf(0, DRONE_ID)).toBeUndefined();
    });

    test("staging a later command drops the entries it no longer names", () => {
        const map = inputMapOf(MAP_ORDER);
        const layout = inputCommandLayoutOf(steerRegistry(), map), side = sideOf(map);
        const writer = new InputCommandWriter(), reader = new InputCommandReader(), stage = new InputCommandStage();
        writer.begin(TICK, NO_ACK, NO_VIEW_TICK, TWO_SECTIONS);
        writer.actionInputSection(side.order.count, TWO_ENTRIES);
        writer.actionInput(SHIP_ID, actionInputOf(side, ["up"], {}), side.order);
        writer.actionInput(DRONE_ID, actionInputOf(side, ["down"], {}), side.order);
        writer.componentSection(layout.components[0], ONE_ENTRY);
        writer.component(SHIP_ID, layout.components[0], new Steer());
        stage.stage(reader, writer.finish().slice(), layout);
        writer.begin(TICK + 1, NO_ACK, NO_VIEW_TICK, ONE_SECTION);
        writer.actionInputSection(side.order.count, ONE_ENTRY);
        writer.actionInput(DRONE_ID, actionInputOf(side, ["fire"], {}), side.order);
        stage.stage(reader, writer.finish().slice(), layout);
        expect([stage.actionInputOf(SHIP_ID), stage.componentInputOf(0, SHIP_ID)]).toEqual([undefined, undefined]);
        expect(Array.from(stage.actionInputOf(DRONE_ID)!.held.subarray(0, ACTION_COUNT))).toEqual([0, 0, ACTION_HELD, 0]);
        writer.begin(TICK + 2, NO_ACK, NO_VIEW_TICK, NO_SECTIONS);
        stage.stage(reader, writer.finish().slice(), layout);
        expect(stage.actionInputOf(DRONE_ID)).toBeUndefined();
    });

    test("malformed bodies name what is wrong", () => {
        const layout = inputCommandLayoutOf(steerRegistry(), inputMapOf(MAP_ORDER));
        expect(readerFailure([0, NO_ACK, NO_VIEW_STEPS, NO_SECTIONS], layout)).toBe("a 4-byte InputCommands names input tick 0, before the first tick 1");
        expect(readerFailure([1, NO_ACK, NO_VIEW_STEPS, TWO_SECTIONS, STEER_SECTION, 0, ACTION_INPUT_SECTION], layout))
            .toBe("a 7-byte InputCommands lists input command 0 after input command 1; they must increase");
        expect(readerFailure([1, NO_ACK, NO_VIEW_STEPS, ONE_SECTION, UNKNOWN_SECTION, 0], layout)).toBe("a 6-byte InputCommands names input command 2, but this side has 2");
        expect(readerFailure([1, NO_ACK, NO_VIEW_STEPS, ONE_SECTION, ACTION_INPUT_SECTION, WRONG_ACTION_COUNT, 0], layout))
            .toBe("a 7-byte InputCommands carries 3 input actions, but this side's InputMap has 4");
        expect(readerFailure([1, NO_ACK, NO_VIEW_STEPS, ONE_SECTION, ACTION_INPUT_SECTION, ACTION_COUNT, ONE_ENTRY, NO_GHOST, 0, 0], layout))
            .toBe("a 10-byte InputCommands names ghost 0, which no ghost has");
        expect(readerFailure([1, NO_ACK, NO_VIEW_STEPS, ONE_SECTION, ACTION_INPUT_SECTION, ACTION_COUNT, ONE_ENTRY, SHIP_ID, STRAY_HELD_BYTE, 0], layout))
            .toBe("a 10-byte InputCommands sets held bit 4, but it carries 4 input actions");
        expect(readerFailure([1, NO_ACK, NO_VIEW_STEPS, ONE_SECTION, ACTION_INPUT_SECTION, ACTION_COUNT, ONE_ENTRY, SHIP_ID, 0, 1 << UP], layout))
            .toBe("a 10-byte InputCommands is truncated at byte 10");
        expect(readerFailure([1, NO_ACK, NO_VIEW_STEPS, ONE_SECTION, STEER_SECTION, ONE_ENTRY, SHIP_ID, 0, OUT_OF_RANGE_BOOLEAN], layout))
            .toBe("a 9-byte InputCommands holds 2 for the boolean Steer.brake");
        expect(readerFailure([1, NO_ACK, NO_VIEW_STEPS, NO_SECTIONS, TRAILING_BYTE], layout)).toBe("a 5-byte InputCommands has 1 trailing bytes");
    });

    test("the view tick travels after the acked snapshot tick in sixteenths of a tick, and a body without one reads back as none", () => {
        const layout = inputCommandLayoutOf(steerRegistry(), undefined);
        const viewTick = quantizedViewTick(VIEW_CLOCK_TICK);
        expect(viewTick).toBe(QUANTIZED_VIEW_CLOCK_TICK);
        const writer = new InputCommandWriter(), reader = new InputCommandReader(), stage = new InputCommandStage();
        writer.begin(TICK, ACKED_SNAPSHOT_TICK, viewTick, NO_SECTIONS);
        const body = writer.finish().slice();
        const expected = new NetworkByteWriter(EXPECTED_BODY_BYTES);
        expected.varuint(TICK);
        expected.varuint(ACKED_SNAPSHOT_TICK);
        expected.varuint(QUANTIZED_VIEW_CLOCK_TICK * VIEW_TICK_STEPS_PER_TICK);
        expected.varuint(NO_SECTIONS);
        expect(Array.from(body)).toEqual(Array.from(expected.bytes()));
        stage.stage(reader, body, layout);
        expect([reader.tick, reader.ackedSnapshotTick, reader.viewTick, stage.viewTick]).toEqual([TICK, ACKED_SNAPSHOT_TICK, viewTick, viewTick]);
        writer.begin(TICK + 1, ACKED_SNAPSHOT_TICK, NO_VIEW_TICK, NO_SECTIONS);
        stage.stage(reader, writer.finish().slice(), layout);
        expect([reader.viewTick, stage.viewTick]).toEqual([NO_VIEW_TICK, NO_VIEW_TICK]);
        stage.stage(reader, body, layout);
        stage.clear();
        expect([stage.tick, stage.viewTick]).toEqual([NO_STAGED_TICK, NO_VIEW_TICK]);
    });

    test("a clock tick quantizes to the nearest sixteenth, and a clock that rounds to tick 0 or below has no view tick", () => {
        expect(quantizedViewTick(VIEW_CLOCK_TICK)).toBe(QUANTIZED_VIEW_CLOCK_TICK);
        expect(quantizedViewTick(WHOLE_CLOCK_TICK)).toBe(WHOLE_CLOCK_TICK);
        expect([quantizedViewTick(NO_VIEW_TICK), quantizedViewTick(BELOW_HALF_A_STEP), quantizedViewTick(NEGATIVE_CLOCK_TICK)]).toEqual([NO_VIEW_TICK, NO_VIEW_TICK, NO_VIEW_TICK]);
        expect(quantizedViewTick(ONE_STEP_TICKS)).toBe(ONE_STEP_TICKS);
    });
});

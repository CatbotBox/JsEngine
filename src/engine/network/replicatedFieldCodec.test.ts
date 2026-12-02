import {describe, expect, test} from "../testing/harness";
import {Component} from "../core";
import {ComponentType} from "../core/componentType";
import {asFloat32Array, Vec2, Vec3, Vec4} from "../math/types/vec";
import {TextColor} from "../rendering/textColor";
import {componentSchema} from "../scene/componentSchemaBuilder";
import {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import {registerEngineComponentSchemas} from "../scene/engineComponentSchemas";
import type {Int} from "../scene/fieldTypeAliases";
import {LocalPosition} from "../translation/localPosition";
import {MAX_VARINT, NetworkByteReader, NetworkByteWriter} from "./networkBytes";
import {MalformedNetworkMessageError} from "./networkMessages";
import {interpolateReplicatedComponentSlots, readReplicatedComponentSlots, writeReplicatedComponentSlots} from "./replicatedComponentSlots";
import {
    decodeReplicatedComponent,
    decodeReplicatedComponentSlots,
    decodeReplicatedComponentWire,
    decodeReplicatedSlotDelta,
    encodeReplicatedComponent,
    encodeReplicatedComponentWire,
    encodeReplicatedSlotDelta,
    readReplicatedComponentWire,
    wireToReplicatedSlots,
} from "./replicatedFieldCodec";
import {replicatedComponentDiffers, replicatedSlotDiffers} from "./replicatedValueDiff";
import {replicationLayoutOf} from "./replicationLayout";
import type {ReplicatedComponentLayout} from "./replicationLayout";

const Mood = {Calm: "calm", Angry: "angry"} as const;
type Mood = typeof Mood[keyof typeof Mood];

const STEP = 0.25;
const LABEL = "test bytes";
const SLOT_OFFSET = 3;
const SLOTS_LENGTH = 32;
const TOLERANCE_DIGITS = 6;
const HALF_SQRT2 = Math.SQRT1_2;
const SIN_EIGHTH_TURN_HALF = Math.sin(Math.PI / 8);
const COS_EIGHTH_TURN_HALF = Math.cos(Math.PI / 8);
const PALETTE_INDEX = 200;
const RGB = 0x123456;
const INVALID_BOOLEAN_BYTE = 2;
const FLAG_BYTE = 7;
const MOOD_BYTE = 8;
const POSITION_SLOTS = 3;

class Everything extends Component {
    public amount = 0;
    public stepped = 0;
    public count: Int = 0;
    public flag = false;
    public mood: Mood = Mood.Calm;
    public readonly offset = Vec2.alloc();
    public readonly position = Vec3.alloc();
    public readonly rotation = Vec4.alloc(0, 0, 0, 1);
    public tint = 0;
    public ink: TextColor = TextColor.DEFAULT;
}

function everythingLayout(): ReplicatedComponentLayout {
    const registry = new ComponentSchemaRegistry();
    registry.register(componentSchema(Everything, "Everything")
        .number("amount").replicated({interpolate: true})
        .number("stepped").replicated({quantizeStep: STEP})
        .integer("count").replicated()
        .boolean("flag").replicated()
        .enum("mood", Mood).replicated()
        .vec2("offset").replicated({quantizeStep: STEP, interpolate: true})
        .vec3("position").replicated({interpolate: true})
        .rotation("rotation").replicated({interpolate: true})
        .rgb("tint").replicated()
        .textColor("ink").replicated()
        .build());
    return replicationLayoutOf(registry).componentOf(ComponentType.of(Everything))!;
}

function sample(): Everything {
    const value = new Everything();
    value.amount = 1.5;
    value.stepped = 1.3;
    value.count = -300;
    value.flag = true;
    value.mood = Mood.Angry;
    asFloat32Array(value.offset).set([0.5, -2.1]);
    asFloat32Array(value.position).set([1.25, -2.5, 3]);
    asFloat32Array(value.rotation).set([0, 0, HALF_SQRT2, HALF_SQRT2]);
    value.tint = RGB;
    value.ink = TextColor.palette(PALETTE_INDEX);
    return value;
}

function encoded(layout: ReplicatedComponentLayout, instance: Component): Uint8Array {
    const writer = new NetworkByteWriter();
    encodeReplicatedComponent(writer, layout, instance);
    return writer.bytes().slice();
}

function readerOf(bytes: Uint8Array): NetworkByteReader {
    const reader = new NetworkByteReader(LABEL);
    reader.reset(bytes);
    return reader;
}

function malformedMessageOf(action: () => unknown): string {
    try {
        action();
    } catch (error) {
        expect(error instanceof MalformedNetworkMessageError).toBe(true);
        return (error as Error).message;
    }
    return "(no error)";
}

function rounded(values: ArrayLike<number>): number[] {
    return Array.from(values, value => Number(value.toFixed(TOLERANCE_DIGITS)));
}

describe("replicated field codec", () => {
    test("every kind survives an encode and decode into another instance", () => {
        const layout = everythingLayout();
        const source = sample();
        const target = new Everything();
        const reader = readerOf(encoded(layout, source));
        decodeReplicatedComponent(reader, layout, target);
        reader.finish();
        expect(target.amount).toBe(1.5);
        expect(target.stepped).toBe(1.25);
        expect(target.count).toBe(-300);
        expect(target.flag).toBe(true);
        expect(target.mood).toBe(Mood.Angry);
        expect(Array.from(asFloat32Array(target.offset))).toEqual([0.5, -2]);
        expect(Array.from(asFloat32Array(target.position))).toEqual([1.25, -2.5, 3]);
        expect(rounded(asFloat32Array(target.rotation))).toEqual(rounded([0, 0, HALF_SQRT2, HALF_SQRT2]));
        expect(target.tint).toBe(RGB);
        expect(target.ink).toBe(TextColor.palette(PALETTE_INDEX));
    });

    test("byte layout: f32, zigzag varints, a boolean byte, an enum index, 3 rgb bytes and a u32 text colour", () => {
        const layout = everythingLayout();
        const value = new Everything();
        value.amount = 1;
        value.stepped = -0.25;
        value.count = -1;
        value.flag = true;
        value.mood = Mood.Angry;
        value.tint = RGB;
        value.ink = TextColor.rgb(1, 2, 3);
        const bytes = Array.from(encoded(layout, value));
        expect(bytes.slice(0, 4)).toEqual([0, 0, 0x80, 0x3f]);
        expect(bytes.slice(4, 8)).toEqual([1, 1, 1, 1]);
        expect(bytes.slice(8, 10)).toEqual([0, 0]);
        const afterVectors = 10 + 3 * 4 + 4 * 4;
        expect(bytes.slice(afterVectors)).toEqual([0x12, 0x34, 0x56, 3, 2, 1, 2]);
    });

    test("quantized values round to the nearest step, halves toward positive infinity", () => {
        const layout = everythingLayout();
        const roundTrip = (stepped: number): number => {
            const value = new Everything();
            value.stepped = stepped;
            const target = new Everything();
            decodeReplicatedComponent(readerOf(encoded(layout, value)), layout, target);
            return target.stepped;
        };
        expect([roundTrip(0.37), roundTrip(0.38), roundTrip(-0.375), roundTrip(0.375), roundTrip(-100.1)]).toEqual([0.25, 0.5, -0.25, 0.5, -100]);
    });

    test("values the encoding cannot hold throw naming the field", () => {
        const layout = everythingLayout();
        const value = new Everything();
        value.mood = "bored" as Mood;
        expect(() => encoded(layout, value)).toThrow("Everything.mood holds bored, which is not one of its enum members");
        const fractional = new Everything();
        fractional.count = 1.5;
        expect(() => encoded(layout, fractional)).toThrow("Everything.count = 1.5 is not an integer a varint can hold");
        const infinite = new Everything();
        infinite.stepped = Number.POSITIVE_INFINITY;
        expect(() => encoded(layout, infinite)).toThrow("Everything.stepped = Infinity does not quantize to a varint with step 0.25");
    });

    test("bad booleans, enum indices and truncation are malformed", () => {
        const layout = everythingLayout();
        const bytes = encoded(layout, sample());
        const badBoolean = bytes.slice();
        badBoolean[FLAG_BYTE] = INVALID_BOOLEAN_BYTE;
        expect(malformedMessageOf(() => decodeReplicatedComponent(readerOf(badBoolean), layout, new Everything())))
            .toBe(`a ${bytes.length}-byte ${LABEL} holds 2 for the boolean Everything.flag`);
        const badEnum = bytes.slice();
        badEnum[MOOD_BYTE] = INVALID_BOOLEAN_BYTE;
        expect(malformedMessageOf(() => decodeReplicatedComponent(readerOf(badEnum), layout, new Everything())))
            .toBe(`a ${bytes.length}-byte ${LABEL} holds member index 2 for Everything.mood, which has 2 members`);
        expect(malformedMessageOf(() => decodeReplicatedComponent(readerOf(bytes.subarray(0, 5)), layout, new Everything())))
            .toBe(`a 5-byte ${LABEL} is truncated at byte 5`);
    });

    test("decoding writes vectors into the component's live view", () => {
        const registry = new ComponentSchemaRegistry();
        registerEngineComponentSchemas(registry);
        const layout = replicationLayoutOf(registry).componentOf(ComponentType.of(LocalPosition))!;
        const position = new LocalPosition();
        const view = position.xyz;
        decodeReplicatedComponent(readerOf(encoded(layout, new LocalPosition(1, 2, 3))), layout, position);
        expect(position.xyz).toBe(view);
        expect([position.x, position.y, position.z]).toEqual([1, 2, 3]);
    });

    test("slots: read from a component, decode from bytes and write back give the same values", () => {
        const layout = everythingLayout();
        expect(layout.slotCount).toBe(1 + 1 + 1 + 1 + 1 + 2 + 3 + 4 + 1 + 1);
        const source = sample();
        const read = new Float64Array(SLOTS_LENGTH);
        readReplicatedComponentSlots(layout, source, read, SLOT_OFFSET);
        const decoded = new Float64Array(SLOTS_LENGTH);
        decodeReplicatedComponentSlots(readerOf(encoded(layout, source)), layout, decoded, SLOT_OFFSET);
        expect(Array.from(read.subarray(0, SLOT_OFFSET))).toEqual([0, 0, 0]);
        expect(Array.from(read.subarray(SLOT_OFFSET, SLOT_OFFSET + 5))).toEqual([1.5, 1.3, -300, 1, 1]);
        expect(Array.from(decoded.subarray(SLOT_OFFSET, SLOT_OFFSET + 5))).toEqual([1.5, 1.25, -300, 1, 1]);
        const target = new Everything();
        writeReplicatedComponentSlots(layout, decoded, SLOT_OFFSET, target);
        expect([target.amount, target.stepped, target.count, target.flag, target.mood, target.tint, target.ink])
            .toEqual([1.5, 1.25, -300, true, Mood.Angry, RGB, TextColor.palette(PALETTE_INDEX)]);
        expect(Array.from(asFloat32Array(target.offset))).toEqual([0.5, -2]);
        expect(Array.from(asFloat32Array(target.position))).toEqual([1.25, -2.5, 3]);
    });

    test("interpolation lerps interpolated numbers and vectors and holds the older sample for the rest", () => {
        const layout = everythingLayout();
        const older = new Float64Array(layout.slotCount);
        const newer = new Float64Array(SLOTS_LENGTH);
        const first = sample();
        const second = sample();
        second.amount = 3.5;
        second.stepped = 9;
        second.count = 7;
        second.flag = false;
        second.mood = Mood.Calm;
        asFloat32Array(second.offset).set([2.5, 2]);
        asFloat32Array(second.position).set([5.25, 1.5, -1]);
        second.tint = 0;
        readReplicatedComponentSlots(layout, first, older, 0);
        readReplicatedComponentSlots(layout, second, newer, SLOT_OFFSET);
        const target = new Everything();
        interpolateReplicatedComponentSlots(layout, older, 0, newer, SLOT_OFFSET, 0.25, target);
        expect(target.amount).toBe(2);
        expect(target.stepped).toBe(first.stepped);
        expect([target.count, target.flag, target.mood, target.tint]).toEqual([-300, true, Mood.Angry, RGB]);
        expect(rounded(asFloat32Array(target.offset))).toEqual(rounded([1, -1.075]));
        expect(Array.from(asFloat32Array(target.position))).toEqual([2.25, -1.5, 2]);
    });

    test("wire values hold quantized fields as steps and the rest as encoded, and encode to the same bytes as the instance", () => {
        const layout = everythingLayout();
        const wire = new Float64Array(layout.slotCount);
        readReplicatedComponentWire(layout, sample(), wire);
        expect(Array.from(wire.subarray(0, 5))).toEqual([1.5, 5, -300, 1, 1]);
        const offset = layout.fields.find(field => field.key === "offset")!.slotOffset;
        expect(Array.from(wire.subarray(offset, offset + 2))).toEqual([2, -8]);
        const writer = new NetworkByteWriter();
        encodeReplicatedComponentWire(writer, layout, wire);
        expect(Array.from(writer.bytes())).toEqual(Array.from(encoded(layout, sample())));
        const decoded = new Float64Array(layout.slotCount);
        decodeReplicatedComponentWire(readerOf(writer.bytes().slice()), layout, decoded);
        expect(Array.from(decoded)).toEqual(Array.from(wire));
        const slots = new Float64Array(layout.slotCount);
        wireToReplicatedSlots(layout, wire, slots);
        expect(Array.from(slots.subarray(0, 5))).toEqual([1.5, 1.25, -300, 1, 1]);
        expect(Array.from(slots.subarray(offset, offset + 2))).toEqual([0.5, -2]);
    });

    test("slot deltas carry steps and integers as zigzag differences and everything else raw, and applied to the baseline give the current values", () => {
        const layout = everythingLayout();
        const baseline = new Float64Array(layout.slotCount);
        const current = new Float64Array(layout.slotCount);
        readReplicatedComponentWire(layout, sample(), baseline);
        const changed = sample();
        changed.amount = 2.5;
        changed.stepped = 2;
        changed.count = -298;
        changed.flag = false;
        changed.mood = Mood.Calm;
        asFloat32Array(changed.offset).set([0.5, 1]);
        asFloat32Array(changed.position).set([1.25, 0, 3]);
        asFloat32Array(changed.rotation).set([0, 0, 0, 1]);
        changed.tint = 0;
        changed.ink = TextColor.rgb(1, 2, 3);
        readReplicatedComponentWire(layout, changed, current);
        expect(replicatedComponentDiffers(layout, current, baseline)).toBe(true);
        expect(replicatedComponentDiffers(layout, baseline, baseline.slice())).toBe(false);
        const writer = new NetworkByteWriter();
        const changedSlots: number[] = [];
        for (const field of layout.fields) {
            for (let slot = field.slotOffset; slot < field.slotOffset + field.slotCount; slot++) {
                if (!replicatedSlotDiffers(current, baseline, slot)) continue;
                changedSlots.push(slot);
                encodeReplicatedSlotDelta(writer, layout, field, current, baseline, slot);
            }
        }
        const offset = layout.fields.find(field => field.key === "offset")!.slotOffset;
        const position = layout.fields.find(field => field.key === "position")!.slotOffset;
        expect(changedSlots.includes(offset)).toBe(false);
        expect(changedSlots.includes(offset + 1)).toBe(true);
        expect(changedSlots.filter(slot => slot >= position && slot < position + POSITION_SLOTS)).toEqual([position + 1]);
        const bytes = writer.bytes().slice();
        expect(Array.from(bytes.subarray(4, 9))).toEqual([6, 4, 0, 0, 24]);
        const applied = baseline.slice();
        const reader = readerOf(bytes);
        for (const field of layout.fields) {
            for (let slot = field.slotOffset; slot < field.slotOffset + field.slotCount; slot++) {
                if (changedSlots.includes(slot)) decodeReplicatedSlotDelta(reader, layout, field, applied, slot);
            }
        }
        reader.finish();
        expect(Array.from(applied)).toEqual(Array.from(current));
    });

    test("a delta that moves a counted field outside the varint range is malformed", () => {
        const layout = everythingLayout();
        const count = layout.fields.find(field => field.key === "count")!;
        const wire = new Float64Array(layout.slotCount);
        wire[count.slotOffset] = MAX_VARINT;
        const writer = new NetworkByteWriter();
        writer.varint(1);
        const bytes = writer.bytes().slice();
        expect(malformedMessageOf(() => decodeReplicatedSlotDelta(readerOf(bytes), layout, count, wire, count.slotOffset)))
            .toBe(`a ${bytes.length}-byte ${LABEL} moves Everything.count to ${MAX_VARINT + 1} steps, outside the varint range`);
    });

    test("rotation interpolates by normalized lerp along the shorter arc", () => {
        const layout = everythingLayout();
        const rotationStart = layout.fields.find(field => field.key === "rotation")!.slotOffset;
        const older = new Float64Array(layout.slotCount);
        const newer = new Float64Array(layout.slotCount);
        older.set([0, 0, 0, 1], rotationStart);
        newer.set([0, 0, HALF_SQRT2, HALF_SQRT2], rotationStart);
        const target = new Everything();
        interpolateReplicatedComponentSlots(layout, older, 0, newer, 0, 0.5, target);
        const halfway = rounded([0, 0, SIN_EIGHTH_TURN_HALF, COS_EIGHTH_TURN_HALF]);
        expect(rounded(asFloat32Array(target.rotation))).toEqual(halfway);
        newer.set([0, 0, -HALF_SQRT2, -HALF_SQRT2], rotationStart);
        interpolateReplicatedComponentSlots(layout, older, 0, newer, 0, 0.5, target);
        expect(rounded(asFloat32Array(target.rotation))).toEqual(halfway);
        newer.set([0, 0, 0, -1], rotationStart);
        interpolateReplicatedComponentSlots(layout, older, 0, newer, 0, 0.5, target);
        expect(rounded(asFloat32Array(target.rotation))).toEqual([0, 0, 0, 1]);
    });
});

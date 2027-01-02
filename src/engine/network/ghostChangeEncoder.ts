import type {NetworkByteWriter} from "./networkBytes";
import {encodeReplicatedSlotDelta} from "./replicatedFieldCodec";
import {replicatedComponentDiffers, replicatedSlotDiffers} from "./replicatedValueDiff";
import type {ReplicatedComponentLayout, ReplicationLayout} from "./replicationLayout";

const NOT_CARRIED = 0;
const NO_MASK_BITS = 0;
const FIRST_MASK_BIT = 0;
const LOWEST_BIT = 1;
export const MASK_BITS_PER_BYTE = 8;
export const IMPLIED_COMPONENT_COUNT = 1;

export function carriedCountOf(componentCount: number, carried: Uint8Array): number {
    let count = 0;
    for (let c = 0; c < componentCount; c++) {
        if (carried[c] !== NOT_CARRIED) count++;
    }
    return count;
}

export class GhostChangeEncoder {
    private maskByte = NO_MASK_BITS;
    private maskBits = FIRST_MASK_BIT;

    public constructor(private readonly writer: NetworkByteWriter) {
    }

    public encode(layout: ReplicationLayout, carried: Uint8Array, current: Float64Array, baseline: Float64Array): void {
        const components = layout.components;
        const isMaskImplied = carriedCountOf(components.length, carried) === IMPLIED_COMPONENT_COUNT;
        if (!isMaskImplied) {
            this.beginMask();
            for (let c = 0; c < components.length; c++) {
                if (carried[c] !== NOT_CARRIED) this.maskBit(replicatedComponentDiffers(components[c], current, baseline));
            }
            this.finishMask();
        }
        for (let c = 0; c < components.length; c++) {
            if (carried[c] === NOT_CARRIED) continue;
            if (isMaskImplied || replicatedComponentDiffers(components[c], current, baseline)) this.encodeComponent(components[c], current, baseline);
        }
    }

    private encodeComponent(component: ReplicatedComponentLayout, current: Float64Array, baseline: Float64Array): void {
        const fields = component.fields, firstSlot = component.slotOffset;
        this.beginMask();
        for (let s = firstSlot; s < firstSlot + component.slotCount; s++) this.maskBit(replicatedSlotDiffers(current, baseline, s));
        this.finishMask();
        for (let f = 0; f < fields.length; f++) {
            const field = fields[f], fieldSlot = firstSlot + field.slotOffset;
            for (let s = fieldSlot; s < fieldSlot + field.slotCount; s++) {
                if (replicatedSlotDiffers(current, baseline, s)) encodeReplicatedSlotDelta(this.writer, component, field, current, baseline, s);
            }
        }
    }

    private beginMask(): void {
        this.maskByte = NO_MASK_BITS;
        this.maskBits = FIRST_MASK_BIT;
    }

    private maskBit(set: boolean): void {
        if (set) this.maskByte |= LOWEST_BIT << (this.maskBits % MASK_BITS_PER_BYTE);
        this.maskBits++;
        if (this.maskBits % MASK_BITS_PER_BYTE !== 0) return;
        this.writer.u8(this.maskByte);
        this.maskByte = NO_MASK_BITS;
    }

    private finishMask(): void {
        if (this.maskBits % MASK_BITS_PER_BYTE !== 0) this.writer.u8(this.maskByte);
    }
}

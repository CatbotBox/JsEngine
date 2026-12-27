import {Color, hexColorText} from "@jsengine/engine/rendering";
import {formattedNumber, NO_MIXED_AXES, vectorAxisBit} from "@jsengine/engine/ui";
import {GallerySample} from "./galleryFieldsComponents";

export const GALLERY_LAYERS: readonly string[] = ["Default", "UI", "Player", "Enemies"];
export const POSITION_KEYS = ["x", "y", "z"] as const;

export type GallerySampleValueKey = "enabled" | "visible" | "speed" | "layer" | "tint" | typeof POSITION_KEYS[number];

export class GalleryShownSamples {
    public readonly first = new GallerySample();
    public mixedAxes = NO_MIXED_AXES;
}

const SPEED_DECIMALS = 1;
const POSITION_DECIMALS = 2;
const VALUE_SEPARATOR = ", ";
const UNKNOWN_LAYER = "?";
const RESET_SAMPLE: Readonly<Partial<GallerySample>> = {enabled: true, speed: 0, x: 0, y: 0, z: 0, visible: true, layer: 0, tint: Color.hex("#ffffff")};

export function samplesDiffer(samples: readonly Readonly<GallerySample>[], key: GallerySampleValueKey): boolean {
    return samples.some(sample => sample[key] !== samples[0][key]);
}

export function mixedPositionAxes(samples: readonly Readonly<GallerySample>[]): number {
    let mixed = NO_MIXED_AXES;
    POSITION_KEYS.forEach((axis, index) => {
        if (samplesDiffer(samples, axis)) mixed |= vectorAxisBit(index);
    });
    return mixed;
}

export function gallerySampleText(sample: Readonly<GallerySample>): string {
    const position = POSITION_KEYS.map(axis => formattedNumber(sample[axis], POSITION_DECIMALS)).join(VALUE_SEPARATOR);
    return `${sample.label}: ${sample.enabled ? "enabled" : "disabled"}, speed ${formattedNumber(sample.speed, SPEED_DECIMALS)}, (${position}), `
        + `${sample.visible ? "visible" : "hidden"}, ${GALLERY_LAYERS[sample.layer] ?? UNKNOWN_LAYER}, ${hexColorText(sample.tint)}`;
}

export function resetSample(sample: GallerySample): void {
    Object.assign(sample, RESET_SAMPLE);
}

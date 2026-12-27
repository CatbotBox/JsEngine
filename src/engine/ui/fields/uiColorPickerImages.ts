import type {Color} from "../../rendering/color";
import {SpriteImage} from "../../rendering/2d/spriteImage";
import {CHANNEL_MASK, GREEN_SHIFT, RED_SHIFT} from "../../rendering/packedRgb";
import {sampleAtFraction, sampleFraction} from "./uiColorPickerAxis";
import {colorLuma, HIGHEST_FRACTION, rgbOfHsv} from "./uiColorValue";
import {HALF} from "../../math/units";

const RGBA_BYTES = 4;
const GREEN_BYTE = 1;
const BLUE_BYTE = 2;
const ALPHA_BYTE = 3;
const OPAQUE_ALPHA = 255;
const MIN_SAMPLES = 1;
const MIN_MARKER_PX = 1;
const MARKER_RADIUS_UNITS = 0.5;
const HUE_MARKER_THICKNESS_UNITS = 0.125;
const RING_HALF_WIDTH_PX = 0.5;
const RING_MARGIN_PX = 1;
const LIGHT_LUMA = 0.5;
const FULL_SATURATION = 1;
const FULL_BRIGHTNESS = 1;
const FIRST_SAMPLE = 0;

export interface UiColorPickerLayout {
    readonly widthUnits: number;
    readonly heightUnits: number;
    readonly samplesPerUnitX: number;
    readonly samplesPerUnitY: number;
}

export interface UiColorMarkerColors {
    readonly markerDark: Color;
    readonly markerLight: Color;
}

export function colorPickerSamples(units: number, samplesPerUnit: number): number {
    const samples = Math.round(units * samplesPerUnit);
    return Number.isFinite(samples) ? Math.max(MIN_SAMPLES, samples) : MIN_SAMPLES;
}

export function colorMarkerRgb(under: Color, colors: UiColorMarkerColors): Color {
    return colorLuma(under) > LIGHT_LUMA ? colors.markerDark : colors.markerLight;
}

function writeRgb(rgba: Uint8Array, pixel: number, rgb: Color): void {
    const byte = pixel * RGBA_BYTES;
    rgba[byte] = (rgb >> RED_SHIFT) & CHANNEL_MASK;
    rgba[byte + GREEN_BYTE] = (rgb >> GREEN_SHIFT) & CHANNEL_MASK;
    rgba[byte + BLUE_BYTE] = rgb & CHANNEL_MASK;
    rgba[byte + ALPHA_BYTE] = OPAQUE_ALPHA;
}

function markerThicknessPx(unitsThick: number, samplesPerUnit: number): number {
    return Math.max(MIN_MARKER_PX, Math.round(unitsThick * samplesPerUnit));
}

export function fillSaturationBrightness(rgba: Uint8Array, layout: UiColorPickerLayout, hue: number): void {
    const widthPx = colorPickerSamples(layout.widthUnits, layout.samplesPerUnitX), heightPx = colorPickerSamples(layout.heightUnits, layout.samplesPerUnitY);
    for (let y = 0; y < heightPx; y++) {
        const brightness = HIGHEST_FRACTION - sampleFraction(y, layout.samplesPerUnitY, layout.heightUnits);
        for (let x = 0; x < widthPx; x++) {
            writeRgb(rgba, y * widthPx + x, rgbOfHsv(hue, sampleFraction(x, layout.samplesPerUnitX, layout.widthUnits), brightness));
        }
    }
}

export function fillHueStrip(rgba: Uint8Array, layout: UiColorPickerLayout): void {
    const widthPx = colorPickerSamples(layout.widthUnits, layout.samplesPerUnitX), heightPx = colorPickerSamples(layout.heightUnits, layout.samplesPerUnitY);
    for (let y = 0; y < heightPx; y++) {
        const rgb = rgbOfHsv(sampleFraction(y, layout.samplesPerUnitY, layout.heightUnits), FULL_SATURATION, FULL_BRIGHTNESS);
        for (let x = 0; x < widthPx; x++) writeRgb(rgba, y * widthPx + x, rgb);
    }
}

export function markSaturationBrightness(rgba: Uint8Array, layout: UiColorPickerLayout, saturation: number, brightness: number, marker: Color): void {
    const widthPx = colorPickerSamples(layout.widthUnits, layout.samplesPerUnitX), heightPx = colorPickerSamples(layout.heightUnits, layout.samplesPerUnitY);
    const centreX = sampleAtFraction(saturation, layout.samplesPerUnitX, layout.widthUnits, widthPx);
    const centreY = sampleAtFraction(HIGHEST_FRACTION - brightness, layout.samplesPerUnitY, layout.heightUnits, heightPx);
    const radius = markerThicknessPx(MARKER_RADIUS_UNITS, layout.samplesPerUnitX);
    const reach = radius + RING_MARGIN_PX;
    for (let y = Math.max(FIRST_SAMPLE, centreY - reach); y <= Math.min(heightPx - 1, centreY + reach); y++) {
        for (let x = Math.max(FIRST_SAMPLE, centreX - reach); x <= Math.min(widthPx - 1, centreX + reach); x++) {
            if (Math.abs(Math.hypot(x - centreX, y - centreY) - radius) < RING_HALF_WIDTH_PX) writeRgb(rgba, y * widthPx + x, marker);
        }
    }
}

export function markHue(rgba: Uint8Array, layout: UiColorPickerLayout, hue: number, marker: Color): void {
    const widthPx = colorPickerSamples(layout.widthUnits, layout.samplesPerUnitX), heightPx = colorPickerSamples(layout.heightUnits, layout.samplesPerUnitY);
    const row = sampleAtFraction(hue, layout.samplesPerUnitY, layout.heightUnits, heightPx);
    const thickness = Math.min(heightPx, markerThicknessPx(HUE_MARKER_THICKNESS_UNITS, layout.samplesPerUnitY));
    const top = Math.min(heightPx - thickness, Math.max(FIRST_SAMPLE, row - Math.floor(thickness * HALF)));
    for (let y = top; y < top + thickness; y++) {
        for (let x = 0; x < widthPx; x++) writeRgb(rgba, y * widthPx + x, marker);
    }
}

class PickerImageBuffers {
    private _gradient = new Uint8Array(0);
    private _composite = new Uint8Array(0);
    private _widthPx = 0;
    private _heightPx = 0;
    private _widthUnits = Number.NaN;
    private _heightUnits = Number.NaN;
    private _samplesPerUnitX = Number.NaN;
    private _samplesPerUnitY = Number.NaN;

    public get gradient(): Uint8Array {
        return this._gradient;
    }

    public resize(layout: UiColorPickerLayout): boolean {
        const unchanged = layout.widthUnits === this._widthUnits && layout.heightUnits === this._heightUnits
            && layout.samplesPerUnitX === this._samplesPerUnitX && layout.samplesPerUnitY === this._samplesPerUnitY;
        if (unchanged) return false;
        this._widthUnits = layout.widthUnits;
        this._heightUnits = layout.heightUnits;
        this._samplesPerUnitX = layout.samplesPerUnitX;
        this._samplesPerUnitY = layout.samplesPerUnitY;
        this._widthPx = colorPickerSamples(layout.widthUnits, layout.samplesPerUnitX);
        this._heightPx = colorPickerSamples(layout.heightUnits, layout.samplesPerUnitY);
        const bytes = this._widthPx * this._heightPx * RGBA_BYTES;
        this._gradient = new Uint8Array(bytes);
        this._composite = new Uint8Array(bytes);
        return true;
    }

    public composite(): Uint8Array {
        this._composite.set(this._gradient);
        return this._composite;
    }

    public image(rgba: Uint8Array): SpriteImage {
        return SpriteImage.fromPixels(this._widthPx, this._heightPx, rgba);
    }
}

export class UiSaturationBrightnessImage {
    private readonly _buffers = new PickerImageBuffers();
    private _image: SpriteImage | undefined;
    private _hue = Number.NaN;
    private _saturation = Number.NaN;
    private _brightness = Number.NaN;
    private _marker: Color | undefined;

    public imageFor(layout: UiColorPickerLayout, hue: number, saturation: number, brightness: number, colors: UiColorMarkerColors): SpriteImage {
        const buffers = this._buffers;
        if (buffers.resize(layout) || hue !== this._hue) {
            fillSaturationBrightness(buffers.gradient, layout, hue);
            this._hue = hue;
            this._image = undefined;
        }
        const marker = colorMarkerRgb(rgbOfHsv(hue, saturation, brightness), colors);
        const markerMoved = saturation !== this._saturation || brightness !== this._brightness || marker !== this._marker;
        if (this._image !== undefined && !markerMoved) return this._image;
        const rgba = buffers.composite();
        markSaturationBrightness(rgba, layout, saturation, brightness, marker);
        this._saturation = saturation;
        this._brightness = brightness;
        this._marker = marker;
        return this._image = buffers.image(rgba);
    }
}

export class UiHueStripImage {
    private readonly _buffers = new PickerImageBuffers();
    private _image: SpriteImage | undefined;
    private _hue = Number.NaN;
    private _marker: Color | undefined;

    public imageFor(layout: UiColorPickerLayout, hue: number, colors: UiColorMarkerColors): SpriteImage {
        const buffers = this._buffers;
        if (buffers.resize(layout)) {
            fillHueStrip(buffers.gradient, layout);
            this._image = undefined;
        }
        const marker = colorMarkerRgb(rgbOfHsv(hue, FULL_SATURATION, FULL_BRIGHTNESS), colors);
        if (this._image !== undefined && hue === this._hue && marker === this._marker) return this._image;
        const rgba = buffers.composite();
        markHue(rgba, layout, hue, marker);
        this._hue = hue;
        this._marker = marker;
        return this._image = buffers.image(rgba);
    }
}

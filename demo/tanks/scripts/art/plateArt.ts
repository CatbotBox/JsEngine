import {Color} from "@jsengine/engine/rendering";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import {mixedRgb} from "../look/pixelCanvas";
import {ArtCanvas} from "./artCanvas";
import {box, disc, polygon} from "./artKit";
import {ArtNoise} from "./artNoise";
import {LIGHT_X, LIGHT_Y, paintParts, SMOOTH_FRAME} from "./artParts";
import type {ArtPart} from "./artParts";

export const PlateStyle = {
    Panel: "panel",
    Bar: "bar",
    Badge: "badge",
    Caption: "caption",
    Focus: "focus",
    Mark: "mark",
} as const;

export type PlateStyle = typeof PlateStyle[keyof typeof PlateStyle];

interface PlateLook {
    readonly growX: number;
    readonly growRows: number;
    readonly chamfer: number;
    readonly frame: number;
    readonly accent: number;
    readonly topRgb: Color;
    readonly bottomRgb: Color;
    readonly accentShare: number;
    readonly opacity: number;
    readonly edgeOpacity: number;
    readonly shadow: number;
    readonly rivets: boolean;
}

const PLATE_LOOKS: Readonly<Record<PlateStyle, PlateLook>> = {
    panel: {growX: 1, growRows: 1, chamfer: 1.3, frame: 0.62, accent: 0.2, topRgb: Color.hex("#232b34"), bottomRgb: Color.hex("#10151b"), accentShare: 0, opacity: 1, edgeOpacity: 1, shadow: 1, rivets: true},
    bar: {growX: 0, growRows: 0, chamfer: 0.5, frame: 0.16, accent: 0, topRgb: Color.hex("#2a323b"), bottomRgb: Color.hex("#141a20"), accentShare: 0, opacity: 1, edgeOpacity: 1, shadow: 0, rivets: false},
    badge: {growX: 1, growRows: 0.2, chamfer: 0.6, frame: 0.12, accent: 0.14, topRgb: Color.hex("#1d242c"), bottomRgb: Color.hex("#0e1217"), accentShare: 0.06, opacity: 1, edgeOpacity: 1, shadow: 0.5, rivets: false},
    caption: {growX: 1, growRows: 0.1, chamfer: 0.6, frame: 0, accent: 0.13, topRgb: Color.hex("#0a0d11"), bottomRgb: Color.hex("#0a0d11"), accentShare: 0, opacity: 0.6, edgeOpacity: 0.7, shadow: 0, rivets: false},
    focus: {growX: 0.4, growRows: 0.12, chamfer: 0.5, frame: 0.1, accent: 0.12, topRgb: Color.hex("#2c3c4a"), bottomRgb: Color.hex("#1a2732"), accentShare: 0.4, opacity: 1, edgeOpacity: 1, shadow: 0, rivets: false},
    mark: {growX: 0.4, growRows: 0.12, chamfer: 0.5, frame: 0.1, accent: 0.12, topRgb: Color.hex("#151b22"), bottomRgb: Color.hex("#0e1318"), accentShare: 0.12, opacity: 1, edgeOpacity: 1, shadow: 0, rivets: false},
};

const UNITS_PER_ROW = 2;
const SHADOW_MARGIN_UNITS = 1.6;
const STEEL_RGB = Color.hex("#59646f");
const OUTLINE_RGB = Color.hex("#07090c");
const OUTLINE_UNITS = 0.13;
const FRAME_RELIEF = 0.55;
const RIVET_INSET_UNITS = 1.5;
const NOISE_SEED = 17;
const BRUSH_LIGHT = 0.1;
const BRUSH_PIXELS = 4;
const BRUSH_X = 0.7;
const BRUSH_Y = 9;
const INSET_UNITS = 0.3;
const INSET_SHADE = 0.25;
const GRADIENT_STEPS = 32;
const ARROWED_HALF_UNITS = 11;
const HALF = 0.5;
const SQRT_HALF = Math.SQRT1_2;
const WHOLE = 1;

function chamferedDistance(x: number, y: number, halfX: number, halfY: number, chamfer: number): number {
    const outX = Math.abs(x) - halfX, outY = Math.abs(y) - halfY;
    return Math.max(outX, outY, (outX + outY + chamfer) * SQRT_HALF);
}

function rivets(halfX: number, halfY: number, accentRgb: Color): readonly ArtPart[] {
    const x = halfX - RIVET_INSET_UNITS, y = halfY - RIVET_INSET_UNITS, strip = Math.min(6, halfX * 0.3);
    return [
        ...[-1, 1].flatMap(sideX => [-1, 1].flatMap(sideY => [disc(sideX * x, sideY * y, 0.27, {rgb: Color.hex("#3c444c")}), disc(sideX * x - 0.04, sideY * y - 0.05, 0.2, {rgb: Color.hex("#9aa5b0")})])),
        ...[-1, 1].flatMap(side => [0, 1, 2, 3].map(index => {
            const left = side * (halfX - strip - 1) + side * index * 0.95;
            return polygon([[left - 0.3, -halfY + 0.55], [left + 0.3, -halfY + 0.55], [left + 0.05, -halfY + 0.12], [left - 0.55, -halfY + 0.12]], 0, {rgb: accentRgb, opacity: 0.85});
        })),
    ];
}

export function drawnPlate(style: PlateStyle, widthUnits: number, rows: number, accentRgb: Color, pixelsPerUnit: number): SpriteImage {
    const look = PLATE_LOOKS[style], halfX = widthUnits * HALF + look.growX, halfY = (rows * HALF + look.growRows) * UNITS_PER_ROW, margin = look.shadow > 0 ? SHADOW_MARGIN_UNITS : 0;
    const canvas = new ArtCanvas((halfX + margin) * 2, (halfY + margin) * 2, pixelsPerUnit), noise = new ArtNoise(NOISE_SEED);
    const fills = Array.from({length: GRADIENT_STEPS + 1}, (_, step) => mixedRgb(mixedRgb(look.topRgb, look.bottomRgb, step / GRADIENT_STEPS), accentRgb, look.accentShare));
    const frameEnd = OUTLINE_UNITS + look.frame, accentEnd = frameEnd + look.accent;
    for (let row = 0; row < canvas.height; row++) {
        const y = canvas.yUnitsAt(row), fill = fills[Math.max(0, Math.min(GRADIENT_STEPS, Math.round((y / halfY + WHOLE) * HALF * GRADIENT_STEPS)))];
        let brushed = WHOLE;
        for (let column = 0; column < canvas.width; column++) {
            const x = canvas.xUnitsAt(column), depth = -chamferedDistance(x, y, halfX, halfY, look.chamfer), coverage = Math.min(WHOLE, HALF + depth * pixelsPerUnit);
            if (column % BRUSH_PIXELS === 0) brushed = WHOLE + (noise.smooth(x * BRUSH_X, y * BRUSH_Y) - HALF) * BRUSH_LIGHT;
            if (coverage <= 0) continue;
            if (depth < OUTLINE_UNITS) canvas.blend(column, row, OUTLINE_RGB, WHOLE, coverage * look.edgeOpacity);
            else if (depth < frameEnd) {
                const nearX = halfX - Math.abs(x) < halfY - Math.abs(y), slope = nearX ? Math.sign(x) * LIGHT_X : Math.sign(y) * LIGHT_Y, middle = (depth - OUTLINE_UNITS) / look.frame;
                canvas.blend(column, row, STEEL_RGB, WHOLE + FRAME_RELIEF * slope * (middle < HALF ? WHOLE : -HALF), WHOLE);
            } else if (depth < accentEnd) canvas.blend(column, row, accentRgb, WHOLE, look.edgeOpacity);
            else canvas.blend(column, row, fill, depth - accentEnd < INSET_UNITS ? brushed - INSET_SHADE : brushed, look.opacity);
        }
    }
    if (look.rivets) paintParts(canvas, rivets(halfX, halfY, accentRgb), SMOOTH_FRAME);
    if (style === PlateStyle.Focus && halfX > ARROWED_HALF_UNITS) paintParts(canvas, [-1, 1].map(side => polygon([[side * (halfX - 0.75), -0.5], [side * (halfX - 1.55), 0], [side * (halfX - 0.75), 0.5]], 0, {rgb: Color.hex("#ffffff"), opacity: 0.9})), SMOOTH_FRAME);
    if (look.shadow > 0) canvas.softShadowBeneath(0.3, 0.5, 0.7, HALF * look.shadow + 0.1);
    return canvas.toImage();
}

const LOGO_BLOCK = "█";
const LOGO_DEPTH_UNITS = 0.55;

export function drawnLogo(lines: readonly string[], rgb: Color, pixelsPerUnit: number): SpriteImage {
    const width = Math.max(...lines.map(line => line.length)), height = lines.length * UNITS_PER_ROW, canvas = new ArtCanvas(width, height, pixelsPerUnit);
    const left = -width * HALF, top = -height * HALF, isBlock = (column: number, row: number): boolean => lines[row]?.[column] === LOGO_BLOCK;
    const cells = (shiftX: number, shiftY: number, grow: number, style: Omit<ArtPart, "shape">): readonly ArtPart[] => lines.flatMap((line, row) => [...line].flatMap((char, column) => {
        if (char !== LOGO_BLOCK) return [];
        const x0 = left + column - (isBlock(column - 1, row) ? 0.02 : grow), x1 = left + column + 1 + (isBlock(column + 1, row) ? 0.02 : grow);
        const y0 = top + row * UNITS_PER_ROW - (isBlock(column, row - 1) ? 0.02 : grow), y1 = top + (row + 1) * UNITS_PER_ROW + (isBlock(column, row + 1) ? 0.02 : grow);
        return [box((x0 + x1) * HALF + shiftX, (y0 + y1) * HALF + shiftY, (x1 - x0) * HALF, (y1 - y0) * HALF, 0, style)];
    }));
    paintParts(canvas, cells(0.12, LOGO_DEPTH_UNITS * HALF, 0, {rgb: Color.hex("#05070a")}), SMOOTH_FRAME);
    paintParts(canvas, cells(0, 0.1, -0.08, {rgb, tone: 0.42}), SMOOTH_FRAME);
    paintParts(canvas, cells(0, -0.12, -0.12, {rgb: mixedRgb(rgb, Color.hex("#ffffff"), 0.45)}), SMOOTH_FRAME);
    const face = new ArtCanvas(width, height, pixelsPerUnit), noise = new ArtNoise(NOISE_SEED);
    paintParts(face, cells(0, -0.02, -0.24, {rgb}), SMOOTH_FRAME);
    for (let row = 0; row < canvas.height; row++) {
        const share = row / canvas.height;
        for (let column = 0; column < canvas.width; column++) {
            const alpha = face.alphaAt(column, row);
            if (alpha <= 0) continue;
            const scratch = noise.cloudy(column / pixelsPerUnit * 0.9, row / pixelsPerUnit * 2.2);
            canvas.blend(column, row, rgb, 1.12 - share * 0.42 + (scratch > 0.68 ? -0.22 : 0) + (scratch < 0.27 ? 0.12 : 0), alpha);
        }
    }
    return canvas.toImage();
}

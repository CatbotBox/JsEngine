import type {Random} from "@jsengine/engine/math";
import type {Color} from "@jsengine/engine/rendering";
import {FULL_TURN_RAD} from "@jsengine/engine/math";
import type {ArtPart} from "./artParts";
import type {ArtPoint} from "./artShapes";

const STAIN_SHARE = 0.55;

export type PartStyle = Omit<ArtPart, "shape">;

export function box(x: number, y: number, halfX: number, halfY: number, round: number, style: PartStyle): ArtPart {
    return {...style, shape: {kind: "box", x, y, halfX, halfY, round}};
}

export function disc(x: number, y: number, radius: number, style: PartStyle): ArtPart {
    return {...style, shape: {kind: "disc", x, y, radius}};
}

export function ring(x: number, y: number, radius: number, halfWidth: number, style: PartStyle): ArtPart {
    return {...style, shape: {kind: "ring", x, y, radius, halfWidth}};
}

export function line(from: ArtPoint, to: ArtPoint, radius: number, style: PartStyle): ArtPart {
    return {...style, shape: {kind: "line", from, to, radius}};
}

export function polygon(points: readonly ArtPoint[], round: number, style: PartStyle): ArtPart {
    return {...style, shape: {kind: "polygon", points, round}};
}

export function stain(x: number, y: number, radius: number, rgb: Color, opacity: number): ArtPart {
    return disc(x, y, radius * 0.85, {rgb, opacity: opacity * STAIN_SHARE});
}

export function blob(random: Random, x: number, y: number, radius: number, corners: number, unevenness: number, style: PartStyle): ArtPart {
    const start = random.next() * FULL_TURN_RAD;
    const points = Array.from({length: corners}, (_, corner): ArtPoint => {
        const angle = start + corner * FULL_TURN_RAD / corners, reach = radius * (1 - random.next() * unevenness);
        return [x + Math.cos(angle) * reach, y + Math.sin(angle) * reach];
    });
    return polygon(points, 0, style);
}

export function crackFrom(random: Random, x: number, y: number, steps: number, stepUnits: number, rgb: Color): readonly ArtPart[] {
    const parts: ArtPart[] = [];
    let angle = random.next() * FULL_TURN_RAD, from: ArtPoint = [x, y];
    for (let step = 0; step < steps; step++) {
        angle += random.between(-0.7, 0.7);
        const to: ArtPoint = [from[0] + Math.cos(angle) * stepUnits, from[1] + Math.sin(angle) * stepUnits];
        parts.push(line(from, to, 0, {rgb}));
        from = to;
    }
    return parts;
}

export function crater(random: Random, x: number, y: number, radius: number, rgb: Color): readonly ArtPart[] {
    return [blob(random, x, y, radius * 1.25, 8, 0.12, {rgb, tone: 1.2}), blob(random, x, y, radius * 0.85, 8, 0.12, {rgb, tone: 0.66, relief: -0.25})];
}

export function scattered<T>(count: number, make: (index: number) => readonly T[]): readonly T[] {
    return Array.from({length: count}, (_, index) => make(index)).flat();
}

export const PIXEL_UNITS = 0.2;

function pointInPixels([x, y]: ArtPoint): ArtPoint {
    return [x * PIXEL_UNITS, y * PIXEL_UNITS];
}

export function inPixels(part: ArtPart): ArtPart {
    const shape = part.shape;
    switch (shape.kind) {
        case "box": return {...part, shape: {...shape, x: shape.x * PIXEL_UNITS, y: shape.y * PIXEL_UNITS, halfX: shape.halfX * PIXEL_UNITS, halfY: shape.halfY * PIXEL_UNITS, round: (shape.round ?? 0) * PIXEL_UNITS}};
        case "disc": return {...part, shape: {...shape, x: shape.x * PIXEL_UNITS, y: shape.y * PIXEL_UNITS, radius: shape.radius * PIXEL_UNITS}};
        case "ring": return {...part, shape: {...shape, x: shape.x * PIXEL_UNITS, y: shape.y * PIXEL_UNITS, radius: shape.radius * PIXEL_UNITS, halfWidth: shape.halfWidth * PIXEL_UNITS}};
        case "line": return {...part, shape: {...shape, from: pointInPixels(shape.from), to: pointInPixels(shape.to), radius: shape.radius * PIXEL_UNITS}};
        case "polygon": return {...part, shape: {...shape, points: shape.points.map(pointInPixels), round: (shape.round ?? 0) * PIXEL_UNITS}};
    }
}

export function pixelRows(rows: readonly string[], styles: Readonly<Record<string, PartStyle>>, pixelUnits: number = PIXEL_UNITS): readonly ArtPart[] {
    const half = pixelUnits / 2, top = -rows.length * half;
    return rows.flatMap((row, y) => [...row].flatMap((mark, x) => styles[mark] === undefined ? [] : [box((x * 2 + 1 - row.length) * half, top + (y * 2 + 1) * half, half, half, 0, styles[mark])]));
}

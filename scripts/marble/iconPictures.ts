import {mixed, PictureCanvas, rgb} from "./pictureCanvas";
import type {Point, Rgb} from "./pictureCanvas";
import {circle, convex, grown, lightOn, roundedBox, star, stroke} from "./pictureShapes";

const CENTRE: Point = [0.5, 0.5];
const OUTLINE_COLOR = rgb("#1c2236");
const WHITE = rgb("#ffffff");

const MEDAL_RADIUS = 0.46;
const MEDAL_RIM = 0.09;
const MEDAL_RIM_COLOR = rgb("#e2e2e2");
const MEDAL_FIELD_COLOR = rgb("#9c9c9c");
const MEDAL_SHADE = rgb("#4a4a4a");
const STAR_OUTER = 0.31;
const STAR_INNER = 0.14;

const STAR_DROP = 0.015;
const STAR_EDGE = 0.012;
const STAR_EDGE_OPACITY = 0.6;
const SHADE_STRENGTH = 0.7;
const UNLIT = 0;
const BOTTOM_EDGE = 1;

const EMPTY_RING = 0.06;
const EMPTY_RADIUS = 0.38;

const GEM_TOP = rgb("#ffb8f0");
const GEM_LIGHT = rgb("#ff86e2");
const GEM_MIDDLE = rgb("#ff4fd8");
const GEM_DARK = rgb("#b8259a");
const GEM_OUTLINE = 0.05;
const CROWN_LEFT: Point = [0.27, 0.2];
const CROWN_RIGHT: Point = [0.73, 0.2];
const GIRDLE_LEFT: Point = [0.08, 0.42];
const GIRDLE_RIGHT: Point = [0.92, 0.42];
const FACET_LEFT: Point = [0.35, 0.42];
const FACET_RIGHT: Point = [0.65, 0.42];
const TIP: Point = [0.5, 0.92];

const SHACKLE: readonly Point[] = [[0.32, 0.5], [0.32, 0.32], [0.38, 0.2], [0.5, 0.15], [0.62, 0.2], [0.68, 0.32], [0.68, 0.5]];
const SHACKLE_HALF_WIDTH = 0.05;
const LOCK_BODY = {centre: [0.5, 0.66] as Point, halfWidth: 0.3, halfHeight: 0.22, radius: 0.07};

function icon(sizePx: number): PictureCanvas {
    return new PictureCanvas(sizePx, sizePx, sizePx);
}

export function medalIcon(sizePx: number): PictureCanvas {
    const canvas = icon(sizePx), disc = circle(CENTRE, MEDAL_RADIUS), field = circle(CENTRE, MEDAL_RADIUS - MEDAL_RIM), emblem = star([CENTRE[0], CENTRE[1] + STAR_DROP], STAR_OUTER, STAR_INNER);
    const lit = (color: Rgb, light: number): Rgb => light > UNLIT ? mixed(color, WHITE, light) : mixed(color, MEDAL_SHADE, -light * SHADE_STRENGTH);
    canvas.paint(disc, (x, y) => lit(MEDAL_RIM_COLOR, lightOn(disc, x, y)));
    canvas.paint(field, (x, y) => mixed(MEDAL_FIELD_COLOR, MEDAL_SHADE, BOTTOM_EDGE - y));
    canvas.paint(grown(emblem, STAR_EDGE), () => MEDAL_SHADE, STAR_EDGE_OPACITY);
    canvas.paint(emblem, (x, y) => mixed(WHITE, MEDAL_RIM_COLOR, y));
    return canvas;
}

export function emptyMedalIcon(sizePx: number): PictureCanvas {
    const canvas = icon(sizePx), ring = circle(CENTRE, EMPTY_RADIUS);
    canvas.paint((x, y) => Math.abs(ring(x, y)) - EMPTY_RING / 2, () => WHITE);
    return canvas;
}

export function gemIcon(sizePx: number): PictureCanvas {
    const canvas = icon(sizePx);
    canvas.paint(grown(convex([CROWN_LEFT, GIRDLE_LEFT, TIP, GIRDLE_RIGHT, CROWN_RIGHT]), GEM_OUTLINE), () => OUTLINE_COLOR);
    canvas.paint(convex([CROWN_LEFT, CROWN_RIGHT, GIRDLE_RIGHT, GIRDLE_LEFT]), x => x > FACET_LEFT[0] && x < FACET_RIGHT[0] ? GEM_TOP : GEM_LIGHT);
    canvas.paint(convex([GIRDLE_LEFT, TIP, FACET_LEFT]), () => GEM_LIGHT);
    canvas.paint(convex([FACET_LEFT, TIP, FACET_RIGHT]), () => GEM_MIDDLE);
    canvas.paint(convex([FACET_RIGHT, TIP, GIRDLE_RIGHT]), () => GEM_DARK);
    return canvas;
}

export function lockIcon(sizePx: number): PictureCanvas {
    const canvas = icon(sizePx);
    canvas.paint(stroke(SHACKLE, SHACKLE_HALF_WIDTH), () => WHITE);
    canvas.paint(roundedBox(LOCK_BODY.centre, LOCK_BODY.halfWidth, LOCK_BODY.halfHeight, LOCK_BODY.radius), () => WHITE);
    return canvas;
}

import {mixed, PictureCanvas, rgb} from "./pictureCanvas";
import type {DistanceField, Point, Rgb} from "./pictureCanvas";
import {circle, grown, lightOn, moved, rightBowl, stroke, union} from "./pictureShapes";

const WORDMARK_WIDTH_UNITS = 7;
const WORDMARK_HEIGHT_UNITS = 1.5;

const TOP = 0.34;
const BOTTOM = 1.12;
const MIDDLE = (TOP + BOTTOM) / 2;
const STROKE = 0.15;
const LETTER_GAP = 0.405;
const LEFT = 0.28;
const OUTLINE = 0.07;
const SHADOW_DROP = 0.075;
const SHADOW_OPACITY = 0.55;
const BEVEL = 0.06;
const BALL_GAP = 0.03;
const BALL_GLINT: Point = [-0.34, -0.42];
const BALL_GLINT_RADIUS = 0.2;
const BALL_SHADE = {right: 0.25, down: 0.4, rim: 0.25};
const FULL_TURN_RAD = 2 * Math.PI;
const MIDWAY = 0.5;
const BOTH_ENDS = 2;
const BALL_RADIUS = 0.33;
const UNLIT = 0;
const HIGHLIGHT = 0.5;
const SHADE = 0.42;
const SWIRL_TWIST = 2.6;
const FACE_TOP = rgb("#ffeeb8");
const FACE_MIDDLE = rgb("#ffcf6b");
const FACE_BOTTOM = rgb("#d98a2b");
const LIGHT = rgb("#ffffff");
const DARK = rgb("#6b3510");
const OUTLINE_COLOR = rgb("#0b1128");
const SWIRL: readonly Rgb[] = [rgb("#f7f4ee"), rgb("#3f8fd8"), rgb("#f7f4ee"), rgb("#ff8a3c")];

interface Letter {
    readonly width: number;
    readonly shapeAt: (left: number) => DistanceField;
}

function strokes(width: number, lines: readonly (readonly Point[])[]): Letter {
    return {width, shapeAt: left => union(lines.map(line => stroke(line.map(([x, y]): Point => [left + x, y]), STROKE)))};
}

const BOWL = (BOTTOM - TOP) / 4;
const LETTER_M = strokes(0.84, [[[0, BOTTOM], [0, TOP], [0.42, TOP + 0.5], [0.84, TOP], [0.84, BOTTOM]]]);
const LETTER_A = strokes(0.8, [[[0, BOTTOM], [0.4, TOP], [0.8, BOTTOM]], [[0.18, BOTTOM - 0.21], [0.62, BOTTOM - 0.21]]]);
const LETTER_R = strokes(0.56, [[[0, BOTTOM], [0, TOP]], rightBowl(0, TOP + 0.22, 0.3, 0.22), [[0.26, TOP + 0.46], [0.56, BOTTOM]]]);
const LETTER_B = strokes(0.56, [[[0, BOTTOM], [0, TOP]], rightBowl(0, TOP + BOWL, 0.3, BOWL), rightBowl(0, BOTTOM - BOWL, 0.36, BOWL)]);
const LETTER_L = strokes(0.46, [[[0, TOP], [0, BOTTOM], [0.46, BOTTOM]]]);
const LETTER_E = strokes(0.48, [[[0.48, TOP], [0, TOP], [0, BOTTOM], [0.48, BOTTOM]], [[0, MIDDLE], [0.42, MIDDLE]]]);
const WORD = [LETTER_M, LETTER_A, LETTER_R, LETTER_B, LETTER_L, LETTER_E];

function placedLetters(): {readonly shape: DistanceField; readonly right: number} {
    const shapes: DistanceField[] = [];
    let left = LEFT;
    for (const letter of WORD) {
        shapes.push(letter.shapeAt(left));
        left += letter.width + LETTER_GAP;
    }
    return {shape: union(shapes), right: left - LETTER_GAP + STROKE};
}

function faceColor(shape: DistanceField, x: number, y: number): Rgb {
    const down = (y - TOP + STROKE) / (BOTTOM - TOP + BOTH_ENDS * STROKE);
    const face = down < MIDWAY ? mixed(FACE_TOP, FACE_MIDDLE, down / MIDWAY) : mixed(FACE_MIDDLE, FACE_BOTTOM, (down - MIDWAY) / MIDWAY);
    const edge = Math.max(UNLIT, 1 + shape(x, y) / BEVEL);
    if (edge === UNLIT) return face;
    const light = lightOn(shape, x, y) * edge;
    return light > UNLIT ? mixed(face, LIGHT, light * HIGHLIGHT) : mixed(face, DARK, -light * SHADE);
}

function ballColor(centre: Point, x: number, y: number): Rgb {
    const dx = (x - centre[0]) / BALL_RADIUS, dy = (y - centre[1]) / BALL_RADIUS, distance = Math.hypot(dx, dy);
    const turn = (Math.atan2(dy, dx) + distance * SWIRL_TWIST) / FULL_TURN_RAD;
    const swirl = SWIRL[Math.floor((turn - Math.floor(turn)) * SWIRL.length) % SWIRL.length];
    const shaded = mixed(swirl, OUTLINE_COLOR, Math.max(UNLIT, dx * BALL_SHADE.right + dy * BALL_SHADE.down + distance * distance * BALL_SHADE.rim));
    return Math.hypot(dx - BALL_GLINT[0], dy - BALL_GLINT[1]) < BALL_GLINT_RADIUS ? LIGHT : shaded;
}

export function wordmark(widthPx: number): PictureCanvas {
    const pxPerUnit = widthPx / WORDMARK_WIDTH_UNITS, canvas = new PictureCanvas(widthPx, Math.round(WORDMARK_HEIGHT_UNITS * pxPerUnit), pxPerUnit);
    const {shape, right} = placedLetters(), centre: Point = [right + OUTLINE + BALL_RADIUS + BALL_GAP, BOTTOM + STROKE - BALL_RADIUS];
    const ball = circle(centre, BALL_RADIUS), everything = union([shape, ball]);
    canvas.paint(moved(grown(everything, OUTLINE), 0, SHADOW_DROP), () => OUTLINE_COLOR, SHADOW_OPACITY);
    canvas.paint(grown(everything, OUTLINE), () => OUTLINE_COLOR);
    canvas.paint(shape, (x, y) => faceColor(shape, x, y));
    canvas.paint(ball, (x, y) => ballColor(centre, x, y));
    return canvas;
}


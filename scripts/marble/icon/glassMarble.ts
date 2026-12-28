import {clamp01, mix, smoothstep} from "../boards/noise";
import {blended, shaded} from "../boards/surfaceImage";
import type {Rgb} from "../boards/surfaceImage";
import type {Point3} from "../meshWriter";
import {dot} from "../vectors";
import {brightened, crossed, lengthOf, lit, moved, normalized, reflected} from "./iconView";
import type {IconLight, IconView} from "./iconView";

interface InnerGlass {
    readonly color: Rgb;
    readonly opacity: number;
}

const HALF = 0.5;
const FULL_TURN_RAD = Math.PI * 2;
const BLACK: Rgb = [0, 0, 0];
const INDEX_RATIO = 0.66;
const MARCH_STEPS = 64;
const LEAST_CLEAR = 0.004;
const RIBBON_DENSITY = 42;
const RIBBON_COLORS: readonly Rgb[] = [[1, 0.24, 0.05], [0.03, 0.4, 0.98], [1, 0.76, 0.04]];
const RIBBON = {twistRad: 0.95, halfTurn: 0.05, width: [0.75, 0.5], edge: [0.2, 1.25], saturation: 5} as const;
const CLEAR_COLOR: Rgb = [0.97, 0.98, 1];
const CORE_FADE = [0.56, 0.8] as const;
const AXIS_FADE = [0.03, 0.16] as const;
const VEIL = {fade: [0.05, 0.6], opacity: 0.1} as const;
const DEPTH_LIGHT = {least: 0.8, towardSun: 0.3};
const INNER_SUN = 0.8;
const GROUND_LIGHT = {ambient: 0.9, sun: 0.42};
const BODY_GLOW: Rgb = [0.36, 0.38, 0.4];
const FOCUS = {right: 0.55, up: 0.75, power: 14, color: [1, 0.93, 0.8] as Rgb, strength: 0.7};
const FRESNEL = {base: 0.05, power: 5};
const MIRRORED_GROUND = 0.5;
const SKY = {ambient: 1.9, glow: 0.1, horizon: [0.35, 0.95]} as const;
const RIM = {shade: 0.5, range: [0.5, 0.97]} as const;
const WINDOW = {right: 0.18, up: 0.62, halfAcross: 0.36, halfAlong: 0.24, softness: 0.12, strength: 0.95};
const GLINT = {right: -0.9, up: 0.5, power: 60, strength: 0.18};

function innerGlassAt([x, y, z]: Point3): InnerGlass {
    const fromAxis = Math.sqrt(x * x + z * z), fromCentre = lengthOf([x, y, z]);
    const sector = (Math.atan2(z, x) / FULL_TURN_RAD + y * RIBBON.twistRad / FULL_TURN_RAD + 1) * RIBBON_COLORS.length;
    const fromRibbon = Math.abs(sector - Math.floor(sector) - HALF) / RIBBON_COLORS.length;
    const width = RIBBON.halfTurn * (RIBBON.width[0] + RIBBON.width[1] * fromAxis);
    const across = 1 - smoothstep(width * RIBBON.edge[0], width * RIBBON.edge[1], fromRibbon);
    const sheet = across * smoothstep(AXIS_FADE[0], AXIS_FADE[1], fromAxis) * (1 - smoothstep(CORE_FADE[0], CORE_FADE[1], fromCentre));
    const veil = (1 - smoothstep(VEIL.fade[0], VEIL.fade[1], fromCentre)) * VEIL.opacity;
    return {color: blended(CLEAR_COLOR, RIBBON_COLORS[Math.floor(sector) % RIBBON_COLORS.length], clamp01(sheet * RIBBON.saturation)), opacity: Math.max(sheet, veil)};
}

function refractedInto(toCamera: Point3, normal: Point3): Point3 {
    const facing = dot(normal, toCamera), deep = 1 - INDEX_RATIO * INDEX_RATIO * (1 - facing * facing);
    return moved(moved([0, 0, 0], toCamera, -INDEX_RATIO), normal, INDEX_RATIO * facing - Math.sqrt(deep));
}

function turnedInto(rows: readonly Point3[], point: Point3): Point3 {
    return [dot(rows[0], point), dot(rows[1], point), dot(rows[2], point)];
}

function towardOffset(toSun: Point3, view: IconView, right: number, up: number): Point3 {
    return normalized(moved(moved(toSun, view.right, right), view.up, up));
}

function windowShare(mirrored: Point3, toWindow: Point3, view: IconView): number {
    if (dot(mirrored, toWindow) < 0) return 0;
    const across = normalized(crossed(view.up, toWindow)), along = crossed(toWindow, across);
    const inside = (axis: Point3, half: number): number => 1 - smoothstep(half - WINDOW.softness, half, Math.abs(dot(mirrored, axis)));
    return inside(across, WINDOW.halfAcross) * inside(along, WINDOW.halfAlong);
}

export function glassMarbleColor(normal: Point3, toCamera: Point3, view: IconView, light: IconLight, ground: Rgb, marbleTurn: readonly Point3[]): Rgb {
    const {toSun, sun, ambient} = light, inward = refractedInto(toCamera, normal), path = -2 * dot(normal, inward);
    let color = BLACK, clear = 1;
    for (let step = 0; step < MARCH_STEPS && clear > LEAST_CLEAR; step++) {
        const point = moved(normal, inward, path * (step + HALF) / MARCH_STEPS);
        if (lengthOf(point) >= CORE_FADE[1]) continue;
        const inner = innerGlassAt(turnedInto(marbleTurn, point));
        const opacity = 1 - Math.exp(-inner.opacity * RIBBON_DENSITY * path / MARCH_STEPS);
        const depthLight = DEPTH_LIGHT.least + DEPTH_LIGHT.towardSun * clamp01(dot(normalized(point), toSun) * HALF + HALF);
        color = brightened(color, inner.color, clear * opacity * depthLight);
        clear *= 1 - opacity;
    }
    color = lit(color, brightened(ambient, sun, INNER_SUN));
    color = brightened(color, brightened(lit(ground, brightened(shaded(ambient, GROUND_LIGHT.ambient), sun, GROUND_LIGHT.sun)), BODY_GLOW, 1), clear);
    const exitNormal = normalized(moved(normal, inward, path)), focus = clamp01(-dot(exitNormal, towardOffset(toSun, view, FOCUS.right, FOCUS.up))) ** FOCUS.power;
    color = brightened(color, lit(sun, FOCUS.color), focus * FOCUS.strength * clear);
    const facing = clamp01(dot(normal, toCamera)), mirrored = reflected(moved([0, 0, 0], toCamera, -1), normal);
    const skyward = smoothstep(SKY.horizon[0], SKY.horizon[1], clamp01(dot(mirrored, view.toCamera) * HALF + HALF));
    const surroundings = blended(shaded(ground, MIRRORED_GROUND), brightened([SKY.glow, SKY.glow, SKY.glow], ambient, SKY.ambient), skyward);
    color = blended(color, surroundings, mix(FRESNEL.base, 1, (1 - facing) ** FRESNEL.power));
    color = shaded(color, mix(1, RIM.shade, smoothstep(RIM.range[0], RIM.range[1], 1 - facing)));
    color = brightened(color, sun, windowShare(mirrored, towardOffset(toSun, view, WINDOW.right, WINDOW.up), view) * WINDOW.strength);
    return brightened(color, sun, clamp01(dot(mirrored, towardOffset(toSun, view, GLINT.right, GLINT.up))) ** GLINT.power * GLINT.strength);
}

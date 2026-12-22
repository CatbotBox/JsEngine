import {falloff, mixedRgb, NOTHING, over} from "./softPainter";
import type {Glow} from "./softPainter";
import {capsule, circle, polygon} from "./shapes";
import type {Shape} from "./shapes";

export interface GlowArt {
    readonly name: string;
    readonly widthUnits: number;
    readonly heightUnits: number;
    readonly headings: number;
    readonly frames: number;
    readonly pixelsPerUnit?: number;
    glowAt(cycle: number): (x: number, y: number) => Glow;
}

const SHOT_HEADINGS = 32;
const FULL_TURN = Math.PI * 2;

function bolt(shape: Shape, coreRgb: number, edgeRgb: number, haloRgb: number, coreUnits: number, haloUnits: number, haloAlpha: number): (x: number, y: number) => Glow {
    return (x, y) => {
        const distance = shape(x, y), halo = {rgb: haloRgb, alpha: falloff(Math.max(0, distance), haloUnits) * haloAlpha};
        return distance > 0 ? halo : {rgb: mixedRgb(edgeRgb, coreRgb, -distance / coreUnits), alpha: 1};
    };
}

const BULLET: GlowArt = {
    name: "bullet", widthUnits: 4.5, heightUnits: 4.5, headings: SHOT_HEADINGS, frames: 1,
    glowAt: () => bolt(capsule([-1.1, 0], [0.9, 0], 0.32), 0xffffff, 0xffe860, 0xffb830, 0.28, 0.8, 0.45),
};

const HEAVY_BULLET: GlowArt = {
    name: "heavyBullet", widthUnits: 5.5, heightUnits: 5.5, headings: SHOT_HEADINGS, frames: 1,
    glowAt: () => bolt((x, y) => Math.min(circle(0.5, 0, 0.85)(x, y), polygon([[0.6, 0.8], [-2.1, 0], [0.6, -0.8]])(x, y)), 0xfff4d0, 0xff6a20, 0xff4010, 0.7, 0.9, 0.5),
};

const NEEDLE_BULLET: GlowArt = {
    name: "needleBullet", widthUnits: 5.5, heightUnits: 5.5, headings: SHOT_HEADINGS, frames: 1,
    glowAt: () => bolt(polygon([[2.3, 0], [0.2, 0.32], [-2.2, 0.12], [-2.2, -0.12], [0.2, -0.32]]), 0xffffff, 0x90ecff, 0x30a0ff, 0.2, 0.7, 0.4),
};

const ENEMY_SHOT: GlowArt = {
    name: "enemyShot", widthUnits: 5, heightUnits: 5, headings: 1, frames: 4,
    glowAt: cycle => {
        const pulse = Math.sin(cycle * FULL_TURN);
        return (x, y) => {
            const distance = Math.hypot(x, y);
            if (distance < 0.52 + pulse * 0.08) return {rgb: 0xffffff, alpha: 1};
            if (distance < 1.02) return {rgb: mixedRgb(0xffb0f0, 0xff28c0, (distance - 0.5) / 0.4), alpha: 1};
            if (distance < 1.28) return {rgb: 0x4a0038, alpha: 1};
            return {rgb: 0xff30c8, alpha: falloff(distance - 1.28, 1.15 + pulse * 0.1) * 0.6};
        };
    },
};

const AIM_MARKER: GlowArt = {
    name: "aimMarker", widthUnits: 3, heightUnits: 3, headings: 1, frames: 1,
    glowAt: () => (x, y) => {
        const distance = Math.hypot(x, y), onAxis = Math.min(Math.abs(x), Math.abs(y)) < 0.25;
        if (distance < 0.26) return {rgb: 0xffffff, alpha: 1};
        return Math.abs(distance - 1.05) < 0.17 && !onAxis ? over({rgb: 0xffffff, alpha: 0.85}, NOTHING) : NOTHING;
    },
};

export const SHOTS: readonly GlowArt[] = [BULLET, HEAVY_BULLET, NEEDLE_BULLET, ENEMY_SHOT, AIM_MARKER];

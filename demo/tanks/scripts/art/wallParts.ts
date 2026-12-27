import {Color} from "@jsengine/engine/rendering";
import type {Random} from "@jsengine/engine/math";
import {box, crackFrom, disc, line, scattered} from "./artKit";
import type {ArtPart} from "./artParts";
import {ArenaTheme} from "./arenaThemes";
import type {WallRect} from "./wallArt";

type WallDresser = (wall: WallRect, random: Random) => readonly ArtPart[];

const PIXEL = 0.2;
const SEAM_RGB = Color.hex("#24272c");
const ROOF_RGBS = [Color.hex("#86503f"), Color.hex("#4f6c71"), Color.hex("#736959"), Color.hex("#62677e")];
const CONTAINER_RGBS = [Color.hex("#a85a46"), Color.hex("#46828b"), Color.hex("#b18c42"), Color.hex("#737f8a")];
const SNOW_RGB = Color.hex("#dde8f0");
const BAG_RGB = Color.hex("#b09e72");
const MOSS_RGB = Color.hex("#66804f");
const RELIEF = 0.22;

function alongWall(wall: WallRect, spacing: number, make: (x: number, y: number, along: number, isAcross: boolean) => readonly ArtPart[]): readonly ArtPart[] {
    const horizontal = wall.halfX >= wall.halfY, length = (horizontal ? wall.halfX : wall.halfY) * 2, count = Math.max(1, Math.round(length / spacing)), step = length / count;
    return scattered(count, index => {
        const along = (index + 0.5) * step - length / 2;
        return horizontal ? make(wall.x + along, wall.y, step, false) : make(wall.x, wall.y + along, step, true);
    });
}

function segment(x: number, y: number, along: number, across: number, isAcross: boolean, style: Omit<ArtPart, "shape">): ArtPart {
    return isAcross ? box(x, y, across, along, 0, style) : box(x, y, along, across, 0, style);
}

function seamsAlong(wall: WallRect, spacing: number): readonly ArtPart[] {
    const across = Math.min(wall.halfX, wall.halfY) - PIXEL;
    return alongWall(wall, spacing, (x, y, step, isAcross) => [segment(isAcross ? x : x + step / 2, isAcross ? y + step / 2 : y, PIXEL / 2, across, isAcross, {rgb: SEAM_RGB})]);
}

const dressTown: WallDresser = (wall, random) => {
    if (wall.border) {
        return alongWall(wall, 4, (x, y, step, isAcross) => random.next() < 0.4 ? scattered(3, stripe => [segment(x + (isAcross ? 0 : (stripe - 1) * 1.33), y + (isAcross ? (stripe - 1) * 1.33 : 0), PIXEL, PIXEL, isAcross, {rgb: Color.hex("#d3ad45")})]) : [segment(x + (isAcross ? 0 : step / 2), y + (isAcross ? step / 2 : 0), PIXEL / 2, PIXEL, isAcross, {rgb: SEAM_RGB})]);
    }
    const rgb = ROOF_RGBS[random.indexBelow(ROOF_RGBS.length)], {x, y, halfX, halfY} = wall, isTall = halfY > halfX, vents = Math.max(1, Math.round(halfX * halfY / 5));
    return [
        box(x, y, halfX - 1, halfY - 1, 0, {rgb, stripes: {periodUnits: 1.33, light: 0.82, ...(isTall ? {across: true} : {})}}),
        ...scattered(vents, index => {
            const share = (index + 0.5) / vents * 2 - 1, ventX = isTall ? x : x + share * (halfX - 1), ventY = isTall ? y + share * (halfY - 1) : y;
            return index % 2 === 1 ? [box(ventX, ventY, 0.67, 0.5, 0, {rgb: Color.hex("#a4d6e2"), casts: true})] : [box(ventX, ventY, 0.67, 0.67, 0, {rgb: Color.hex("#c0c5c8"), casts: true}), box(ventX, ventY, PIXEL, PIXEL, 0, {rgb: Color.hex("#474c50")})];
        }),
    ];
};

const dressDepot: WallDresser = (wall, random) => {
    if (wall.border) return seamsAlong(wall, 2);
    let previous = random.indexBelow(CONTAINER_RGBS.length);
    return alongWall(wall, 6, (x, y, step, isAcross) => {
        previous = (previous + 1 + random.indexBelow(CONTAINER_RGBS.length - 1)) % CONTAINER_RGBS.length;
        const rgb = CONTAINER_RGBS[previous], across = Math.min(wall.halfX, wall.halfY) - PIXEL, half = step / 2 - PIXEL / 2;
        return [
            segment(x, y, half, across, isAcross, {rgb, relief: RELIEF}),
            segment(x, y, half - PIXEL * 2, Math.max(PIXEL, across - PIXEL), isAcross, {rgb, stripes: {periodUnits: 1, light: 0.76, ...(isAcross ? {across: true} : {})}}),
            ...(random.next() < 0.5 ? [segment(x, y, 1, PIXEL, isAcross, {rgb: Color.hex("#e2e2da")})] : []),
        ];
    });
};

const dressFortress: WallDresser = (wall, random) => {
    if (!wall.border && wall.halfX === wall.halfY) {
        const half = wall.halfX;
        return [
            disc(wall.x, wall.y, half - 0.4, {rgb: Color.hex("#99a6b2"), relief: RELIEF}), disc(wall.x, wall.y, half - 1.1, {rgb: Color.hex("#5b6671"), relief: -RELIEF}),
            ...[-1, 1].flatMap(sideX => [-1, 1].map(sideY => box(wall.x + sideX * (half - 0.7), wall.y + sideY * (half - 0.7), 0.4, 0.4, 0, {rgb: Color.hex("#aab6c1")}))),
            box(wall.x, wall.y, 1, 1, 0, {rgb: Color.hex("#9a6a42"), relief: RELIEF, casts: true, stripes: {periodUnits: 0.6, light: 0.7}}), box(wall.x + 0.5, wall.y, PIXEL, PIXEL, 0, {rgb: Color.hex("#d3dbe2")}),
            ...[[-1.6, 1.1, 0.6], [-1.1, 1.6, 0.6], [1.5, -1.3, 0.5]].map(([x, y, radius]) => disc(wall.x + x, wall.y + y, radius, {rgb: SNOW_RGB})),
        ];
    }
    const across = Math.min(wall.halfX, wall.halfY), rows = wall.border ? [0] : [across - 0.5, 0.5 - across];
    return [
        ...(wall.border ? [] : [box(wall.x, wall.y, wall.halfX - 0.67, wall.halfY - 0.67, 0, {rgb: Color.hex("#4f5a65")})]),
        ...alongWall(wall, 2, (x, y, step, isAcross) => rows.flatMap(row => [segment(isAcross ? x + row : x, isAcross ? y : y + row, step / 2 - PIXEL / 2, PIXEL, isAcross, {rgb: random.next() < 0.35 ? SNOW_RGB : Color.hex("#99a6b2")})])),
    ];
};

const dressRuins: WallDresser = (wall, random) => {
    if (wall.border) return seamsAlong(wall, 2.67);
    return [
        disc(wall.x, wall.y, wall.halfX - 0.3, {rgb: Color.hex("#e4c896"), relief: RELIEF, casts: true}), disc(wall.x, wall.y, wall.halfX - 0.9, {rgb: Color.hex("#b39360")}),
        ...(random.next() < 0.6 ? crackFrom(random, wall.x, wall.y, 3, 0.6, Color.hex("#5c4526")) : []),
    ];
};

function sandbags(wall: WallRect, random: Random): readonly ArtPart[] {
    return alongWall(wall, 1.67, (x, y, step, isAcross) => {
        const tone = random.next() < 0.5 ? 1 : 0.88, half = step / 2 - PIXEL / 2;
        return [segment(x, y, half, 0.5, isAcross, {rgb: BAG_RGB, tone}), segment(isAcross ? x - PIXEL : x, isAcross ? y : y - PIXEL, half - PIXEL / 2, PIXEL / 2, isAcross, {rgb: BAG_RGB, tone: tone * 1.2})];
    });
}

const dressBunkers: WallDresser = (wall, random) => {
    if (wall.border) return sandbags(wall, random);
    return [
        ...seamsAlong(wall, 4),
        ...alongWall(wall, 4, (x, y, _step, isAcross) => random.next() < 0.6 ? [segment(x, y, 0.67, PIXEL / 2, isAcross, {rgb: SEAM_RGB})] : [disc(x, y, 0.5, {rgb: Color.hex("#7f8479")})]),
        ...scattered(Math.max(1, Math.round(wall.halfX * wall.halfY / 5)), () => [box(wall.x + random.between(-1, 1) * (wall.halfX - 0.8), wall.y + random.between(-1, 1) * (wall.halfY - 0.8), 0.5, PIXEL, 0, {rgb: MOSS_RGB})]),
    ];
};

const dressTrenches: WallDresser = (wall, random) => {
    if (!wall.border && wall.halfX === wall.halfY) {
        const inset = wall.halfX - 0.67, side = {...wall, border: true};
        return [
            box(wall.x, wall.y, wall.halfX - PIXEL, wall.halfY - PIXEL, 0, {rgb: Color.hex("#3a3028")}),
            ...sandbags({...side, y: wall.y - inset, halfX: wall.halfX - PIXEL, halfY: 0.4}, random), ...sandbags({...side, y: wall.y + inset, halfX: wall.halfX - PIXEL, halfY: 0.4}, random),
            ...sandbags({...side, x: wall.x - inset, halfX: 0.4, halfY: wall.halfY - 1.2}, random), ...sandbags({...side, x: wall.x + inset, halfX: 0.4, halfY: wall.halfY - 1.2}, random),
            box(wall.x, wall.y, 0.67, 0.5, 0, {rgb: Color.hex("#7d845c")}),
        ];
    }
    const across = Math.min(wall.halfX, wall.halfY) - PIXEL;
    return [
        ...alongWall(wall, 1, (x, y, step, isAcross) => [segment(x, y, step / 2 - PIXEL / 2, across, isAcross, {rgb: Color.hex("#9a7550"), tone: random.next() < 0.4 ? 0.86 : 1}), segment(isAcross ? x : x + step / 2, isAcross ? y + step / 2 : y, PIXEL / 2, across, isAcross, {rgb: Color.hex("#5b4229")})]),
        ...(wall.border ? [] : alongWall(wall, 5, (x, y, _step, isAcross) => [segment(x, y, PIXEL, across, isAcross, {rgb: Color.hex("#59626a")}), segment(x, y, PIXEL / 2, PIXEL / 2, isAcross, {rgb: Color.hex("#a4aeb6")})])),
    ];
};

export const WALL_DRESSERS: Readonly<Record<ArenaTheme, WallDresser>> = {
    town: dressTown,
    depot: dressDepot,
    fortress: dressFortress,
    ruins: dressRuins,
    bunkers: dressBunkers,
    trenches: dressTrenches,
};

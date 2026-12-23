import {Canvas} from "./canvas";
import type {Layer, Picture} from "./canvas";
import {flat, mixedRgb} from "./ink";
import type {StillArt} from "./still";

const ROOM_WIDTH_PX = 480;
const WALL_HEIGHT_PX = 78;
const FLOOR_HEIGHT_PX = 90;
const BEAM_HEIGHT_PX = 12;
const BEAM_SHADOW_PX = 4;
const RAIL_TOP_PX = 60;
const RAIL_HEIGHT_PX = 3;
const SKIRTING_PX = 4;
const STRIPE_PX = 16;
const PANEL_PX = 24;
const PLANK_HEIGHTS_PX = [7, 8, 9, 10, 12, 13, 15, 16] as const;
const TILE_WIDTH_PX = 30;
const FIRST_PLANK_LENGTH_PX = 74;
const PLANK_SHIFT_PX = 47;
const WALL_SHADE_PX = 5;
const BLACK = 0x000000;
const WHITE = 0xffffff;

interface WallColors {
    readonly paperRgb: number;
    readonly stripeRgb: number;
    readonly railRgb: number;
    readonly panelRgb: number;
    readonly beamRgb: number;
}

function wallPicture({paperRgb, stripeRgb, railRgb, panelRgb, beamRgb}: WallColors): Picture {
    const canvas = new Canvas(ROOM_WIDTH_PX, WALL_HEIGHT_PX), lighter = (rgb: number, share: number) => flat(mixedRgb(rgb, WHITE, share)), darker = (rgb: number, share: number) => flat(mixedRgb(rgb, BLACK, share));
    const row = (layer: Layer, top: number, height: number, ink = flat(paperRgb)): Layer => layer.rect(0, top, ROOM_WIDTH_PX, height, ink);
    canvas.detail(layer => row(layer, 0, WALL_HEIGHT_PX));
    canvas.detail(layer => {
        for (let x = 0; x < ROOM_WIDTH_PX; x += STRIPE_PX) layer.rect(x, BEAM_HEIGHT_PX, STRIPE_PX / 2, RAIL_TOP_PX - BEAM_HEIGHT_PX, flat(stripeRgb));
    });
    canvas.detail(layer => {
        row(layer, 0, BEAM_HEIGHT_PX, flat(beamRgb));
        row(layer, BEAM_HEIGHT_PX - 2, 1, lighter(beamRgb, 0.12));
        row(layer, BEAM_HEIGHT_PX - 1, 1, darker(beamRgb, 0.45));
        row(layer, BEAM_HEIGHT_PX, BEAM_SHADOW_PX, darker(paperRgb, 0.22));
    });
    canvas.detail(layer => {
        row(layer, RAIL_TOP_PX - 1, 1, darker(paperRgb, 0.3));
        row(layer, RAIL_TOP_PX, 1, lighter(railRgb, 0.22));
        row(layer, RAIL_TOP_PX + 1, RAIL_HEIGHT_PX - 2, flat(railRgb));
        row(layer, RAIL_TOP_PX + RAIL_HEIGHT_PX - 1, 1, darker(railRgb, 0.4));
        row(layer, RAIL_TOP_PX + RAIL_HEIGHT_PX, WALL_HEIGHT_PX, flat(panelRgb));
    });
    canvas.detail(layer => {
        const top = RAIL_TOP_PX + RAIL_HEIGHT_PX + 2, height = WALL_HEIGHT_PX - SKIRTING_PX - top - 1;
        for (let x = 0; x < ROOM_WIDTH_PX; x += PANEL_PX) layer.rect(x + 2, top, PANEL_PX - 4, height, darker(panelRgb, 0.24)).rect(x + 3, top + 1, PANEL_PX - 5, height - 1, lighter(panelRgb, 0.08)).rect(x + 3, top + 1, PANEL_PX - 6, height - 2, darker(panelRgb, 0.08));
        row(layer, WALL_HEIGHT_PX - SKIRTING_PX, 1, lighter(panelRgb, 0.16));
        row(layer, WALL_HEIGHT_PX - SKIRTING_PX + 1, SKIRTING_PX - 2, darker(panelRgb, 0.1));
        row(layer, WALL_HEIGHT_PX - 1, 1, darker(panelRgb, 0.55));
    });
    return canvas;
}

interface FloorColors {
    readonly boardRgbs: readonly number[];
    readonly seamRgb: number;
    readonly tiled: boolean;
}

function floorPicture({boardRgbs, seamRgb, tiled}: FloorColors): Picture {
    const canvas = new Canvas(ROOM_WIDTH_PX, FLOOR_HEIGHT_PX);
    let top = 0;
    PLANK_HEIGHTS_PX.forEach((height, board) => {
        const length = tiled ? TILE_WIDTH_PX + board * 6 : FIRST_PLANK_LENGTH_PX + board * 5, start = tiled ? ROOM_WIDTH_PX / 2 % length - (board % 2) * length / 2 : -(board * PLANK_SHIFT_PX) % length;
        canvas.detail(layer => {
            for (let x = Math.round(start) - length, piece = 0; x < ROOM_WIDTH_PX; x += length, piece++) {
                const rgb = boardRgbs[(piece * 2 + board * 3 + (piece * board) % 3) % boardRgbs.length];
                layer.rect(x, top, length, height, flat(rgb)).rect(x, top, length, 1, flat(mixedRgb(rgb, WHITE, 0.07))).rect(x + length - 1, top, 1, height, flat(seamRgb));
                if (!tiled) layer.rect(x + 12, top + 3, 16, 1, flat(mixedRgb(rgb, BLACK, 0.07))).rect(x + 36, top + height - 3, 22, 1, flat(mixedRgb(rgb, BLACK, 0.06)));
            }
            layer.rect(0, top + height - 1, ROOM_WIDTH_PX, 1, flat(seamRgb));
        });
        top += height;
    });
    for (let y = 0; y < WALL_SHADE_PX; y++) canvas.detail(layer => layer.rect(0, y, ROOM_WIDTH_PX, 1, flat(BLACK, 90 - y * 16)));
    return canvas;
}

function wall(name: string, colors: WallColors): StillArt {
    return {name, picture: () => wallPicture(colors)};
}

function floor(name: string, colors: FloorColors): StillArt {
    return {name, picture: () => floorPicture(colors)};
}

const TILED = true;
const PLANKED = false;
const WOODWORK = {railRgb: 0x7a5236, panelRgb: 0x553c2a, beamRgb: 0x3a261d};

export const ROOM: readonly StillArt[] = [
    wall("wallBrown", {paperRgb: 0x5c4434, stripeRgb: 0x604838, ...WOODWORK}),
    wall("wallGreen", {paperRgb: 0x3e5a46, stripeRgb: 0x425f4a, ...WOODWORK}),
    wall("wallBlue", {paperRgb: 0x384c70, stripeRgb: 0x3c5176, ...WOODWORK}),
    wall("wallRed", {paperRgb: 0x6c3036, stripeRgb: 0x72343a, railRgb: 0xb8863c, panelRgb: 0x553c2a, beamRgb: 0x3a261d}),
    floor("floorOak", {boardRgbs: [0x6f4c33, 0x6b4931, 0x724f35, 0x6e4b32], seamRgb: 0x573b2a, tiled: PLANKED}),
    floor("floorSlate", {boardRgbs: [0x565e6a, 0x535b67, 0x59616d], seamRgb: 0x464d58, tiled: TILED}),
    floor("floorMarble", {boardRgbs: [0x968d80, 0x908779, 0x999083], seamRgb: 0x7a7268, tiled: TILED}),
];

import {Canvas} from "../../shopkeeper/art/canvas";
import type {Picture} from "../../shopkeeper/art/canvas";
import {flat, shaded} from "../../shopkeeper/art/ink";
import type {Ink} from "../../shopkeeper/art/ink";
import {BRASS, DARK_STEEL, HOLE, LAMP_GLASS, RED_PAINT, STEEL, TILE_PX} from "./palette";

const COPPER: Ink = shaded("#ffc08a", "#d9834a", "#9a5228");
const WOOD: Ink = shaded("#c9a06a", "#98703f", "#6b4a28");
const MARK: Ink = flat("#20141a", 120);
const GROUND: Ink = flat("#20141a", 60);
const MIDDLE = TILE_PX / 2;
const PIPE_PX = 12;
const DASH_PX = 4;
const BRIDGE_WIDTH_PX = 5 * TILE_PX;
const BRIDGE_HEIGHT_PX = 2 * TILE_PX;
const PLANK_PX = 16;

type End = "up" | "right" | "down";

function pipeWith(ends: readonly End[]): Canvas {
    const canvas = new Canvas(TILE_PX, TILE_PX), toEdge = {up: [MIDDLE, -PIPE_PX], right: [TILE_PX + PIPE_PX, MIDDLE], down: [MIDDLE, TILE_PX + PIPE_PX]} as const;
    canvas.layer(layer => ends.forEach(end => layer.limb([[MIDDLE, MIDDLE], toEdge[end]], PIPE_PX, COPPER)));
    for (const end of ends) canvas.layer(layer => {
        if (end === "right") layer.rect(TILE_PX - 5, MIDDLE - 8, 5, 16, BRASS);
        else layer.rect(MIDDLE - 8, end === "up" ? 0 : TILE_PX - 5, 16, 5, BRASS);
    });
    return canvas;
}

export function pipeStraight(): Picture {
    return pipeWith(["up", "down"]).outline();
}

export function pipeBend(): Picture {
    return pipeWith(["up", "right"]).layer(layer => layer.ellipse(MIDDLE, MIDDLE, 7, 7, COPPER)).outline();
}

export function pipeTee(): Picture {
    return pipeWith(["up", "right", "down"]).layer(layer => layer.ellipse(MIDDLE, MIDDLE, 8, 8, BRASS)).layer(layer => layer.ellipse(MIDDLE, MIDDLE, 4, 4, DARK_STEEL)).outline();
}

export function pipeValve(): Picture {
    return pipeWith(["up"])
        .layer(layer => layer.ellipse(MIDDLE, MIDDLE + 3, 12, 12, STEEL))
        .layer(layer => layer.fill((x, y) => Math.abs(Math.hypot(x - MIDDLE, y - MIDDLE - 3) - 9) < 2.2, RED_PAINT))
        .layer(layer => layer.limb([[MIDDLE - 8, MIDDLE + 3], [MIDDLE + 8, MIDDLE + 3]], 3, RED_PAINT).limb([[MIDDLE, MIDDLE - 5], [MIDDLE, MIDDLE + 11]], 3, RED_PAINT))
        .outline();
}

export function pipeInlet(): Picture {
    return pipeWith(["up"])
        .layer(layer => layer.rect(3, 9, 26, 22, DARK_STEEL))
        .layer(layer => layer.ellipse(MIDDLE, 20, 8, 8, BRASS))
        .layer(layer => layer.ellipse(MIDDLE, 20, 5, 5, LAMP_GLASS))
        .detail(layer => layer.limb([[MIDDLE, 20], [MIDDLE + 3, 17]], 1.5, RED_PAINT))
        .outline();
}

export function pipeGap(): Picture {
    const dashes = (along: number): boolean => Math.floor(along / DASH_PX) % 2 === 0;
    return new Canvas(TILE_PX, TILE_PX)
        .detail(layer => layer.rect(3, 3, TILE_PX - 6, TILE_PX - 6, GROUND))
        .detail(layer => layer.fill((x, y) => {
            const nearX = Math.min(x, TILE_PX - x), nearY = Math.min(y, TILE_PX - y);
            return (nearX > 2 && nearX < 4 && nearY > 2 && dashes(y)) || (nearY > 2 && nearY < 4 && nearX > 2 && dashes(x));
        }, MARK));
}

export function pipeCrate(): Picture {
    return new Canvas(36, 32)
        .layer(layer => layer.limb([[9, 10], [26, 6]], 7, COPPER).limb([[12, 6], [28, 12]], 6, COPPER))
        .layer(layer => layer.rect(2, 12, 32, 18, WOOD))
        .layer(layer => layer.rect(2, 12, 32, 3, BRASS).rect(2, 20, 32, 2, DARK_STEEL))
        .layer(layer => layer.rect(4, 12, 3, 18, WOOD).rect(29, 12, 3, 18, WOOD))
        .outline();
}

export function bridge(): Picture {
    return new Canvas(BRIDGE_WIDTH_PX, BRIDGE_HEIGHT_PX)
        .layer(layer => layer.rect(0, 0, BRIDGE_WIDTH_PX, BRIDGE_HEIGHT_PX, STEEL))
        .layer(layer => {
            for (let x = 0; x < BRIDGE_WIDTH_PX; x += PLANK_PX) layer.rect(x + 1, 8, PLANK_PX - 2, BRIDGE_HEIGHT_PX - 16, WOOD);
        })
        .layer(layer => layer.rect(0, 2, BRIDGE_WIDTH_PX, 5, BRASS).rect(0, BRIDGE_HEIGHT_PX - 7, BRIDGE_WIDTH_PX, 5, BRASS))
        .detail(layer => {
            for (let x = PLANK_PX / 2; x < BRIDGE_WIDTH_PX; x += PLANK_PX) layer.rect(x, 11, 2, 2, HOLE).rect(x, BRIDGE_HEIGHT_PX - 13, 2, 2, HOLE);
        })
        .outline();
}

import {Canvas} from "../../shopkeeper/art/canvas";
import type {Picture} from "../../shopkeeper/art/canvas";
import {flat, shaded} from "../../shopkeeper/art/ink";
import type {Ink} from "../../shopkeeper/art/ink";
import {Facing, feetOf, FRAME_HEIGHT_PX, FRAME_WIDTH_PX, MIDDLE_PX} from "./diggers";
import type {Pose} from "./diggers";
import {BRASS, DARK_STEEL, HOLE, STEEL} from "./palette";

const LEATHER: Ink = shaded("#c08a5a", "#8f5f38", "#5f3c22");
const BLUE_STEEL: Ink = shaded("#cfe6f2", "#8fb4c8", "#567688");
const WOOD: Ink = shaded("#c9a06a", "#98703f", "#6b4a28");
const GLOW: Ink = flat("#ffb347");
const WHITE: Ink = flat("#ffffff");
const NIGHT: Ink = flat("#20141a");

export function jacketOn({facing, stride, rise}: Pose): Picture {
    const top = 1 + rise, isSide = facing === Facing.Right, canvas = new Canvas(FRAME_WIDTH_PX, FRAME_HEIGHT_PX);
    canvas.layer(layer => layer.fill((x, y) => ((x - MIDDLE_PX) / (isSide ? 7 : 8.5)) ** 2 + ((y - top - 20) / 6.5) ** 2 <= 1 && y > top + 15 && y < top + 24, LEATHER));
    canvas.layer(layer => layer.rect(MIDDLE_PX - (isSide ? 3 : 4), top + 17, isSide ? 6 : 8, 5, BLUE_STEEL));
    canvas.detail(layer => layer.rect(MIDDLE_PX - 3, top + 18, 1, 1, HOLE).rect(MIDDLE_PX + 2, top + 18, 1, 1, HOLE));
    if (!isSide) for (const side of [-1, 1]) canvas.layer(layer => layer.ellipse(MIDDLE_PX + side * 7.5, top + 17 + side * stride * 0.5, 2.8, 2.2, BLUE_STEEL));
    return canvas;
}

export function bootsOn(pose: Pose): Picture {
    const canvas = new Canvas(FRAME_WIDTH_PX, FRAME_HEIGHT_PX);
    for (const [x, y] of feetOf(pose)) canvas.layer(layer => layer.ellipse(x, y - 0.5, 3.8, 3, BRASS)).detail(layer => layer.rect(Math.round(x) - 3, Math.round(y) + 1, 6, 1, DARK_STEEL));
    return canvas;
}

export function hammer(head: Ink = STEEL): Picture {
    return new Canvas(20, 26).layer(layer => layer.limb([[10, 6], [10, 24]], 3, WOOD)).layer(layer => layer.rect(3, 2, 14, 8, head)).layer(layer => layer.rect(8, 1, 4, 10, DARK_STEEL)).outline();
}

export function steelHammer(): Picture {
    return hammer(BLUE_STEEL);
}

export function steelPick(): Picture {
    return new Canvas(24, 26).layer(layer => layer.limb([[12, 5], [12, 24]], 3, LEATHER)).layer(layer => layer.polygon([[0, 10], [5, 4], [12, 1], [19, 4], [24, 10], [18, 7], [12, 6], [6, 7]], BLUE_STEEL)).layer(layer => layer.rect(10, 1, 5, 6, BRASS)).outline();
}

export function steelWrench(): Picture {
    return new Canvas(18, 26).layer(layer => layer.limb([[9, 9], [9, 23]], 4, BLUE_STEEL)).layer(layer => layer.ellipse(9, 7, 7, 6.5, BLUE_STEEL)).cut(layer => layer.rect(7, 0, 4, 7, HOLE)).layer(layer => layer.rect(7, 16, 5, 7, BRASS)).outline();
}

export function plate(): Picture {
    return new Canvas(18, 14).layer(layer => layer.polygon([[1, 8], [8, 2], [17, 5], [10, 12]], BLUE_STEEL)).detail(layer => layer.rect(5, 7, 1, 1, HOLE).rect(12, 6, 1, 1, HOLE)).outline();
}

export function jacket(): Picture {
    return new Canvas(22, 22).layer(layer => layer.polygon([[6, 2], [16, 2], [21, 8], [18, 11], [17, 21], [5, 21], [4, 11], [1, 8]], LEATHER)).layer(layer => layer.rect(7, 6, 8, 8, BLUE_STEEL)).detail(layer => layer.rect(8, 7, 1, 1, HOLE).rect(13, 7, 1, 1, HOLE)).outline();
}

export function boots(): Picture {
    return new Canvas(22, 18).layer(layer => layer.rect(2, 2, 6, 11, LEATHER).rect(12, 2, 6, 11, LEATHER)).layer(layer => layer.rect(1, 11, 9, 5, BRASS).rect(11, 11, 9, 5, BRASS)).outline();
}

export function smelter(): Picture {
    return new Canvas(40, 36)
        .layer(layer => layer.polygon([[6, 12], [34, 12], [30, 32], [10, 32]], DARK_STEEL))
        .layer(layer => layer.ellipse(20, 12, 15, 6, STEEL))
        .layer(layer => layer.ellipse(20, 12, 12, 4, GLOW))
        .layer(layer => layer.rect(3, 16, 34, 3, BRASS))
        .layer(layer => layer.rect(8, 30, 5, 5, DARK_STEEL).rect(27, 30, 5, 5, DARK_STEEL))
        .outline();
}

export function workbench(): Picture {
    return new Canvas(56, 34)
        .layer(layer => layer.rect(5, 16, 5, 17, WOOD).rect(46, 16, 5, 17, WOOD))
        .layer(layer => layer.rect(2, 10, 52, 9, WOOD))
        .layer(layer => layer.polygon([[16, 3], [40, 3], [34, 8], [32, 11], [24, 11], [22, 8]], STEEL))
        .layer(layer => layer.rect(4, 7, 8, 4, BLUE_STEEL))
        .outline();
}

export function barBack(): Picture {
    return new Canvas(33, 6).detail(layer => layer.rect(0, 0, 33, 6, NIGHT));
}

export function barPart(): Picture {
    return new Canvas(3, 2).detail(layer => layer.rect(0, 0, 3, 2, WHITE));
}

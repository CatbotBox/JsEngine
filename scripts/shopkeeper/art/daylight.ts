import {Color} from "../../../src/engine/rendering";
import {Canvas} from "./canvas";
import {flat, flatRgb, mixedRgb} from "./ink";
import {BRASS, DARK_OAK, IRON, NIGHT} from "./materials";
import type {StillArt} from "./still";

const VIEW_WIDTH_PX = 24;
const VIEW_HEIGHT_PX = 48;
const SKY_TOP_RGB = Color.hex("#b4d4ec");
const SKY_LOW_RGB = Color.hex("#f8f0dc");
const SKYLINE_PX = 26;
const FAR_ROOF = flat("#a8b8cc");
const NEAR_WALL = flat("#d8ccb8");
const NEAR_ROOF = flat("#a08c94");
const STREET = flat("#c4b49c");
const STREET_LINE = flat("#ac9c88");
const HILL = flat("#a4c498");
const WINDOW_WIDTH_PX = 14;
const WINDOW_HEIGHT_PX = 30;
const WARM_LIGHT = "#ffe8b0";
const LIGHT_BANDS = 4;
const LIGHT_BAND_ALPHA = 14;
const GLOW_SIZE_PX = 54;
const GLOW_RINGS = 6;
const GLOW_RING_ALPHA = 11;

function sky(canvas: Canvas, heightPx: number): void {
    const bands = 6;
    for (let band = 0; band < bands; band++) canvas.detail(layer => layer.rect(0, Math.floor(band * heightPx / bands), canvas.widthPx, Math.ceil(heightPx / bands), flatRgb(mixedRgb(SKY_TOP_RGB, SKY_LOW_RGB, band / (bands - 1)))));
}

const STREET_VIEW: StillArt = {
    name: "streetView",
    picture: () => {
        const canvas = new Canvas(VIEW_WIDTH_PX, VIEW_HEIGHT_PX);
        sky(canvas, SKYLINE_PX);
        canvas.detail(layer => layer.ellipse(4, SKYLINE_PX + 4, 14, 10, HILL).polygon([[12, 18], [18, 12], [25, 18]], FAR_ROOF).rect(13, 18, 11, 12, flat("#c8ccd0")));
        canvas.detail(layer => layer.polygon([[13, 22], [21, 14], [29, 22]], NEAR_ROOF).rect(15, 22, 10, 12, NEAR_WALL).rect(18, 25, 3, 4, flat("#f8dc90")));
        canvas.detail(layer => layer.rect(0, 33, VIEW_WIDTH_PX, 15, STREET).rect(2, 36, 7, 1, STREET_LINE).rect(13, 38, 8, 1, STREET_LINE).rect(5, 41, 9, 1, STREET_LINE));
        return canvas;
    },
};

const WINDOW_VIEW: StillArt = {
    name: "windowView",
    picture: () => {
        const canvas = new Canvas(WINDOW_WIDTH_PX - 4, WINDOW_HEIGHT_PX - 4);
        sky(canvas, canvas.heightPx);
        canvas.detail(layer => layer.rect(1, 7, 5, 1, flat("#ffffff")).rect(3, 6, 4, 1, flat("#ffffff")).ellipse(2, 26, 7, 6, HILL).polygon([[5, 20], [8, 15], [12, 20]], FAR_ROOF).rect(6, 20, 5, 6, flat("#c8ccd0")));
        return canvas;
    },
};

const WINDOW: StillArt = {
    name: "window",
    picture: () => {
        const canvas = new Canvas(WINDOW_WIDTH_PX, WINDOW_HEIGHT_PX);
        canvas.detail(layer => layer.rect(0, 0, WINDOW_WIDTH_PX, WINDOW_HEIGHT_PX, NIGHT));
        canvas.layer(layer => layer.rect(1, 1, WINDOW_WIDTH_PX - 2, WINDOW_HEIGHT_PX - 2, DARK_OAK));
        canvas.detail(layer => layer.rect(2, 2, 10, 24, NIGHT));
        canvas.cut(layer => layer.rect(3, 3, 8, 22, NIGHT));
        canvas.detail(layer => layer.rect(6, 3, 1, 22, DARK_OAK).rect(3, 11, 8, 1, DARK_OAK).rect(0, 26, WINDOW_WIDTH_PX, 1, flat("#c48a50")).rect(0, 27, WINDOW_WIDTH_PX, 1, flat("#9a663a")).rect(0, 28, WINDOW_WIDTH_PX, 1, NIGHT));
        canvas.cut(layer => layer.rect(0, 29, WINDOW_WIDTH_PX, 1, NIGHT));
        return canvas;
    },
};

const DOOR_LIGHT: StillArt = {
    name: "doorLight",
    picture: () => {
        const canvas = new Canvas(66, 24);
        for (let band = 0; band < LIGHT_BANDS; band++) {
            const inset = band * 1.5;
            canvas.glow(layer => layer.polygon([[4 + inset * 1.5, inset], [32 - inset, inset], [62 - inset * 2, 24 - inset], [24 + inset, 24 - inset]], flat(WARM_LIGHT, LIGHT_BAND_ALPHA)));
        }
        return canvas;
    },
};

const LAMP_GLOW: StillArt = {
    name: "lampGlow",
    picture: () => {
        const canvas = new Canvas(GLOW_SIZE_PX, GLOW_SIZE_PX), middle = GLOW_SIZE_PX / 2;
        for (let ring = 1; ring <= GLOW_RINGS; ring++) canvas.glow(layer => layer.ellipse(middle, middle, middle * ring / GLOW_RINGS, middle * ring / GLOW_RINGS, flat(WARM_LIGHT, GLOW_RING_ALPHA)));
        return canvas;
    },
};

const WALL_LAMP: StillArt = {
    name: "wallLamp",
    picture: () => new Canvas(12, 18)
        .detail(layer => layer.rect(5, 13, 2, 4, IRON).rect(2, 13, 8, 1, IRON))
        .layer(layer => layer.stamp([" gggg ", "gggggg"], 3, 11, {g: BRASS}))
        .layer(layer => layer.stamp([" ff ", "ffff", "ffff", "ffff", "ffff", "ffff"], 4, 5, {f: flat("#ffe28a")}))
        .detail(layer => layer.rect(5, 6, 2, 4, flat("#fffbe4")))
        .layer(layer => layer.stamp(["  g  ", " ggg ", "ggggg"], 3, 2, {g: BRASS}))
        .outline(),
};

export const DAYLIGHT: readonly StillArt[] = [STREET_VIEW, WINDOW_VIEW, WINDOW, DOOR_LIGHT, LAMP_GLOW, WALL_LAMP];

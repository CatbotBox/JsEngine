import {Color} from "../../color";
import {describe, expect, test} from "../../../testing/harness";
import {rasterizeTriangleBand, sumSamples, TRI_STRIDE} from "./rasterKernel";
import {BLUE_SUM_MASK, GREEN_SUM_MASK, GREEN_SUM_SHIFT, RED_SUM_SHIFT, UNCOVERED_COUNT_SHIFT} from "./rasterTarget";

const WIDTH = 4, HEIGHT = 4;
const NO_TEXTURE = -1;
const NO_SPECULAR = 0;
const FAR_DEPTH_FADE = 1000;
const FULL_QUANT_MASK = 0xFFFFFF;
const OPAQUE_BLACK_TEXEL = 0xFF000000 | 0;
const TEXTURE_DESCRIPTOR_STRIDE = 49;
const SINGLE_TEXEL_LEVEL = [0, 1, 1];
const COVERING_TRIANGLE: [number, number][] = [[0, 0], [0, 4], [4, 0]];

interface TriangleOptions {
    readonly color?: Color;
    readonly specular?: number;
    readonly textureId?: number;
}

function packTriangle(points: [number, number][], {color = Color.hex("#ffffff"), specular = NO_SPECULAR, textureId = NO_TEXTURE}: TriangleOptions = {}): { floats: Float32Array, ints: Int32Array } {
    const floats = new Float32Array(TRI_STRIDE);
    const ints = new Int32Array(floats.buffer);
    for (let i = 0; i < 3; i++) {
        floats[i * 2] = points[i][0];
        floats[i * 2 + 1] = points[i][1];
        floats[6 + i] = 1;
        ints[9 + i] = color;
        ints[20 + i] = specular;
    }
    ints[18] = textureId;
    return {floats, ints};
}

function rasterize(points: [number, number][], options: TriangleOptions = {}, texels: Int32Array = new Int32Array(0), textureTable: Int32Array = new Int32Array(0)): { depth: Float32Array, color: Int32Array } {
    const {floats, ints} = packTriangle(points, options);
    const depth = new Float32Array(WIDTH * HEIGHT).fill(Number.POSITIVE_INFINITY);
    const color = new Int32Array(WIDTH * HEIGHT);
    rasterizeTriangleBand(floats, ints, 1, null, 0, 0, depth, color, texels, textureTable, WIDTH, 0, HEIGHT, FAR_DEPTH_FADE, FULL_QUANT_MASK);
    return {depth, color};
}

function singleTexelTexture(texel: number): { texels: Int32Array, table: Int32Array } {
    const table = new Int32Array(TEXTURE_DESCRIPTOR_STRIDE);
    table.set(SINGLE_TEXEL_LEVEL, 1);
    return {texels: new Int32Array([texel]), table};
}

describe("rasterizeTriangleBand sampling", () => {
    test("samples cell centers: a triangle around (0.5, 0.5) that misses the corner still draws cell (0,0)", () => {
        const {depth} = rasterize([[0.3, 0.3], [0.3, 1], [1, 0.3]]);
        expect(depth[0]).toBe(1);
        expect(depth[1]).toBe(Number.POSITIVE_INFINITY);
    });

    test("a triangle that only touches the corner of a cell does not draw it", () => {
        const {depth} = rasterize([[0, 0], [0, 0.4], [0.4, 0]]);
        expect(depth[0]).toBe(Number.POSITIVE_INFINITY);
    });

    test("draws exactly the samples inside its three edges, also for slivers and for triangles reaching past the frame", () => {
        const steps = [-3, -0.75, 0.25, 1.5, 2.5, 4, 6.25], corners = steps.flatMap((x, i) => steps.map((y, j): [number, number] => [x + j / 8, y + i / 8]));
        const isInside = (points: [number, number][], x: number, y: number): boolean => points.every(([fromX, fromY], corner) => {
            const [toX, toY] = points[(corner + 1) % points.length];
            return (toX - fromX) * (y - fromY) - (toY - fromY) * (x - fromX) <= 0;
        });
        let partlyDrawn = 0;
        for (let i = 0; i < 2000; i++) {
            const points = [corners[i % 49], corners[(i * 5 + 11) % 49], corners[(i * 17 + (i >> 5)) % 49]], [[ax, ay], [bx, by], [cx, cy]] = points;
            const winding = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
            if (winding === 0) continue;
            if (winding > 0) points.reverse();
            const drawn = Array.from(rasterize(points).depth, depth => depth === 1);
            expect(drawn).toEqual(Array.from(drawn, (_, cell) => isInside(points, cell % WIDTH + 0.5, Math.floor(cell / WIDTH) + 0.5)));
            if (drawn.includes(true) && drawn.includes(false)) partlyDrawn++;
        }
        expect(partlyDrawn > 1000).toBe(true);
    });

    test("of two triangles at the same depth the later one shows", () => {
        const first = packTriangle(COVERING_TRIANGLE, {color: Color.hex("#ff0000")}), second = packTriangle(COVERING_TRIANGLE, {color: Color.hex("#00ff00")});
        const floats = new Float32Array([...first.floats, ...second.floats]), depth = new Float32Array(WIDTH * HEIGHT).fill(Number.POSITIVE_INFINITY), color = new Int32Array(WIDTH * HEIGHT);
        const ints = new Int32Array(floats.buffer);
        ints.set(first.ints, 0);
        ints.set(second.ints, TRI_STRIDE);
        rasterizeTriangleBand(floats, ints, 2, null, 0, 0, depth, color, new Int32Array(0), new Int32Array(0), WIDTH, 0, HEIGHT, FAR_DEPTH_FADE, FULL_QUANT_MASK);
        expect(color[0]).toBe(Color.hex("#00ff00"));
    });

    test("only one winding is visible", () => {
        const visible = rasterize([[0, 0], [0, 4], [4, 0]]);
        const culled = rasterize([[0, 0], [4, 0], [0, 4]]);
        expect(visible.depth[0]).toBe(1);
        expect(culled.depth[0]).toBe(Number.POSITIVE_INFINITY);
    });
});

describe("rasterizeTriangleBand specular", () => {
    test("specular is added after the texel, so a black texel still shows the highlight", () => {
        const {texels, table} = singleTexelTexture(OPAQUE_BLACK_TEXEL);
        const highlight = Color.hex("#406080");
        const lit = rasterize(COVERING_TRIANGLE, {specular: highlight, textureId: 0}, texels, table);
        const unlit = rasterize(COVERING_TRIANGLE, {textureId: 0}, texels, table);
        expect(lit.color[0]).toBe(highlight);
        expect(unlit.color[0]).toBe(0);
    });

    test("specular is not tinted by the texel and saturates per channel", () => {
        const {texels, table} = singleTexelTexture(0xFFFF0000 | 0);
        const {color} = rasterize(COVERING_TRIANGLE, {specular: Color.hex("#202020"), textureId: 0}, texels, table);
        expect(color[0]).toBe(Color.hex("#ff2020"));
    });

    test("untextured specular matches the summed and clamped vertex color", () => {
        for (const [diffuse, specular, summed] of [[Color.hex("#102030"), Color.hex("#010203"), Color.hex("#112233")], [Color.hex("#f0f0f0"), Color.hex("#404040"), Color.hex("#ffffff")], [Color.hex("#80ff00"), Color.hex("#80ff10"), Color.hex("#ffff10")]]) {
            const split = rasterize(COVERING_TRIANGLE, {color: diffuse, specular});
            const combined = rasterize(COVERING_TRIANGLE, {color: summed});
            expect(Array.from(split.color)).toEqual(Array.from(combined.color));
        }
    });
});

describe("sumSamples", () => {
    const INF = Number.POSITIVE_INFINITY;

    function sumsOf(depths: number[], colors: Color[], width: number, samplesX: number, samplesY: number, firstRow: number = 0) {
        const rows = depths.length / (width * samplesX), sums = depths.length / (samplesX * samplesY);
        const nearest = new Float32Array(sums), redAndBlue = new Int32Array(sums), greenAndUncovered = new Int32Array(sums);
        sumSamples(new Float32Array(depths), new Int32Array(colors), nearest, redAndBlue, greenAndUncovered, width, samplesX, samplesY, firstRow, rows);
        return Array.from(nearest, (depth, i) => ({
            depth, uncovered: greenAndUncovered[i] >> UNCOVERED_COUNT_SHIFT,
            rgb: [redAndBlue[i] >> RED_SUM_SHIFT, (greenAndUncovered[i] >> GREEN_SUM_SHIFT) & GREEN_SUM_MASK, redAndBlue[i] & BLUE_SUM_MASK],
        }));
    }

    test("each pixel gets its nearest depth, the sum of its covered samples per channel and the number of uncovered ones", () => {
        const depths = [3, 2, INF, 5, 4, INF, INF, INF], colors = [Color.hex("#010203"), Color.hex("#102030"), Color.hex("#ffffff"), Color.hex("#0a0b0c"), Color.hex("#100000"), Color.BLACK, Color.BLACK, Color.BLACK];
        expect(sumsOf(depths, colors, 2, 2, 2)).toEqual([
            {depth: 2, uncovered: 1, rgb: [0x21, 0x22, 0x33]},
            {depth: 5, uncovered: 3, rgb: [0x0A, 0x0B, 0x0C]},
        ]);
        expect(sumsOf(depths, colors, 2, 2, 1, 1).slice(2)).toEqual([{depth: 4, uncovered: 1, rgb: [0x10, 0, 0]}, {depth: INF, uncovered: 2, rgb: [0, 0, 0]}]);
    });

    test("sixteen white or sixteen uncovered samples do not spill into another channel", () => {
        const samples = 16, full = samples * 255;
        expect(sumsOf(new Array(samples).fill(1), new Array(samples).fill(Color.hex("#ffffff")), 1, 4, 4)).toEqual([{depth: 1, uncovered: 0, rgb: [full, full, full]}]);
        expect(sumsOf(new Array(samples).fill(INF), new Array(samples).fill(Color.hex("#ffffff")), 1, 4, 4)).toEqual([{depth: INF, uncovered: samples, rgb: [0, 0, 0]}]);
    });
});

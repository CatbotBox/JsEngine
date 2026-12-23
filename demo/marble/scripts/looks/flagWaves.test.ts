import {describe, expect, test} from "@jsengine/engine/testing";
import {Mesh} from "@jsengine/engine/rendering/3d";
import {wavedCloth} from "./flagWaves";

const CLOTH = Mesh.parseObj("o Cloth\nv 0 1 0\nv -1 1 0\nv -1 0 0\nvn 0 0 -1\nf 1//1 2//1 3//1\n");
const QUARTER = 0.25;

describe("waved cloth", () => {
    test("stays fixed at the pole and sways at the free end", () => {
        const waved = wavedCloth(CLOTH, QUARTER), depths = Array.from({length: waved.vertCount}, (_, vertex) => [waved.vertices.raw[vertex * 3], waved.vertices.raw[vertex * 3 + 2]]);
        for (const [x, z] of depths) {
            if (x === 0) expect(z).toBeCloseTo(0);
            else expect(Math.abs(z)).toBeGreaterThan(0.01);
        }
        expect(CLOTH.vertices.raw[5]).toBe(0);
    });

    test("comes back to its first shape after a whole wave", () => {
        const first = wavedCloth(CLOTH, 0), later = wavedCloth(CLOTH, 1);
        first.data.raw.forEach((value, index) => expect(later.data.raw[index]).toBeCloseTo(value));
    });
});

import {describe, expect, test} from "../../engine/testing/harness";
import {isPackable, MOST_PACK_BYTES_MEANT, MOST_PACKED_FILE_BYTES, packsOf} from "./filePacks";
import type {FilePack, PackableFile} from "./filePacks";

const PICTURES = 200;
const PICTURE_BYTES = 3000;
const NOTHING_FIRST: ReadonlySet<string> = new Set();

function pictures(count: number, changedOrNone?: number): PackableFile[] {
    return Array.from({length: count}, (_, index) => ({path: `sprites/picture${index}.png`, bytes: new Uint8Array(PICTURE_BYTES).fill(index === changedOrNone ? 255 : index % 200)}));
}

function textOf({bytes, files}: FilePack, path: string): string | undefined {
    const place = files.find(file => file.path === path);
    return place === undefined ? undefined : Buffer.from(bytes.subarray(place.offset, place.offset + place.size)).toString();
}

describe("the packs of a site", () => {
    test("hold every file once, where its offset and size say", () => {
        const files = ["a.png", "b.png", "c.json", "d.json"].map(path => ({path, bytes: Buffer.from(`inside ${path}`)})), packs = packsOf(files);
        expect(packs.map(({files: packed}) => packed.map(({path}) => path)).sort()).toEqual([["a.png", "b.png"], ["c.json", "d.json"]]);
        for (const {path} of files) expect(packs.map(pack => textOf(pack, path)).filter(text => text !== undefined)).toEqual([`inside ${path}`]);
    });

    test("changing one file changes one pack, and a new file changes no more than its own", () => {
        const bytesByPath = (packs: readonly FilePack[]): Map<string, string> => new Map(packs.map(({path, bytes}) => [path, Buffer.from(bytes).toString("base64")]));
        const before = bytesByPath(packsOf(pictures(PICTURES)));
        const changedIn = (after: Map<string, string>): number => [...after].filter(([path, bytes]) => before.get(path) !== bytes).length;
        expect(before.size > 2).toBe(true);
        expect(changedIn(bytesByPath(packsOf(pictures(PICTURES, 17))))).toBe(1);
        expect(changedIn(bytesByPath(packsOf(pictures(PICTURES + 1))))).toBe(1);
    });

    test("stay about as small as meant", () => {
        expect(packsOf(pictures(PICTURES)).filter(({bytes}) => bytes.length > 2 * MOST_PACK_BYTES_MEANT).map(({path}) => path)).toEqual([]);
    });

    test("a game inside another one gets packs of its own, in its folder", () => {
        const packs = packsOf([...pictures(3), {path: "games/inner/a.png", bytes: Buffer.from("a"), startOf: "games/inner"}, {path: "games/inner/b.png", bytes: Buffer.from("b"), startOf: "games/inner"}]);
        expect(packs.map(({path, startOf}) => [path, startOf])).toEqual([["games/inner/jsengine.packs/contents0of1.pack", "games/inner"], ["jsengine.packs/contents0of1.pack", undefined]]);
    });

    test("take only small files that a start needs", () => {
        const file = {path: "a.png", size: 10, mtimeMs: 0};
        expect(isPackable(file, NOTHING_FIRST)).toBe(true);
        expect(isPackable({...file, lazy: true, startOf: "games/inner"}, NOTHING_FIRST)).toBe(true);
        expect([{...file, lazy: true}, {...file, statOnly: true}, {...file, size: MOST_PACKED_FILE_BYTES + 1}, {...file, gzipParts: [5]}].filter(other => isPackable(other, NOTHING_FIRST))).toEqual([]);
        expect(isPackable(file, new Set(["a.png"]))).toBe(false);
    });
});

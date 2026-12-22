import {describe, expect, test} from "../../testing/harness";
import {SpriteImage} from "./spriteImage";
import {registerBuiltinImageDecoders} from "../../assets/image/builtinDecoders";
import {inflate} from "../../assets/image/inflate";
import {fsFileSource} from "../../testing/fsFileSource";
import type {SyncFileSystem} from "../../testing/fsFileSource";

const disk = {files: fsFileSource(require("fs") as SyncFileSystem), inflate};

registerBuiltinImageDecoders();

describe("SpriteImage", () => {
    test("instances are frozen", () => {
        const image = SpriteImage.solid(1, 1, 0xFF0000);
        expect(Object.isFrozen(image)).toBe(true);
    });

    test("fromPixels copies the caller's buffer", () => {
        const rgba = new Uint8Array([1, 2, 3, 255]);
        const image = SpriteImage.fromPixels(1, 1, rgba);
        rgba[0] = 99;
        expect(image.rgba[0]).toBe(1);
    });

    test("fromPixels validates the byte count", () => {
        expect(() => SpriteImage.fromPixels(2, 2, new Uint8Array(4))).toThrow();
    });

    test("draws one pixel per unit unless pixelsPerUnit says otherwise", () => {
        const plain = SpriteImage.fromPixels(6, 3, new Uint8Array(72)), fine = SpriteImage.fromPixels(6, 3, new Uint8Array(72), 1.5);
        expect([plain.pixelsPerUnit, plain.widthUnits, plain.heightUnits]).toEqual([1, 6, 3]);
        expect([fine.pixelsPerUnit, fine.widthUnits, fine.heightUnits]).toEqual([1.5, 4, 2]);
        expect([fine.sizeX, fine.sizeY]).toEqual([6, 3]);
    });

    test("fromPixels rejects a pixelsPerUnit that is not a finite number above 0", () => {
        for (const pixelsPerUnit of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
            expect(() => SpriteImage.fromPixels(1, 1, new Uint8Array(4), pixelsPerUnit)).toThrow(`SpriteImage: pixelsPerUnit must be a finite number above 0, got ${pixelsPerUnit}`);
        }
    });

    test("solid fills every pixel with the color at full alpha", () => {
        const image = SpriteImage.solid(2, 1, 0x336699);
        expect(image.sizeX).toBe(2);
        expect(image.sizeY).toBe(1);
        expect([...image.rgba]).toEqual([0x33, 0x66, 0x99, 255, 0x33, 0x66, 0x99, 255]);
    });

    test("fromPattern maps characters through the palette, unknowns transparent, short rows padded", () => {
        const image = SpriteImage.fromPattern(["#.", "#"], {"#": 0xFF0000});
        expect(image.sizeX).toBe(2);
        expect(image.sizeY).toBe(2);
        expect(image.rgba[3]).toBe(255);
        expect(image.rgba[7]).toBe(0);
        expect(image.rgba[11]).toBe(255);
        expect(image.rgba[15]).toBe(0);
    });

    test("fromFile decodes once per path and returns the cached instance", () => {
        const path = "./demo/3d/models/cube/checker.png";
        const first = SpriteImage.fromFile(path, disk);
        const second = SpriteImage.fromFile(path, disk);
        expect(first === second).toBe(true);
        expect(first.sizeX > 0).toBe(true);
        expect(first.rgba.length).toBe(first.sizeX * first.sizeY * 4);
    });
});

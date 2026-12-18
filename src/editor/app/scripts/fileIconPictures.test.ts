import {describe, expect, test} from "@jsengine/engine/testing";
import {BUILT_IN_PICTURES} from "../../model/fileTypePictures";
import {builtInPictureSprite} from "./fileIconPictures";
import {FILE_ICON_PICTURE_PX} from "./fileIconPictureSizes";
import type {FileIconPictureSize} from "./fileIconPictureSizes";

const SIZES = Object.keys(FILE_ICON_PICTURE_PX) as FileIconPictureSize[];
const RGBA_CHANNELS = 4;
const OPAQUE = 255;
const TRANSPARENT = 0;

describe("built-in file icon pictures", () => {
    test("every built-in picture has a white, partly opaque sprite at each size, decoded once", () => {
        for (const size of SIZES) {
            for (const picture of BUILT_IN_PICTURES) {
                const sprite = builtInPictureSprite(picture, size)!;
                expect([picture, sprite.sizeX, sprite.sizeY]).toEqual([picture, FILE_ICON_PICTURE_PX[size], FILE_ICON_PICTURE_PX[size]]);
                const alphas = sprite.rgba.filter((_, index) => index % RGBA_CHANNELS === RGBA_CHANNELS - 1);
                expect(alphas.some(alpha => alpha === OPAQUE) && alphas.some(alpha => alpha === TRANSPARENT)).toBe(true);
                expect(sprite.rgba.every((value, index) => index % RGBA_CHANNELS === RGBA_CHANNELS - 1 || value === OPAQUE)).toBe(true);
                expect(builtInPictureSprite(picture, size)).toBe(sprite);
            }
        }
    });
});

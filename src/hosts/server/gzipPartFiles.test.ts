import {gzipSync} from "zlib";
import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryFileSource} from "../../engine/testing/memoryPlatform";
import {GzipPartFiles} from "./gzipPartFiles";
import {gzipPartPath} from "./gzipPartPath";

const PATH = "sounds/fire.wav";
const PLAIN_PATH = "assets/config.asset.json";
const PLAIN_TEXT = "{}";
const TEXT = "a long sound, ".repeat(50);
const FIRST_PART_BYTES = 10;

function filesInParts(): GzipPartFiles {
    const zipped = new Uint8Array(gzipSync(TEXT));
    return new GzipPartFiles(new MemoryFileSource({
        [PLAIN_PATH]: PLAIN_TEXT,
        [gzipPartPath(PATH, 0)]: zipped.slice(0, FIRST_PART_BYTES),
        [gzipPartPath(PATH, 1)]: zipped.slice(FIRST_PART_BYTES),
    }));
}

describe("the files of a site's production build", () => {
    test("are there when they were written as compressed parts", () => {
        const files = filesInParts();
        expect([files.exists(PATH), files.exists(PLAIN_PATH), files.exists("sounds/missing.wav")]).toEqual([true, true, false]);
        expect([files.readText(PATH), new TextDecoder().decode(files.readBytes(PATH))]).toEqual([TEXT, TEXT]);
    });

    test("are read as they are when they were written whole", () => {
        const files = filesInParts();
        expect([files.readText(PLAIN_PATH), files.readBytes(PLAIN_PATH).length]).toEqual([PLAIN_TEXT, PLAIN_TEXT.length]);
        expect(() => files.readBytes("sounds/missing.wav")).toThrow("missing.wav");
    });
});

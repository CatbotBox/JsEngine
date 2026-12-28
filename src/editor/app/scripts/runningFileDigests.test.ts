import {describe, expect, test} from "@jsengine/engine/testing";
import {projectFileVersionOf} from "../../project/projectFileVersions";
import {fileDigestsDone} from "./runningFileDigests";

const LARGE_FILE = new Uint8Array(8 * 1024 * 1024);
const FILES_IN_A_ROW = 3;

describe("waiting for the file digests that are running", () => {
    test("lasts until files read one after the other all have their digest", async () => {
        const versions: string[] = [];
        void (async () => {
            for (let file = 0; file < FILES_IN_A_ROW; file++) versions.push(await projectFileVersionOf(LARGE_FILE));
        })();
        await fileDigestsDone();
        expect(versions.length).toBe(FILES_IN_A_ROW);
    });
});

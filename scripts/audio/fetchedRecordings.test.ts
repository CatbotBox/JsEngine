import {describe, expect, test} from "../../src/engine/testing/harness";
import {createHash} from "crypto";
import {fetchRecordings} from "./fetchedRecordings";

const FOLDER = "/recordings";
const BELL = Buffer.from("a bell"), NOISE = Buffer.from("something else");
const RECORDING = {file: "noises/bell.ogg", sha256: createHash("sha256").update(BELL).digest("hex"), url: "https://sounds.test/bell.ogg"};
const PATH = `${FOLDER}/${RECORDING.file}`;

function storeWith(files: Map<string, Uint8Array>) {
    return {
        existsSync: (path: string) => files.has(path),
        mkdirSync: () => undefined,
        readFileSync: (path: string) => files.get(path),
        writeFileSync: (path: string, bytes: Uint8Array) => void files.set(path, bytes),
    } as unknown as Parameters<typeof fetchRecordings>[0];
}

describe("fetchRecordings", () => {
    test("downloads what is missing or changed and leaves the rest", async () => {
        const files = new Map<string, Uint8Array>(), asked: string[] = [];
        const download = async (url: string) => (asked.push(url), BELL);
        expect(await fetchRecordings(storeWith(files), FOLDER, [RECORDING], download)).toEqual([RECORDING.file]);
        expect(await fetchRecordings(storeWith(files), FOLDER, [RECORDING], download)).toEqual([]);
        files.set(PATH, NOISE);
        expect(await fetchRecordings(storeWith(files), FOLDER, [RECORDING], download)).toEqual([RECORDING.file]);
        expect(asked).toEqual([RECORDING.url, RECORDING.url]);
        expect(files.get(PATH)).toEqual(BELL);
    });

    test("refuses a download that is not the recording it asked for", async () => {
        const files = new Map<string, Uint8Array>();
        const refusal = await fetchRecordings(storeWith(files), FOLDER, [RECORDING], async () => NOISE).then(() => "", error => (error as Error).message);
        expect(refusal).toBe(`${RECORDING.url} is not the recording the sounds were made from`);
        expect(files.size).toBe(0);
    });
});

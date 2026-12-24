import {describe, expect, test} from "../../engine/testing/harness";
import {writeToPageClipboard} from "./pageClipboard";
import type {CopyingDocument} from "./pageClipboard";

const TEXT = "http://192.168.1.20:8090/app/";

interface Copies {
    readonly written: string[];
    readonly events: string[];
}

function pageWith(clipboard: Pick<Clipboard, "writeText"> | undefined, copies: Copies): CopyingDocument {
    return {
        defaultView: {navigator: clipboard === undefined ? {} : {clipboard}},
        execCommand: command => {
            copies.events.push(command);
            return true;
        },
    };
}

async function copied(clipboardOf: ((copies: Copies) => Pick<Clipboard, "writeText">) | undefined): Promise<Copies> {
    const copies: Copies = {written: [], events: []};
    await writeToPageClipboard(pageWith(clipboardOf?.(copies), copies), TEXT, copy => {
        copies.events.push("supplied");
        copy();
        copies.events.push("restored");
    });
    return copies;
}

describe("writing to the clipboard from a page", () => {
    test("uses the browser's clipboard where the page has one", async () => {
        expect(await copied(({written}) => ({writeText: async text => void written.push(text)}))).toEqual({written: [TEXT], events: []});
    });

    test("falls back to a copy event with the text where there is none or it refuses", async () => {
        const byEvent = {written: [], events: ["supplied", "copy", "restored"]};
        expect(await copied(undefined)).toEqual(byEvent);
        expect(await copied(() => ({writeText: () => Promise.reject(new Error("no permission"))}))).toEqual(byEvent);
    });
});

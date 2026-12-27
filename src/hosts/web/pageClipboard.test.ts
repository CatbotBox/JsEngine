import {describe, expect, test} from "../../engine/testing/harness";
import {writeToPageClipboard} from "./pageClipboard";
import type {CopyingDocument} from "./pageClipboard";

const TEXT = "http://192.168.1.20:8090/app/";
const BY_EVENT = ["supplied", "copy", "restored"];

type AsyncClipboard = Pick<Clipboard, "writeText">;

interface CopyOutcome {
    readonly isWritten: boolean;
    readonly texts: readonly string[];
    readonly events: readonly string[];
}

const REFUSING_CLIPBOARD: AsyncClipboard = {writeText: () => Promise.reject(new Error("no permission"))};
const THROWING_CLIPBOARD: AsyncClipboard = {
    writeText: () => {
        throw new Error("not focused");
    },
};
const CLIPBOARDS_THAT_WRITE_NOTHING = [undefined, REFUSING_CLIPBOARD, THROWING_CLIPBOARD];

function copies(): boolean {
    return true;
}

function refuses(): boolean {
    return false;
}

function throws(): boolean {
    throw new Error("not supported");
}

async function outcomeWith(clipboard: AsyncClipboard | undefined, answerCopyCommand: () => boolean, texts: string[] = []): Promise<CopyOutcome> {
    const events: string[] = [];
    const page: CopyingDocument = {
        defaultView: {navigator: clipboard === undefined ? {} : {clipboard}},
        execCommand: command => {
            events.push(command);
            return answerCopyCommand();
        },
    };
    const isWritten = await writeToPageClipboard(page, TEXT, copy => {
        events.push("supplied");
        try {
            return copy();
        } finally {
            events.push("restored");
        }
    });
    return {isWritten, texts, events};
}

describe("writing to the clipboard from a page", () => {
    test("uses the browser's clipboard where the page has one", async () => {
        const texts: string[] = [], clipboard: AsyncClipboard = {writeText: async text => void texts.push(text)};
        expect(await outcomeWith(clipboard, refuses, texts)).toEqual({isWritten: true, texts: [TEXT], events: []});
    });

    test("falls back to a copy event with the text where there is none or it refuses", async () => {
        for (const clipboard of CLIPBOARDS_THAT_WRITE_NOTHING) expect(await outcomeWith(clipboard, copies)).toEqual({isWritten: true, texts: [], events: BY_EVENT});
    });

    test("tells that nothing was written when the copy event is refused too, or throws", async () => {
        for (const clipboard of CLIPBOARDS_THAT_WRITE_NOTHING) {
            for (const answerCopyCommand of [refuses, throws]) expect(await outcomeWith(clipboard, answerCopyCommand)).toEqual({isWritten: false, texts: [], events: BY_EVENT});
        }
    });
});

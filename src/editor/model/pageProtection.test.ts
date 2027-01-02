import {describe, expect, test} from "../../engine/testing/harness";
import {ProjectOrigin} from "../project/projectLibraryApi";
import type {LibraryProject} from "../project/projectLibraryApi";
import type {ChoiceOptions, EditorPrompts} from "./editorPrompts";
import {pageIsProtected, PROTECTION_CHECK_URL} from "./pageProtection";
import {agreedToCode, projectRefusal} from "./projectLibraryModel";
import {LOOK_ONLY_TEXT, NO_PROTECTION_REFUSAL, NO_PROTECTION_TEXT, RUN_CODE_QUESTION, RUN_CODE_TEXT} from "./projectLibraryTexts";
import type {ProjectWorker} from "./projectWorker";

const SHORT_DEADLINE_MS = 5;

type Listener = (event: {readonly data?: unknown}) => void;

class CheckingWorker {
    public readonly listeners = new Map<string, Listener>();
    public terminated = false;
    public url = "";

    public readonly spawn = (url: string): ProjectWorker => {
        this.url = url;
        return this as unknown as ProjectWorker;
    };

    public addEventListener(type: string, listener: Listener): void {
        this.listeners.set(type, listener);
    }

    public terminate(): void {
        this.terminated = true;
    }
}

function project(origin: ProjectOrigin, mayRun: boolean): LibraryProject {
    return {id: "a-1", name: "A", createdAtMs: 0, changedAtMs: 0, exportedAtMsOrNull: null, origin, mayRun};
}

describe("the protection of the page", () => {
    test("is there only when a worker like a game's was refused everything it tried", async () => {
        for (const [type, data, expected] of [["message", true, true], ["message", false, false], ["message", "true", false], ["error", undefined, false]] as const) {
            const worker = new CheckingWorker(), checked = pageIsProtected(worker.spawn);
            worker.listeners.get(type)!({data});
            expect([type, data, await checked, worker.terminated, worker.url]).toEqual([type, data, expected, true, PROTECTION_CHECK_URL]);
        }
        expect(await pageIsProtected(new CheckingWorker().spawn, SHORT_DEADLINE_MS)).toBe(false);
    });

    test("without it only examples and the visitor's own projects run", async () => {
        const without = async () => false, withIt = async () => true;
        expect(await projectRefusal(project(ProjectOrigin.SomebodyElse, true), without)).toBe(NO_PROTECTION_REFUSAL);
        expect(await Promise.all([projectRefusal(project(ProjectOrigin.SomebodyElse, true), withIt), projectRefusal(project(ProjectOrigin.Own, true), without)])).toEqual([undefined, undefined]);
        const asked: ChoiceOptions<unknown>[] = [], prompts = {askForChoice: async (options: ChoiceOptions<unknown>) => void asked.push(options)} as unknown as EditorPrompts;
        await agreedToCode(prompts, without);
        await agreedToCode(prompts, withIt);
        expect(asked.map(({message, choices}) => [message, choices.map(({label}) => label)])).toEqual([[NO_PROTECTION_TEXT, [LOOK_ONLY_TEXT]], [RUN_CODE_QUESTION, [RUN_CODE_TEXT, LOOK_ONLY_TEXT]]]);
    });
});

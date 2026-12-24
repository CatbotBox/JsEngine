import {describe, expect, test} from "../../engine/testing/harness";
import {nextTask} from "../../engine/testing";
import type {HeldControls} from "../project/heldControls";
import type {ChoiceOptions} from "./editorPrompts";
import {CONTROLS_NEED_THE_OWNER, CONTROLS_NOT_ALLOWED, CONTROLS_STAY_OFF, OwnControls} from "./ownControls";
import type {ControlsAccess, ControlsBuild} from "./ownControls";

const FIRST_URL = "/controls.js?v=1";
const SECOND_URL = "/controls.js?v=2";
const YES = true;
const NO = undefined;
const ANAS = held("ana", "Ana");
const BENS = held("ben", "Ben");

interface Question {
    readonly message: string;

    answer(value: true | undefined): Promise<void>;
}

function held(revision: string, who: string): HeldControls {
    return {revision, changes: [{who, path: "editor/controls.ts"}]};
}

class Harness {
    public readonly loaded: (string | undefined)[] = [];
    public readonly notices: string[] = [];
    public readonly questions: Question[] = [];
    public readonly allowed: string[] = [];
    public stillHeld: HeldControls | undefined = undefined;
    public failure: Error | undefined = undefined;
    public readonly controls: OwnControls;

    public constructor(kind: ControlsAccess["kind"] = "owner") {
        this.controls = new OwnControls({
            access: kind === "owner" ? {kind, allow: revision => this.allow(revision)} : {kind},
            promptsOrNone: {askForChoice: options => this.ask(options)},
            load: async url => void this.loaded.push(url),
            report: (level, text) => this.notices.push(`${level}: ${text}`),
        });
    }

    public async shows(build: ControlsBuild): Promise<void> {
        await this.controls.show(build);
        void this.controls.askAboutChanges();
        await nextTask();
    }

    private async allow(revision: string): Promise<HeldControls | undefined> {
        this.allowed.push(revision);
        if (this.failure !== undefined) throw this.failure;
        return this.stillHeld;
    }

    private ask<T>({message}: ChoiceOptions<T>): Promise<T | undefined> {
        return new Promise(resolve => this.questions.push({
            message,
            answer: async value => {
                resolve(value as T | undefined);
                await nextTask();
            },
        }));
    }
}

describe("the project's own inspector controls in an editor", () => {
    test("are loaded without a question when nobody else changed them", async () => {
        const harness = new Harness();
        await harness.shows({editorExtensionsUrl: FIRST_URL});
        await harness.shows({});
        expect([harness.loaded, harness.questions.length, harness.notices]).toEqual([[FIRST_URL, undefined], 0, []]);
    });

    test("stay off until the owner says yes, and a world that starts again with the same build asks nothing more", async () => {
        const harness = new Harness(), build = {editorExtensionsUrl: FIRST_URL, heldControls: ANAS};
        await harness.shows(build);
        expect([harness.loaded, harness.questions.map(({message}) => message.startsWith("Ana changed"))]).toEqual([[undefined], [true]]);
        await harness.questions[0].answer(YES);
        expect([harness.allowed, harness.loaded]).toEqual([[ANAS.revision], [undefined, FIRST_URL]]);
        await harness.shows(build);
        expect([harness.loaded.at(-1), harness.questions.length, harness.notices]).toEqual([FIRST_URL, 1, []]);
    });

    test("stay off after a no, which is asked once however often the files change after it", async () => {
        const harness = new Harness();
        await harness.shows({editorExtensionsUrl: FIRST_URL, heldControls: ANAS});
        await harness.questions[0].answer(NO);
        await harness.shows({editorExtensionsUrl: SECOND_URL, heldControls: BENS});
        expect([harness.loaded, harness.questions.length, harness.allowed, harness.notices]).toEqual([[undefined, undefined], 1, [], [`warn: ${CONTROLS_STAY_OFF}`]]);
        await harness.shows({editorExtensionsUrl: SECOND_URL});
        expect(harness.loaded.at(-1)).toBe(SECOND_URL);
    });

    test("a yes to an outdated list asks again with what the server names, and only then loads", async () => {
        const harness = new Harness();
        await harness.shows({editorExtensionsUrl: FIRST_URL, heldControls: ANAS});
        harness.stillHeld = BENS;
        await harness.questions[0].answer(YES);
        expect([harness.loaded, harness.questions[1].message.startsWith("Ben changed")]).toEqual([[undefined], true]);
        harness.stillHeld = undefined;
        await harness.questions[1].answer(YES);
        expect([harness.allowed, harness.loaded, harness.questions.length]).toEqual([[ANAS.revision, BENS.revision], [undefined, FIRST_URL], 2]);
    });

    test("a change that arrives while the question is open opens no second one, and is asked about after it", async () => {
        const harness = new Harness();
        await harness.shows({editorExtensionsUrl: FIRST_URL, heldControls: ANAS});
        await harness.shows({editorExtensionsUrl: SECOND_URL, heldControls: BENS});
        expect(harness.questions.length).toBe(1);
        await harness.questions[0].answer(YES);
        expect([harness.loaded, harness.questions.length]).toEqual([[undefined, undefined], 2]);
        await harness.questions[1].answer(YES);
        expect(harness.loaded).toEqual([undefined, undefined, SECOND_URL]);
    });

    test("an answer to a question that has become needless changes nothing", async () => {
        const harness = new Harness();
        await harness.shows({editorExtensionsUrl: FIRST_URL, heldControls: ANAS});
        await harness.shows({editorExtensionsUrl: SECOND_URL});
        await harness.questions[0].answer(NO);
        expect([harness.loaded, harness.notices]).toEqual([[undefined, SECOND_URL], []]);
    });

    test("a yes the server did not take is reported, and the controls stay off", async () => {
        const harness = new Harness();
        harness.failure = new Error("no answer");
        await harness.shows({editorExtensionsUrl: FIRST_URL, heldControls: ANAS});
        await harness.questions[0].answer(YES);
        expect([harness.loaded, harness.notices]).toEqual([[undefined], [`error: ${CONTROLS_NOT_ALLOWED}: no answer`]]);
        harness.failure = undefined;
        await harness.shows({editorExtensionsUrl: FIRST_URL, heldControls: ANAS});
        expect(harness.questions.length).toBe(2);
    });

    test("an editor that is not the owner's own says once whom they wait for; a visitor's editor loads them", async () => {
        const nested = new Harness("refused"), visitor = new Harness("visitor");
        for (const harness of [nested, visitor]) for (let round = 0; round < 2; round++) await harness.shows({editorExtensionsUrl: FIRST_URL, heldControls: ANAS});
        expect([nested.loaded, nested.notices, nested.questions.length]).toEqual([[undefined, undefined], [`warn: ${CONTROLS_NEED_THE_OWNER}`], 0]);
        expect([visitor.loaded, visitor.notices, visitor.questions.length]).toEqual([[FIRST_URL, FIRST_URL], [], 0]);
    });

    test("nothing is loaded or said any more after the project is closed", async () => {
        const harness = new Harness();
        await harness.shows({editorExtensionsUrl: FIRST_URL, heldControls: ANAS});
        harness.controls.dispose();
        await harness.questions[0].answer(YES);
        await harness.shows({editorExtensionsUrl: SECOND_URL});
        expect([harness.loaded, harness.allowed, harness.notices]).toEqual([[undefined], [], []]);
    });
});

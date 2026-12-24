import {describe, expect, test} from "../../engine/testing/harness";
import {CommandRegistry} from "./commandRegistry";
import type {TextPromptOptions} from "./editorPrompts";
import {FakeProjectWorldSession} from "./fakeProjectWorldSession";
import {PAIRED_REASON, PAIRING_CODE_MISSING, registerPairAgainCommand} from "./serverTrouble";

const CODE = "ABCD-EFGH-JKMN";
const WRONG_CODE = "that pairing code is wrong";

function fixture(typedOrCancelled: string | undefined) {
    const session = new FakeProjectWorldSession("cells");
    const asked: TextPromptOptions[] = [], notices: string[] = [];
    const command = registerPairAgainCommand(new CommandRegistry(), {
        prompts: {askForText: options => {
            asked.push(options);
            return Promise.resolve(typedOrCancelled);
        }},
        controlsOrNone: () => session,
        notice: (level, text) => notices.push(`${level}: ${text}`),
    });
    return {session, command, asked, notices};
}

async function settled(): Promise<void> {
    await new Promise(resolve => setTimeout(resolve, 0));
}

describe("the command that pairs an open editor again", () => {
    test("is there only while a code helps", () => {
        const {session, command} = fixture(CODE);
        expect(command.stateAlone().reason).toBe(PAIRED_REASON);
        session.serverTrouble = "away";
        expect(command.stateAlone().reason).toBe(PAIRED_REASON);
        for (const trouble of ["unpaired", "sharingEnded"] as const) {
            session.serverTrouble = trouble;
            expect([trouble, command.stateAlone().reason]).toEqual([trouble, undefined]);
        }
    });

    test("hands the typed code on and says why it was refused", async () => {
        const {session, command, asked, notices} = fixture(CODE);
        session.serverTrouble = "unpaired";
        command.runAlone();
        await settled();
        expect([session.typedCodes, notices]).toEqual([[CODE], []]);
        expect([asked[0].validate?.(" "), asked[0].validate?.(CODE)]).toEqual([PAIRING_CODE_MISSING, undefined]);
        session.pairingProblem = WRONG_CODE;
        command.runAlone();
        await settled();
        expect(notices).toEqual([`error: ${WRONG_CODE}`]);
    });

    test("a cancelled prompt pairs nothing", async () => {
        const {session, command, notices} = fixture(undefined);
        session.serverTrouble = "unpaired";
        command.runAlone();
        await settled();
        expect([session.typedCodes, notices]).toEqual([[], []]);
    });
});

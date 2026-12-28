import {json} from "../../leaderboards/leaderboardTestRig";
import {describe, expect, test} from "../../testing/harness";
import {nextTask} from "../../testing/promises";
import {UiHost} from "../../ui/node/uiHost";
import {InvitePrompt} from "./invitePrompt";
import {FOLDER_URL, MatchPlayer, MatchSite, SEAT} from "./matchTestRig";
import {quickPlay} from "./quickPlay";

const TEXTS = {copyButton: "COPY", copiedButton: "COPIED", note: "send this", refusedNote: "write this down"};
const LINK = `${FOLDER_URL}\n?match=${SEAT.code}`;
const FRESH = {link: LINK, note: TEXTS.note, button: TEXTS.copyButton};
const NATIVE_CLIPBOARD_EVENTS = true;
const COPIED = true;
const BLOCKED = false;

async function playerIn(site: MatchSite): Promise<MatchPlayer> {
    const player = await new MatchPlayer(site).settle();
    player.startMatch();
    site.answer = json(SEAT);
    quickPlay(player.world);
    return player.settle();
}

function answerCopies(player: MatchPlayer, written: boolean): void {
    player.world.resources.insert(new UiHost({clipboard: {nativeEvents: NATIVE_CLIPBOARD_EVENTS, writeText: () => Promise.resolve(written)}}));
}

describe("the invite a menu shows", () => {
    test("is none outside a match", async () => {
        const player = await new MatchPlayer(new MatchSite()).settle();
        expect(new InvitePrompt().shownIn(player.world, TEXTS)).toBe(undefined);
    });

    test("has the link with its code on a line of its own", async () => {
        const player = await playerIn(new MatchSite());
        expect(new InvitePrompt().shownIn(player.world, TEXTS)).toEqual(FRESH);
    });

    test("says whether the link was copied, until the menu opens again", async () => {
        const player = await playerIn(new MatchSite()), prompt = new InvitePrompt();
        for (const [written, shown] of [[COPIED, {...FRESH, button: TEXTS.copiedButton}], [BLOCKED, {...FRESH, note: TEXTS.refusedNote}]] as const) {
            answerCopies(player, written);
            prompt.begin();
            expect(prompt.shownIn(player.world, TEXTS)).toEqual(FRESH);
            prompt.copy(player.world);
            expect(prompt.shownIn(player.world, TEXTS)).toEqual(FRESH);
            await nextTask();
            expect(prompt.shownIn(player.world, TEXTS)).toEqual(shown);
        }
    });
});

import {json} from "../../leaderboards/leaderboardTestRig";
import {describe, expect, test} from "../../testing/harness";
import {nextTask} from "../../testing/promises";
import {UiHost} from "../../ui/node/uiHost";
import {leaveCoop} from "../coopSession";
import {copyInviteLink, inviteCopyStateOf, InviteCopyState} from "./inviteCopy";
import type {MatchSeat} from "./matchProtocol";
import {FOLDER_URL, MatchPlayer, MatchSite, OTHER_SEAT, SEAT} from "./matchTestRig";
import {quickPlay} from "./quickPlay";

const LINK = `${FOLDER_URL}?match=${SEAT.code}`;
const NATIVE_CLIPBOARD_EVENTS = true;

interface HeldCopy {
    readonly text: string;
    readonly answer: (written: boolean) => void;
    readonly fail: (error: Error) => void;
}

class CopyingPlayer extends MatchPlayer {
    public readonly copies: HeldCopy[] = [];

    public constructor(private readonly matches: MatchSite = new MatchSite()) {
        super(matches);
    }

    public get copyState(): InviteCopyState {
        return inviteCopyStateOf(this.world);
    }

    public withClipboard(): this {
        this.world.resources.insert(new UiHost({
            clipboard: {
                nativeEvents: NATIVE_CLIPBOARD_EVENTS,
                writeText: text => new Promise((answer, fail) => this.copies.push({text, answer, fail})),
            },
        }));
        return this;
    }

    public async play(seat: MatchSeat): Promise<this> {
        this.matches.answer = json(seat);
        quickPlay(this.world);
        return this.settle();
    }

    public async leave(): Promise<this> {
        leaveCoop(this.world);
        return this.settle();
    }
}

async function matchedPlayer(): Promise<CopyingPlayer> {
    const player = await new CopyingPlayer().settle();
    player.startMatch();
    return player.play(SEAT);
}

describe("copying the invite link", () => {
    test("is asked first, then copied or refused as the page's browser answers", async () => {
        const player = (await matchedPlayer()).withClipboard();
        const answers: [(copy: HeldCopy) => void, InviteCopyState][] = [
            [copy => copy.answer(true), InviteCopyState.Copied],
            [copy => copy.answer(false), InviteCopyState.Refused],
            [copy => copy.fail(new Error("gone")), InviteCopyState.Refused],
        ];
        expect(player.copyState).toBe(InviteCopyState.None);
        for (const [answer, state] of answers) {
            copyInviteLink(player.world);
            expect(player.copyState).toBe(InviteCopyState.Asked);
            answer(player.copies.at(-1)!);
            await nextTask();
            expect(player.copyState).toBe(state);
        }
        expect(player.copies.map(({text}) => text)).toEqual([LINK, LINK, LINK]);
    });

    test("is refused at once without a clipboard, or with one that can't be written", async () => {
        const player = await matchedPlayer();
        copyInviteLink(player.world);
        expect(player.copyState).toBe(InviteCopyState.Refused);
        const other = await matchedPlayer();
        other.world.resources.insert(new UiHost({clipboard: {nativeEvents: NATIVE_CLIPBOARD_EVENTS}}));
        copyInviteLink(other.world);
        expect(other.copyState).toBe(InviteCopyState.Refused);
    });

    test("copies nothing outside a match", async () => {
        const player = (await new CopyingPlayer().settle()).withClipboard();
        copyInviteLink(player.world);
        expect([player.copyState, player.copies]).toEqual([InviteCopyState.None, []]);
    });

    test("shows the newest of two copies, whichever is answered first", async () => {
        const player = (await matchedPlayer()).withClipboard();
        copyInviteLink(player.world);
        copyInviteLink(player.world);
        const [older, newer] = player.copies;
        older.answer(false);
        await nextTask();
        expect(player.copyState).toBe(InviteCopyState.Asked);
        newer.answer(true);
        await nextTask();
        expect(player.copyState).toBe(InviteCopyState.Copied);
    });

    test("belongs to its match: none is left after it or in another, not even by a late answer", async () => {
        const player = (await matchedPlayer()).withClipboard();
        copyInviteLink(player.world);
        player.copies[0].answer(true);
        await nextTask();
        expect(player.copyState).toBe(InviteCopyState.Copied);
        copyInviteLink(player.world);
        await player.leave();
        expect(player.copyState).toBe(InviteCopyState.None);
        await player.play(OTHER_SEAT);
        player.copies[1].answer(true);
        await nextTask();
        expect([player.session.matchCode, player.copyState]).toEqual([OTHER_SEAT.code, InviteCopyState.None]);
        copyInviteLink(player.world);
        expect(player.copyState).toBe(InviteCopyState.Asked);
    });
});

import {GamepadButton} from "../../input/gamepadButton";
import {Key} from "../../input/key";
import {json} from "../../leaderboards/leaderboardTestRig";
import {describe, expect, test} from "../../testing/harness";
import {MenuCue} from "../../ui/gameMenu/menuCues";
import {coopSessionOf, CoopStage} from "../coopSession";
import {coopSettingsOf} from "../coopSettings";
import {MatchRefusal} from "../quickPlay/matchProtocol";
import {MATCHES_URL, MatchSite, NOT_OFFERED, refusal, SEAT, VERSION} from "../quickPlay/matchTestRig";
import {isCoopMenuOpen, openCoopMenu} from "./coopMenuState";
import {CoopMenuPlayer, HINT_PARTS, launcherThatStarts, NO_PARTS, QUICK_PLAY_PARTS, VERSUS} from "./coopMenuTestRig";

const QUICK_PLAY = "QUICK PLAY";
const ANOTHER = "ANOTHER";
const NOTE = "QUICK PLAY joins other players on this site";
const FINDING = "finding a match...";
const MAX_WAIT_FRAMES = 20;

function openedPlayer(site?: MatchSite, addedParts = QUICK_PLAY_PARTS): Promise<CoopMenuPlayer> {
    return new CoopMenuPlayer({site, addedParts}).open().settleAnswers();
}

async function refusedPlayer(reason: MatchRefusal, addedParts = QUICK_PLAY_PARTS): Promise<CoopMenuPlayer> {
    const site = new MatchSite(), player = await openedPlayer(site, addedParts);
    site.answer = refusal(reason);
    player.tapPad(GamepadButton.North);
    return player.settleAnswers();
}

describe("quick play in the co-op menu", () => {
    test("is shown only where matches are offered, and says so", async () => {
        const absent = new MatchSite();
        absent.offer = NOT_OFFERED;
        const shown = (player: CoopMenuPlayer): unknown => [player.text(QUICK_PLAY)?.trim(), player.text("QuickPlayNote"), player.focused];
        expect([await openedPlayer(), await openedPlayer(absent), await openedPlayer(new MatchSite())].map(shown))
            .toEqual([[undefined, undefined, "address"], [undefined, undefined, "address"], [QUICK_PLAY, NOTE, "address"]]);
    });

    test("finds a match in the button's mode, by its input or its press, until it is cancelled", async () => {
        const site = new MatchSite(), player = await openedPlayer(site), session = coopSessionOf(player.world);
        site.hold();
        expect(player.tapPad(GamepadButton.North)).toEqual([MenuCue.Confirm]);
        await player.settleAnswers();
        expect([session.stage, player.text("Busy"), player.focused, site.posts]).toEqual([CoopStage.FindingMatch, FINDING, "CANCEL", [[MATCHES_URL, {mode: VERSUS, version: VERSION}]]]);
        expect([player.press(Key.Escape), session.stage, player.focused, isCoopMenuOpen(player.world)]).toEqual([[MenuCue.Back], CoopStage.Idle, QUICK_PLAY, true]);
        expect(player.press(Key.Enter)).toEqual([MenuCue.Confirm]);
        expect([session.stage, player.text("Busy")]).toEqual([CoopStage.FindingMatch, FINDING]);
    });

    test("comes first where it is offered: sideways steps stay on the buttons, and editing the address moves the focus there", async () => {
        const player = await new CoopMenuPlayer({site: new MatchSite(), addedParts: QUICK_PLAY_PARTS}).settleAnswers();
        player.open();
        expect([player.focused, player.address]).toEqual([QUICK_PLAY, ""]);
        expect([player.tapPad(GamepadButton.DPadLeft), player.focused, player.address]).toEqual([[MenuCue.Move], "BACK", ""]);
        expect([player.tapPad(GamepadButton.DPadRight), player.focused, player.address]).toEqual([[MenuCue.Move], QUICK_PLAY, ""]);
        expect([player.tapPad(GamepadButton.DPadUp), player.focused]).toEqual([[MenuCue.Move], "address"]);
        const typed = player.address!;
        expect([player.tapPad(GamepadButton.DPadRight), player.focused, player.address!.length]).toEqual([[MenuCue.Move], "address", typed.length + 1]);
    });

    test("keeps saying so while the match is connected to, never an address", async () => {
        const player = await openedPlayer(new MatchSite()), session = coopSessionOf(player.world), texts = new Set<string | undefined>();
        player.tapPad(GamepadButton.North);
        for (let frame = 0; frame < MAX_WAIT_FRAMES && session.notice === undefined; frame++) {
            texts.add(player.text("Busy"));
            await player.settleAnswers();
        }
        expect([[...texts], player.text("NoticeMessage")]).toEqual([[FINDING], coopSettingsOf(player.world).match.failed]);
    });

    test("an input shared with nothing offered does nothing", async () => {
        const player = await openedPlayer();
        expect([player.tapPad(GamepadButton.North), coopSessionOf(player.world).stage]).toEqual([[], CoopStage.Idle]);
    });

    test("is offered beside a notice about a full or ended match alone, and starts another search from there", async () => {
        const shown = await Promise.all(Object.values(MatchRefusal).map(async reason => [reason, (await refusedPlayer(reason)).text(ANOTHER) !== undefined]));
        expect(Object.fromEntries(shown)).toEqual({outdated: false, full: true, ended: true, busy: false, tooSoon: false, failed: false});
        const player = await refusedPlayer(MatchRefusal.Full), session = coopSessionOf(player.world);
        expect([player.text("NoticeMessage"), player.focused, player.tapPad(GamepadButton.DPadRight), player.focused]).toEqual([coopSettingsOf(player.world).match.full, "OK", [MenuCue.Move], ANOTHER]);
        expect([player.tapPad(GamepadButton.DPadLeft), player.focused]).toEqual([[MenuCue.Move], "OK"]);
        player.tapPad(GamepadButton.DPadRight);
        expect(player.tapPad(GamepadButton.South)).toEqual([MenuCue.Confirm]);
        expect([session.notice, session.stage, player.text("Busy")]).toEqual([undefined, CoopStage.FindingMatch, FINDING]);
    });

    test("after a match ended, searches for one of the mode that was played", async () => {
        const site = new MatchSite(), player = await openedPlayer(site);
        Object.assign(coopSessionOf(player.world), {hostedMode: VERSUS, notice: {heading: "", message: "over", offersQuickPlay: true}});
        await player.settleAnswers();
        player.tapPad(GamepadButton.DPadRight);
        player.tapPad(GamepadButton.South);
        await player.settleAnswers();
        expect(site.posts).toEqual([[MATCHES_URL, {mode: VERSUS, version: VERSION}]]);
    });

    test("a search refused at once gives OK the focus back", async () => {
        const player = await refusedPlayer(MatchRefusal.Full), session = coopSessionOf(player.world), {failed} = coopSettingsOf(player.world).match;
        player.tapPad(GamepadButton.DPadRight);
        expect(player.focused).toBe(ANOTHER);
        session.notice = {heading: "", message: failed};
        player.settle();
        expect([player.text("NoticeMessage"), player.text(ANOTHER), player.focused, player.tapPad(GamepadButton.South), isCoopMenuOpen(player.world)]).toEqual([failed, undefined, "OK", [MenuCue.Confirm], false]);
    });

    test("a notice about anything else has OK alone, which directions don't leave", async () => {
        const player = await refusedPlayer(MatchRefusal.Busy);
        expect([player.tapPad(GamepadButton.DPadRight), player.focused, player.tapPad(GamepadButton.South), isCoopMenuOpen(player.world)]).toEqual([[], "OK", [MenuCue.Confirm], false]);
    });

    test("a menu without the new parts stays as it was, with matches offered too", async () => {
        const players = [await openedPlayer(undefined, NO_PARTS), await openedPlayer(new MatchSite(), NO_PARTS)];
        for (const player of players) {
            expect([player.text(QUICK_PLAY), player.focused, player.tapPad(GamepadButton.North)]).toEqual([undefined, "address", []]);
            coopSessionOf(player.world).notice = {heading: "FULL", message: "The match is full.", offersQuickPlay: true};
            player.settle();
            expect([player.text("NoticeMessage"), player.focused, player.tapPad(GamepadButton.DPadRight), player.tapPad(GamepadButton.South), isCoopMenuOpen(player.world)])
                .toEqual(["The match is full.", "OK", [], [MenuCue.Confirm], false]);
        }
    });
});

describe("hosting beside quick play", () => {
    const NAMES = ["QUICK PLAY", "HOST", "VERSUS", "HostNote", "Hint join", "QuickPlayHint join"];
    const shownNames = (player: CoopMenuPlayer): readonly string[] => NAMES.filter(name => player.text(name) !== undefined);
    const PARTS = [...QUICK_PLAY_PARTS, ...HINT_PARTS];
    const ALL_BUT_QUICK_PLAY = ["HOST", "VERSUS", "HostNote", "Hint join"];

    test("gives way where the game can't host, with its note, its hint and its input", async () => {
        const player = await openedPlayer(new MatchSite(), PARTS);
        expect([shownNames(player), player.tapPad(GamepadButton.West), coopSessionOf(player.world).stage]).toEqual([["QUICK PLAY", "QuickPlayHint join"], [], CoopStage.Idle]);
    });

    test("stays where the game can host", async () => {
        const player = await new CoopMenuPlayer({site: new MatchSite(), addedParts: PARTS, launcher: launcherThatStarts()}).open().settleAnswers();
        expect(shownNames(player)).toEqual(["QUICK PLAY", ...ALL_BUT_QUICK_PLAY]);
    });

    test("stays without an offer, and in a menu without a QUICK PLAY button", async () => {
        const players = [await openedPlayer(undefined, PARTS), await openedPlayer(new MatchSite(), HINT_PARTS)];
        for (const player of players) expect([shownNames(player), player.tapPad(GamepadButton.West)]).toEqual([ALL_BUT_QUICK_PLAY, [MenuCue.Denied]]);
    });

    test("a notice has the hint of quick play only where it offers quick play", async () => {
        const hints = async (reason: MatchRefusal): Promise<readonly (string | undefined)[]> => {
            const player = await refusedPlayer(reason, PARTS);
            return [player.text("Hint notice"), player.text("QuickPlayHint notice")];
        };
        expect([await hints(MatchRefusal.Full), await hints(MatchRefusal.Busy)]).toEqual([[undefined, "QuickPlayHint"], ["Hint", undefined]]);
    });
});

describe("an opened invite", () => {
    test("is joined once, when the menu has its place, and shows the search by itself", async () => {
        const site = new MatchSite(SEAT.code.toLowerCase()), player = new CoopMenuPlayer({site, addedParts: QUICK_PLAY_PARTS}), {world, place} = player, session = coopSessionOf(world);
        site.answer = refusal(MatchRefusal.Ended);
        world.entityManager.setEnabledState(place, false);
        await player.settleAnswers();
        expect([session.stage, site.posts, isCoopMenuOpen(world)]).toEqual([CoopStage.Idle, [], false]);
        world.entityManager.setEnabledState(place, true);
        player.settle();
        expect([session.stage, player.text("Busy")]).toEqual([CoopStage.FindingMatch, FINDING]);
        await player.settleAnswers();
        expect([player.text("NoticeMessage"), player.text(ANOTHER)?.trim(), site.posts]).toEqual([coopSettingsOf(world).match.ended, ANOTHER, [[`${MATCHES_URL}/${SEAT.code}`, {version: VERSION}]]]);
        player.press(Key.Escape);
        await player.settleAnswers();
        openCoopMenu(world);
        await player.settleAnswers();
        expect([session.stage, site.posts.length]).toEqual([CoopStage.Idle, 1]);
        site.answer = json(SEAT);
        player.tapPad(GamepadButton.North);
        await player.settleAnswers();
        expect(site.posts.length).toBe(2);
    });

    test("that is cancelled isn't joined again", async () => {
        const site = new MatchSite(SEAT.code), player = new CoopMenuPlayer({site, addedParts: QUICK_PLAY_PARTS});
        site.hold();
        await player.settleAnswers();
        player.press(Key.Escape);
        await player.settleAnswers();
        expect([coopSessionOf(player.world).stage, player.focused, site.posts.length]).toEqual([CoopStage.Idle, QUICK_PLAY, 1]);
    });

    test("fails readably when the site offers no matches", async () => {
        const site = new MatchSite(SEAT.code);
        site.offer = NOT_OFFERED;
        const player = await new CoopMenuPlayer({site, addedParts: QUICK_PLAY_PARTS}).settleAnswers();
        expect([player.text("NoticeMessage"), player.text(ANOTHER), site.posts]).toEqual([coopSettingsOf(player.world).match.failed, undefined, []]);
    });
});

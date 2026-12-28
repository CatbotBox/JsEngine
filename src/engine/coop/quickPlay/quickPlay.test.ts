import {heldReply, HTML_PAGE, json, text, unreachable} from "../../leaderboards/leaderboardTestRig";
import {LocalGameServer} from "../../network/localGameServer";
import {OnlinePlayer} from "../../online/onlinePlayer";
import {memoryNetworkUrl} from "../../testing/memoryNetwork";
import {describe, expect, test} from "../../testing/harness";
import {nextTask} from "../../testing/promises";
import {savedJoinAddresses} from "../recentJoinAddresses";
import {ANY_HOSTED_MODE, choosesCoopMode, CoopRole, CoopStage, hostCoop, isHostingCoop, joinCoop, leaveCoop, NO_MATCH_CODE, takeCoopEnded} from "../coopSession";
import {coopSettingsOf} from "../coopSettings";
import {MatchRefusal} from "./matchProtocol";
import {COOP_MODE, FOLDER_URL, MATCH_PORT, MATCHES_URL, MatchPlayer, MatchSite, NOT_OFFERED, OTHER_SEAT, playUrlOf, refusal, SEAT, VERSION} from "./matchTestRig";
import {inviteLinkOf, joinMatch, quickPlay} from "./quickPlay";

const VERSUS = "versus";
const LINK = `${FOLDER_URL}?match=${SEAT.code}`;
const TYPED_ADDRESS = "gamebox:7777";
const SILENT_MS = 11_000;

async function offeredPlayer(site: MatchSite = new MatchSite()): Promise<MatchPlayer> {
    return new MatchPlayer(site).settle();
}

async function matchedPlayer(): Promise<MatchPlayer & {readonly match: ReturnType<MatchPlayer["startMatch"]>}> {
    const player = await offeredPlayer(), match = player.startMatch();
    quickPlay(player.world, COOP_MODE);
    return Object.assign(await player.settle(), {match});
}

describe("quick play", () => {
    test("finds a match in the asked mode, plays in it and knows its code and mode", async () => {
        const site = new MatchSite(), player = await offeredPlayer(site), {world, session} = player;
        player.startMatch();
        site.answer = json({...SEAT, mode: VERSUS});
        quickPlay(world, COOP_MODE);
        expect([session.stage, session.role, session.hostedMode, inviteLinkOf(world)]).toEqual([CoopStage.FindingMatch, CoopRole.Matched, ANY_HOSTED_MODE, undefined]);
        await player.settle();
        expect([site.posts, player.openedSockets]).toEqual([[[MATCHES_URL, {mode: COOP_MODE, version: VERSION}]], [playUrlOf(SEAT)]]);
        expect([session.stage, session.hostedMode, session.matchCode, inviteLinkOf(world), session.notice]).toEqual([CoopStage.Connected, VERSUS, SEAT.code, LINK, undefined]);
        expect([choosesCoopMode(world), isHostingCoop(world), savedJoinAddresses(world).recent]).toEqual([true, false, []]);
    });

    test("joins the match of an invite, however its code is written", async () => {
        const site = new MatchSite(), player = await offeredPlayer(site);
        player.startMatch();
        joinMatch(player.world, SEAT.code.toLowerCase());
        await player.settle();
        expect([site.posts, player.session.stage]).toEqual([[[`${MATCHES_URL}/${SEAT.code}`, {version: VERSION}]], CoopStage.Connected]);
    });

    test("sends the player's name when there is one", async () => {
        const site = new MatchSite(), player = await offeredPlayer(site), {world} = player;
        site.answer = refusal(MatchRefusal.Full);
        const shared = world.resources.getOrCreate(OnlinePlayer), names: (string | undefined)[] = [undefined, "Mia", "Zoë"];
        for (const name of names) {
            shared.nameOrNone = name;
            quickPlay(world, COOP_MODE);
            await player.settle();
            joinMatch(world, SEAT.code);
            await player.settle();
        }
        const find = {mode: COOP_MODE, version: VERSION}, join = {version: VERSION};
        expect(site.posts.map(([, body]) => body)).toEqual([find, join, {...find, name: "Mia"}, {...join, name: "Mia"}, {...find, name: "Zoë"}, {...join, name: "Zoë"}]);
    });

    test("says each refusal in one sentence, and offers quick play when the match was full or over", async () => {
        const site = new MatchSite(), player = await offeredPlayer(site), {world, session} = player, {match, joinFailedHeading} = coopSettingsOf(world);
        for (const reason of Object.values(MatchRefusal)) {
            site.answer = refusal(reason);
            joinMatch(world, SEAT.code);
            await player.settle();
            expect([session.stage, session.notice?.heading, session.notice?.message]).toEqual([CoopStage.Idle, joinFailedHeading, match[reason]]);
            expect([reason, session.noticeOffersQuickPlay]).toEqual([reason, reason === MatchRefusal.Full || reason === MatchRefusal.Ended]);
        }
        expect([player.openedSockets, takeCoopEnded(world), choosesCoopMode(world)]).toEqual([[], false, false]);
    });

    test("fails readably on every answer it can't use", async () => {
        const site = new MatchSite(), player = await offeredPlayer(site), {world, session} = player;
        for (const answer of [unreachable, text(HTML_PAGE), json({...SEAT, code: "../../x"}), json({...SEAT, seat: "&"}), json(null), refusal("other"), refusal("constructor")]) {
            site.answer = answer;
            quickPlay(world);
            await player.settle();
            expect([session.stage, session.notice?.message]).toEqual([CoopStage.Idle, coopSettingsOf(world).match.failed]);
        }
        expect(player.openedSockets).toEqual([]);
    });

    test("fails readably where no matches are offered, and calls an unreadable invite over without asking", async () => {
        const absent = new MatchSite(), site = new MatchSite();
        absent.offer = NOT_OFFERED;
        const {failed, ended} = coopSettingsOf(new MatchPlayer().world).match;
        for (const player of [await new MatchPlayer().settle(), await offeredPlayer(absent)]) {
            quickPlay(player.world);
            await player.settle();
            expect(player.session.notice?.message).toBe(failed);
        }
        const {world, session} = await offeredPlayer(site).then(player => {
            joinMatch(player.world, "O0O0O0");
            return player.settle();
        });
        expect([session.notice?.message, session.noticeOffersQuickPlay, site.posts, inviteLinkOf(world)]).toEqual([ended, true, [], undefined]);
    });

    test("refuses a mode no match can have", async () => {
        const {world} = await offeredPlayer();
        expect(() => quickPlay(world, "Co-op!")).toThrow("Co-op!");
    });

    test("waits for the offer when an invite is joined before the site answered", async () => {
        const site = new MatchSite(), {reply, release} = heldReply();
        site.offer = reply;
        const player = await offeredPlayer(site);
        player.startMatch();
        joinMatch(player.world, SEAT.code);
        await player.settle();
        expect([player.session.stage, site.posts]).toEqual([CoopStage.FindingMatch, []]);
        release(json({version: VERSION}));
        await player.settle();
        expect(player.session.stage).toBe(CoopStage.Connected);
    });

    test("cancels at once, and an answer that comes later changes nothing", async () => {
        const site = new MatchSite(), player = await offeredPlayer(site), {world, session} = player, answers = [json(SEAT), refusal(MatchRefusal.Full), unreachable];
        for (const answer of answers) {
            const release = site.hold();
            quickPlay(world);
            await player.settle();
            leaveCoop(world);
            expect([session.stage, session.role]).toEqual([CoopStage.Idle, CoopRole.Joining]);
            release(answer);
            await player.settle();
            expect([session.stage, session.notice, session.matchCode, player.openedSockets, takeCoopEnded(world)]).toEqual([CoopStage.Idle, undefined, NO_MATCH_CODE, [], false]);
        }
    });

    test("an old answer never reaches a newer search, a joined address or a stopped world", async () => {
        const site = new MatchSite(), player = await offeredPlayer(site), {world, session} = player;
        player.startMatch();
        const releaseOld = site.hold();
        quickPlay(world);
        await player.settle();
        leaveCoop(world);
        const releaseNew = site.hold();
        quickPlay(world);
        await player.settle();
        releaseOld(json(OTHER_SEAT));
        await player.settle();
        expect([session.stage, player.openedSockets]).toEqual([CoopStage.FindingMatch, []]);
        leaveCoop(world);
        joinCoop(world, {url: memoryNetworkUrl(MATCH_PORT), address: TYPED_ADDRESS, port: MATCH_PORT});
        releaseNew(refusal(MatchRefusal.Full));
        await player.settle();
        expect([session.stage, session.role, session.address, session.matchCode, session.notice]).toEqual([CoopStage.Connected, CoopRole.Joining, TYPED_ADDRESS, NO_MATCH_CODE, undefined]);
        leaveCoop(world);
        await player.settle();
        const releaseLast = site.hold();
        quickPlay(world);
        await player.settle();
        world.stop();
        releaseLast(json(SEAT));
        await nextTask();
        expect([session.stage, player.openedSockets.length]).toEqual([CoopStage.FindingMatch, 1]);
    });

    test("follows a connection made elsewhere instead of its own search", async () => {
        const site = new MatchSite(), player = await offeredPlayer(site), {world, session, client} = player;
        player.startMatch();
        const release = site.hold();
        quickPlay(world);
        await player.settle();
        client.connect(memoryNetworkUrl(MATCH_PORT));
        release(json(SEAT));
        await player.settle();
        expect([session.stage, session.role, player.openedSockets.length]).toEqual([CoopStage.Connected, CoopRole.Joining, 1]);
    });

    test("does nothing while the player is in a session or connecting", async () => {
        const player = await matchedPlayer(), {world, session, site} = player;
        quickPlay(world);
        joinMatch(world, OTHER_SEAT.code);
        await player.settle();
        expect([session.stage, session.matchCode, site?.posts.length]).toEqual([CoopStage.Connected, SEAT.code, 1]);
    });

    test("a seat whose socket is refused, or never answers, ends in a notice", async () => {
        const player = await offeredPlayer(), {world, session, network} = player, {failed} = coopSettingsOf(world).match;
        quickPlay(world);
        await player.settle();
        expect([player.openedSockets, session.stage, session.notice?.message]).toEqual([[playUrlOf(SEAT)], CoopStage.Idle, failed]);
        network.serverTransport.listen(MATCH_PORT, () => ({opened: () => undefined, received: () => undefined, closed: () => undefined}));
        quickPlay(world);
        await player.settle();
        expect([session.stage, session.notice]).toEqual([CoopStage.Connecting, undefined]);
        network.advance(SILENT_MS);
        await player.settle();
        expect([session.stage, session.notice?.message, session.matchCode, inviteLinkOf(world)]).toEqual([CoopStage.Idle, failed, NO_MATCH_CODE, undefined]);
    });

    test("a match that ends says so and offers another, a lost connection says that", async () => {
        const player = await matchedPlayer(), {world, session, match, network} = player, {match: texts, disconnectedHeading} = coopSettingsOf(world);
        match.close();
        await player.settle();
        expect([session.stage, session.notice, session.noticeOffersQuickPlay]).toEqual([CoopStage.Idle, {heading: disconnectedHeading, message: texts.endedInPlay, offersQuickPlay: true}, true]);
        expect([takeCoopEnded(world), session.matchCode, choosesCoopMode(world)]).toEqual([true, NO_MATCH_CODE, false]);
        player.startMatch();
        quickPlay(world);
        await player.settle();
        network.disconnectSilently();
        network.advance(SILENT_MS);
        await player.settle();
        expect([session.notice?.message.startsWith("Lost the connection to the match: "), session.noticeOffersQuickPlay, takeCoopEnded(world)]).toEqual([true, false, true]);
    });

    test("leaves a match without a notice, and a hosted session after it has no code", async () => {
        const player = await matchedPlayer(), {world, session} = player;
        world.resources.insert(new LocalGameServer({unavailableReason: undefined, launch: () => new Promise(() => undefined), lanAddresses: () => []}, MATCH_PORT));
        leaveCoop(world);
        await player.settle();
        expect([session.stage, session.notice, inviteLinkOf(world)]).toEqual([CoopStage.Idle, undefined, undefined]);
        hostCoop(world, COOP_MODE);
        expect([session.role, session.hostedMode, session.matchCode, choosesCoopMode(world)]).toEqual([CoopRole.Hosting, COOP_MODE, NO_MATCH_CODE, true]);
    });
});

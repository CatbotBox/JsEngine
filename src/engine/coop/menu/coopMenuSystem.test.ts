import {GamepadButton} from "../../input/gamepadButton";
import {Key} from "../../input/key";
import type {LocalGameServerLauncher} from "../../network/localGameServerLauncher";
import {describe, expect, test} from "../../testing/harness";
import {stepWith, tapKey} from "../../testing/uiTestRig";
import {MenuCue} from "../../ui/gameMenu/menuCues";
import {coopSessionOf, CoopStage} from "../coopSession";
import {coopSettingsOf} from "../coopSettings";
import {rememberJoinedAddress} from "../recentJoinAddresses";
import {isCoopMenuOpen} from "./coopMenuState";
import {CoopMenuPlayer, PORT, VERSUS} from "./coopMenuTestRig";

const KEPT_ADDRESSES = 4;
const ADDRESS = "gamebox:7777";
const OTHER_ADDRESS = "attic:7777";

function launcherThatStarts(unavailableReason?: string): LocalGameServerLauncher {
    return {unavailableReason, launch: () => new Promise(() => undefined), lanAddresses: () => []};
}

describe("CoopMenuSystem", () => {
    test("opens on request with the last address focused, only where the world has a place for it, and closes on the way back", () => {
        const player = new CoopMenuPlayer(), {world, place} = player;
        rememberJoinedAddress(world, ADDRESS, KEPT_ADDRESSES);
        world.entityManager.setEnabledState(place, false);
        expect(isCoopMenuOpen(player.open().world)).toBe(false);
        world.entityManager.setEnabledState(place, true);
        expect(isCoopMenuOpen(player.settle().world)).toBe(false);
        expect([isCoopMenuOpen(player.open().world), player.focused, player.address, player.text("Recent")]).toEqual([true, "address", ADDRESS, `recent: ${ADDRESS}`]);
        expect([player.press(Key.Escape), isCoopMenuOpen(world)]).toEqual([[MenuCue.Back], false]);
        player.open();
        world.entityManager.destroyEntity(place);
        expect(isCoopMenuOpen(player.settle().world)).toBe(false);
    });

    test("a bad address is denied and explained until it is edited", () => {
        const player = new CoopMenuPlayer().open();
        player.type("gamebox:x");
        expect(player.press(Key.Enter)).toEqual([MenuCue.Denied]);
        expect([player.text("Problem")?.includes("port"), coopSessionOf(player.world).stage]).toEqual([true, CoopStage.Idle]);
        player.type("y");
        expect(player.text("Problem")).toBe(undefined);
    });

    test("leaving the address half typed joins nothing", () => {
        const player = new CoopMenuPlayer().open();
        player.type("game");
        player.press(Key.Tab);
        expect([player.focused, player.address, coopSessionOf(player.world).stage]).toEqual(["JOIN", "game", CoopStage.Idle]);
    });

    test("joining shows the connection until it is cancelled, and a failure as a notice that OK takes away", () => {
        const player = new CoopMenuPlayer().open(), {world} = player, session = coopSessionOf(world);
        player.type(ADDRESS);
        stepWith(world, tapKey(Key.Enter));
        world.step();
        world.step();
        expect([session.stage, player.text("Busy")]).toEqual([CoopStage.Connecting, `connecting to ${ADDRESS}...`]);
        stepWith(world, tapKey(Key.Escape));
        player.settle();
        expect([session.stage, player.focused, player.address]).toEqual([CoopStage.Idle, "address", ADDRESS]);
        player.tapPad(GamepadButton.South);
        player.settle();
        expect([player.text("NoticeHeading"), player.focused]).toEqual([coopSettingsOf(world).joinFailedHeading, "OK"]);
        expect(player.tapPad(GamepadButton.South)).toEqual([MenuCue.Confirm]);
        expect([session.notice, isCoopMenuOpen(world)]).toEqual([undefined, false]);
    });

    test("a notice opens the menu by itself", () => {
        const player = new CoopMenuPlayer();
        coopSessionOf(player.world).notice = {heading: "DISCONNECTED", message: "The host left."};
        player.settle();
        expect([player.text("NoticeHeading"), player.text("NoticeMessage")]).toEqual(["DISCONNECTED", "The host left."]);
    });

    test("without a server to start, hosting is denied and the note says why", () => {
        const reasons = [new CoopMenuPlayer(), new CoopMenuPlayer({launcher: launcherThatStarts("No bun here.")})].map(player => {
            player.open();
            return [player.disabled("HOST"), player.disabled("VERSUS"), player.tapPad(GamepadButton.West), player.text("HostNote")];
        });
        expect(reasons).toEqual(["This build can't run a server. Host from the desktop or terminal version.", "No bun here."].map(reason => [true, true, [MenuCue.Denied], `HOST is off. ${reason}`]));
    });

    test("a host button hosts in its own mode, by its input too", () => {
        const player = new CoopMenuPlayer({launcher: launcherThatStarts()}).open(), session = coopSessionOf(player.world);
        expect([player.disabled("HOST"), player.text("HostNote")]).toEqual([false, `HOST starts a server on port ${PORT} for friends on your network`]);
        expect(player.tapPad(GamepadButton.West)).toEqual([MenuCue.Confirm]);
        expect([session.stage, session.hostedMode, player.text("Busy")]).toEqual([CoopStage.StartingServer, VERSUS, `starting a server on port ${PORT}...`]);
    });

    test("a pad edits the address and picks recent ones", () => {
        const player = new CoopMenuPlayer();
        for (const address of [OTHER_ADDRESS, ADDRESS]) rememberJoinedAddress(player.world, address, KEPT_ADDRESSES);
        player.open();
        const edited = [GamepadButton.DPadRight, GamepadButton.DPadUp, GamepadButton.DPadLeft, GamepadButton.RightBumper, GamepadButton.RightBumper].map(pressed => [player.tapPad(pressed), player.address]);
        expect(edited).toEqual([`${ADDRESS}0`, `${ADDRESS}1`, ADDRESS, ADDRESS, OTHER_ADDRESS].map((address, index) => [index === 3 ? [] : [MenuCue.Move], address]));
    });
});

import type {Component, ComponentCtor, Entity, World} from "../../core";
import {GamepadButton} from "../../input/gamepadButton";
import {GAMEPAD_SYSTEMS} from "../../input/gamepadSystems";
import {Input} from "../../input/input";
import type {InputEvent} from "../../input/inputEvent";
import {inputMapOf} from "../../input/inputMapDefinitions";
import type {InputActionDefinition} from "../../input/inputMapDefinitions";
import {Key} from "../../input/key";
import {LocalGameServer} from "../../network/localGameServer";
import type {LocalGameServerLauncher} from "../../network/localGameServerLauncher";
import {NetworkClient} from "../../network/networkClient";
import {NETWORK_SYSTEMS} from "../../network/networkSystems";
import {PrefabAsset} from "../../scene/prefabAsset";
import {prefabSpawnerOf} from "../../scene/prefabSpawner";
import {platformSceneAssetLoader} from "../../scene/sceneAssets";
import type {SceneEntityRecord} from "../../scene/sceneDocument";
import {engineRegistry} from "../../testing/engineRegistry";
import {describe, expect, test} from "../../testing/harness";
import {padConnected, padDown, padUp} from "../../testing/inputEvents";
import {MemoryNetwork, memoryNetworkUrl} from "../../testing/memoryNetwork";
import {sceneOf} from "../../testing/sceneDocuments";
import {createUiTestWorld, stepWith, tapKey, typeText} from "../../testing/uiTestRig";
import {UI_BUTTON_SYSTEMS} from "../../ui/controls/uiButtonSystem";
import {MenuCue, MenuCues} from "../../ui/gameMenu/menuCues";
import {UiFocus} from "../../ui/input/uiFocus";
import {UI_INPUT_SYSTEMS} from "../../ui/input/uiInputSystems";
import {UiInteractable} from "../../ui/input/uiInteractable";
import {UiText} from "../../ui/node/uiText";
import {UiTreeIndex} from "../../ui/node/uiTreeIndex";
import {UiTextField} from "../../ui/textField/uiTextField";
import {coopSessionOf, CoopStage} from "../coopSession";
import {coopSettingsOf} from "../coopSettings";
import {COOP_SYSTEMS} from "../coopSystems";
import {rememberJoinedAddress} from "../recentJoinAddresses";
import {CoopMenuPlace} from "./coopMenuComponents";
import {isCoopMenuOpen, openCoopMenu} from "./coopMenuState";
import {COOP_MENU_SYSTEMS} from "./coopMenuSystem";

const SCREEN_WIDTH = 60;
const SCREEN_HEIGHT = 24;
const SETTLE_FRAMES = 4;
const STEP_MS = 10;
const NETWORK_SEED = 7;
const PORT = 7777;
const KEPT_ADDRESSES = 4;
const ADDRESS = "gamebox:7777";
const OTHER_ADDRESS = "attic:7777";
const VERSUS = "versus";
const ROOT = {Parent: {entity: 1}};
const COLUMN = {UiLayout: {direction: "column"}};

function onPad(button: GamepadButton): InputActionDefinition {
    return {gamepadButtons: [button]};
}

const MENU_KEYS = inputMapOf({
    navigateUp: onPad(GamepadButton.DPadUp), navigateDown: onPad(GamepadButton.DPadDown), navigateLeft: onPad(GamepadButton.DPadLeft), navigateRight: onPad(GamepadButton.DPadRight),
    menuConfirm: onPad(GamepadButton.South), menuBack: {keys: [Key.Escape]}, pause: onPad(GamepadButton.Start),
    addressCharacterNext: onPad(GamepadButton.DPadUp), addressCharacterPrevious: onPad(GamepadButton.DPadDown),
    addressCharacterAdd: onPad(GamepadButton.DPadRight), addressCharacterRemove: onPad(GamepadButton.DPadLeft),
    recentAddressNext: onPad(GamepadButton.RightBumper), recentAddressPrevious: onPad(GamepadButton.LeftBumper), hostVersus: onPad(GamepadButton.West),
});

function button(name: string, panel: number, fields: Readonly<Record<string, string>>): Partial<SceneEntityRecord> {
    return {name, components: {Parent: {entity: panel}, UiText: {text: ` ${name} `}, UiButton: {}, CoopMenuButton: fields}};
}

function label(role: string, panel: number): Partial<SceneEntityRecord> {
    return {name: role, components: {Parent: {entity: panel}, UiText: {}, CoopMenuText: {role}}};
}

const JOIN_PANEL = 2;
const BUSY_PANEL = 3;
const NOTICE_PANEL = 4;

function menuPrefab(): PrefabAsset {
    return new PrefabAsset("coopMenu.prefab.json", sceneOf(
        {name: "menu", components: COLUMN},
        {name: "join", components: {...ROOT, ...COLUMN, CoopMenuPanel: {view: "Join"}}},
        {name: "busy", components: {...ROOT, ...COLUMN, CoopMenuPanel: {view: "Busy"}}, enabled: false},
        {name: "notice", components: {...ROOT, ...COLUMN, CoopMenuPanel: {view: "Notice"}}, enabled: false},
        {name: "address", components: {Parent: {entity: JOIN_PANEL}, UiTextField: {}, CoopMenuAddress: {}}},
        label("Recent", JOIN_PANEL), label("Problem", JOIN_PANEL), label("HostNote", JOIN_PANEL),
        button("JOIN", JOIN_PANEL, {action: "Join"}),
        button("HOST", JOIN_PANEL, {action: "Host"}),
        button("VERSUS", JOIN_PANEL, {action: "Host", hostedMode: VERSUS, hostInput: "hostVersus"}),
        button("BACK", JOIN_PANEL, {action: "Back", cue: "Back"}),
        label("Busy", BUSY_PANEL), button("CANCEL", BUSY_PANEL, {action: "Cancel", cue: "Back"}),
        label("NoticeHeading", NOTICE_PANEL), label("NoticeMessage", NOTICE_PANEL), button("OK", NOTICE_PANEL, {action: "Ok", cue: "Confirm"}),
    ));
}

class Player {
    public readonly world: World;
    public readonly network = new MemoryNetwork({seed: NETWORK_SEED});
    public readonly place: Entity;
    private readonly cues: MenuCues;

    public constructor(launcherOrNone?: LocalGameServerLauncher) {
        const {world} = createUiTestWorld([...GAMEPAD_SYSTEMS, ...UI_INPUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...NETWORK_SYSTEMS, ...COOP_SYSTEMS, ...COOP_MENU_SYSTEMS], SCREEN_WIDTH, SCREEN_HEIGHT);
        this.world = world;
        prefabSpawnerOf(world, engineRegistry(), platformSceneAssetLoader({files: world.platform.files, inflate: world.platform.inflate}));
        world.resources.insert(MENU_KEYS);
        world.resources.getOrCreate(Input).enqueue(padConnected());
        world.resources.insert(new NetworkClient({connect: (_url, handlers) => this.network.clientTransport.connect(memoryNetworkUrl(PORT), handlers)}, this.network.now));
        if (launcherOrNone !== undefined) world.resources.insert(new LocalGameServer(launcherOrNone, PORT));
        this.cues = world.resources.getOrCreate(MenuCues);
        this.place = world.entityManager.createEntity("place", [Object.assign(new CoopMenuPlace(), {prefab: menuPrefab()})]);
    }

    public open(): this {
        openCoopMenu(this.world);
        return this.settle();
    }

    public settle(): this {
        for (let frame = 0; frame < SETTLE_FRAMES; frame++) {
            this.network.advance(STEP_MS);
            this.world.step(STEP_MS);
        }
        this.cues.take();
        return this;
    }

    public press(key: Key): readonly MenuCue[] {
        return this.cuesAfter(tapKey(key));
    }

    public tapPad(button: GamepadButton): readonly MenuCue[] {
        return this.cuesAfter([padDown(button), padUp(button)]);
    }

    private cuesAfter(events: readonly InputEvent[]): readonly MenuCue[] {
        stepWith(this.world, events);
        const cues = this.cues.take();
        this.settle();
        return cues;
    }

    public type(text: string): void {
        stepWith(this.world, typeText(text));
        this.settle();
    }

    public get address(): string | undefined {
        return this.shownPart("address", UiTextField)?.text;
    }

    public get focused(): string | undefined {
        return this.world.entityManager.nameOf(this.world.resources.getOrCreate(UiFocus).focused);
    }

    public text(name: string): string | undefined {
        return this.shownPart(name, UiText)?.text.replaceAll("\n", " ");
    }

    public disabled(name: string): boolean {
        return this.shownPart(name, UiInteractable)?.disabled === true;
    }

    private shownPart<T extends Component>(name: string, type: ComponentCtor<T>): T | undefined {
        const entityManager = this.world.entityManager, node = this.world.resources.get(UiTreeIndex).entities.find(entity => entityManager.nameOf(entity) === name);
        return node === undefined ? undefined : entityManager.getComponent<T>(node, type);
    }
}

function launcherThatStarts(unavailableReason?: string): LocalGameServerLauncher {
    return {unavailableReason, launch: () => new Promise(() => undefined), lanAddresses: () => []};
}

describe("CoopMenuSystem", () => {
    test("opens on request with the last address focused, only where the world has a place for it, and closes on the way back", () => {
        const player = new Player(), {world, place} = player;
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
        const player = new Player().open();
        player.type("gamebox:x");
        expect(player.press(Key.Enter)).toEqual([MenuCue.Denied]);
        expect([player.text("Problem")?.includes("port"), coopSessionOf(player.world).stage]).toEqual([true, CoopStage.Idle]);
        player.type("y");
        expect(player.text("Problem")).toBe(undefined);
    });

    test("leaving the address half typed joins nothing", () => {
        const player = new Player().open();
        player.type("game");
        player.press(Key.Tab);
        expect([player.focused, player.address, coopSessionOf(player.world).stage]).toEqual(["JOIN", "game", CoopStage.Idle]);
    });

    test("joining shows the connection until it is cancelled, and a failure as a notice that OK takes away", () => {
        const player = new Player().open(), {world} = player, session = coopSessionOf(world);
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
        const player = new Player();
        coopSessionOf(player.world).notice = {heading: "DISCONNECTED", message: "The host left."};
        player.settle();
        expect([player.text("NoticeHeading"), player.text("NoticeMessage")]).toEqual(["DISCONNECTED", "The host left."]);
    });

    test("without a server to start, hosting is denied and the note says why", () => {
        const reasons = [new Player(), new Player(launcherThatStarts("No bun here."))].map(player => {
            player.open();
            return [player.disabled("HOST"), player.disabled("VERSUS"), player.tapPad(GamepadButton.West), player.text("HostNote")];
        });
        expect(reasons).toEqual(["This build can't run a server. Host from the desktop or terminal version.", "No bun here."].map(reason => [true, true, [MenuCue.Denied], `HOST is off. ${reason}`]));
    });

    test("a host button hosts in its own mode, by its input too", () => {
        const player = new Player(launcherThatStarts()).open(), session = coopSessionOf(player.world);
        expect([player.disabled("HOST"), player.text("HostNote")]).toEqual([false, `HOST starts a server on port ${PORT} for friends on your network`]);
        expect(player.tapPad(GamepadButton.West)).toEqual([MenuCue.Confirm]);
        expect([session.stage, session.hostedMode, player.text("Busy")]).toEqual([CoopStage.StartingServer, VERSUS, `starting a server on port ${PORT}...`]);
    });

    test("a pad edits the address and picks recent ones", () => {
        const player = new Player();
        for (const address of [OTHER_ADDRESS, ADDRESS]) rememberJoinedAddress(player.world, address, KEPT_ADDRESSES);
        player.open();
        const edited = [GamepadButton.DPadRight, GamepadButton.DPadUp, GamepadButton.DPadLeft, GamepadButton.RightBumper, GamepadButton.RightBumper].map(pressed => [player.tapPad(pressed), player.address]);
        expect(edited).toEqual([`${ADDRESS}0`, `${ADDRESS}1`, ADDRESS, ADDRESS, OTHER_ADDRESS].map((address, index) => [index === 3 ? [] : [MenuCue.Move], address]));
    });
});

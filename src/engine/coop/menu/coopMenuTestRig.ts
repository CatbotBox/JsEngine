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
import {padConnected, padDown, padUp} from "../../testing/inputEvents";
import {MemoryNetwork, memoryNetworkUrl} from "../../testing/memoryNetwork";
import {nextTask} from "../../testing/promises";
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
import {COOP_SYSTEMS} from "../coopSystems";
import {MatchRequests} from "../quickPlay/matchRequests";
import type {MatchSite} from "../quickPlay/matchTestRig";
import {QuickPlayOffer} from "../quickPlay/quickPlayOffer";
import {CoopMenuPlace} from "./coopMenuComponents";
import {openCoopMenu} from "./coopMenuState";
import {COOP_MENU_SYSTEMS} from "./coopMenuSystem";

const SCREEN_WIDTH = 60;
const SCREEN_HEIGHT = 24;
const SETTLE_FRAMES = 4;
const STEP_MS = 10;
const NETWORK_SEED = 7;
export const PORT = 7777;
export const VERSUS = "versus";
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
    recentAddressNext: onPad(GamepadButton.RightBumper), recentAddressPrevious: onPad(GamepadButton.LeftBumper), hostVersus: onPad(GamepadButton.West), quickPlay: onPad(GamepadButton.North),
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

export const NO_PARTS: readonly Partial<SceneEntityRecord>[] = [];
export const QUICK_PLAY_PARTS: readonly Partial<SceneEntityRecord>[] = [
    button("QUICK PLAY", JOIN_PANEL, {action: "QuickPlay", hostedMode: VERSUS, hostInput: "quickPlay"}),
    label("QuickPlayNote", JOIN_PANEL),
    button("ANOTHER", NOTICE_PANEL, {action: "QuickPlay"}),
];

export const HINT_PARTS: readonly Partial<SceneEntityRecord>[] = [JOIN_PANEL, NOTICE_PANEL].flatMap(panel => ["Hint", "QuickPlayHint"].map(role => {
    const {components} = label(role, panel);
    return {name: `${role} ${panel === JOIN_PANEL ? "join" : "notice"}`, components: {...components, UiText: {text: role}}};
}));

function menuPrefab(addedParts: readonly Partial<SceneEntityRecord>[]): PrefabAsset {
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
        ...addedParts,
    ));
}

export function launcherThatStarts(unavailableReason?: string): LocalGameServerLauncher {
    return {unavailableReason, launch: () => new Promise(() => undefined), lanAddresses: () => []};
}

export interface CoopMenuPlayerOptions {
    readonly launcher?: LocalGameServerLauncher;
    readonly site?: MatchSite;
    readonly addedParts?: readonly Partial<SceneEntityRecord>[];
}

export class CoopMenuPlayer {
    public readonly world: World;
    public readonly network = new MemoryNetwork({seed: NETWORK_SEED});
    public readonly place: Entity;
    private readonly cues: MenuCues;

    public constructor({launcher, site, addedParts = NO_PARTS}: CoopMenuPlayerOptions = {}) {
        const {world} = createUiTestWorld([...GAMEPAD_SYSTEMS, ...UI_INPUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...NETWORK_SYSTEMS, ...COOP_SYSTEMS, ...COOP_MENU_SYSTEMS], SCREEN_WIDTH, SCREEN_HEIGHT);
        this.world = world;
        prefabSpawnerOf(world, engineRegistry(), platformSceneAssetLoader({files: world.platform.files, inflate: world.platform.inflate}));
        world.resources.insert(MENU_KEYS);
        world.resources.getOrCreate(Input).enqueue(padConnected());
        world.resources.insert(new NetworkClient({connect: (_url, handlers) => this.network.clientTransport.connect(memoryNetworkUrl(PORT), handlers)}, this.network.now));
        if (launcher !== undefined) world.resources.insert(new LocalGameServer(launcher, PORT));
        if (site !== undefined) world.resources.insert(new QuickPlayOffer(MatchRequests.of(site)!, site.openedMatchOrNone));
        this.cues = world.resources.getOrCreate(MenuCues);
        this.place = world.entityManager.createEntity("place", [Object.assign(new CoopMenuPlace(), {prefab: menuPrefab(addedParts)})]);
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

    public async settleAnswers(): Promise<this> {
        for (let round = 0; round < SETTLE_FRAMES; round++) {
            await nextTask();
            this.settle();
        }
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

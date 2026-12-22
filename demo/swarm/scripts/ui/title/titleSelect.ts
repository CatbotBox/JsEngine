import {BeforeTranslationSystemGroup, NetworkRoles, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import type {InputAction} from "@jsengine/engine/input";
import {NOT_IN_TREE, UiFocus, UiTreeIndex} from "@jsengine/engine/ui";
import {projectInputActionsOf} from "../../../generated/inputActions";
import type {ProjectInputActions} from "../../../generated/inputActions";
import {SwarmSettingsMenu} from "../settings/settingsComponents";
import {SwarmCoopMenu} from "../coop/coopComponents";
import {SwarmConfig, SwarmPhase, SwarmRunOptions, SwarmState} from "../../../generated/config";
import {isConnectedClient} from "../../session";
import {cycledOption} from "../../flow/runOptions";
import {quitWhereOffered} from "../../flow/quitting";
import {SwarmRunRequests} from "../../flow/runTransitions";
import {SwarmSettingsMenuSystem} from "../settings/settingsMenu";
import {saveRunOptions, swarmProgressOf} from "../../progress/progress";
import {nextScoresPanel, showNextStatsPage, titleMenuOf, TitlePanel, toggledHowToPlay} from "./titleMenu";
import type {SwarmTitleMenu} from "./titleMenu";
import {statsPageCount} from "./statsPanel";
import {isDifficultyUnlocked, isShipUnlocked} from "../../progress/unlocks";
import {playUiNavigateSound} from "../../audio/cueSounds";
import {ShipCommandSystem} from "../../player/shipCommandSystem";
import {SwarmHud} from "../hud/hudComponents";
import {moveMenuFocus, NEXT_BUTTON, PREVIOUS_BUTTON} from "../pause/pauseMenuButtons";
import {SwarmTitleAction, SwarmTitleButton} from "./titleComponents";
import {clickedTitleAction, enabledTitleActionOf, isTitleEntry} from "./titleMenuButtons";

const NEXT_OPTION = 1;
const PREVIOUS_OPTION = -1;
const SAME_OPTION = 0;
const SHIP_MODELS_LIST = "shipModels";
const DIFFICULTIES_LIST = "difficulties";
const BUTTON_ROWS = {read: {button: SwarmTitleButton}};
const WITH_ENTITIES = {includeEntity: true} as const;

export class TitleSelectSystem extends System {
    private _settingsMenus = this.createEntityQuery([SwarmSettingsMenu]);
    private _coopMenus = this.createEntityQuery([SwarmCoopMenu]);
    private _huds = this.createEntityQuery([SwarmHud]);
    private _buttons = this.createEntityQuery([SwarmTitleButton]);
    private _actions!: ProjectInputActions;
    private readonly _entryOrder: Entity[] = [];
    private _lastFocused: Entity = NULL_ENTITY;
    private _playButton: Entity = NULL_ENTITY;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SwarmSettingsMenuSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [ShipCommandSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmRunOptions);
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        if (this.world.resources.get(SwarmState).phase !== SwarmPhase.Title || this._settingsMenus.hasEntity() || this._coopMenus.hasEntity() || isConnectedClient(this.world)) return;
        const input = this.world.resources.get(Input), actions = this._actions, menu = titleMenuOf(this.world);
        menu.focused = this.followFocus();
        const confirmed = input.actionPressed(actions.menuConfirm) && !input.actionPressed(actions.start) ? menu.focused : undefined;
        const chosen = clickedTitleAction(this.world) ?? confirmed;
        if (chosen !== undefined) this.choose(chosen, menu);
        else if (input.actionPressed(actions.navigateDown)) this.moveFocus(NEXT_BUTTON);
        else if (input.actionPressed(actions.navigateUp)) this.moveFocus(PREVIOUS_BUTTON);
        const step = menu.panel === TitlePanel.None ? this.stepOf(input, actions.navigateLeft, actions.navigateRight) : SAME_OPTION;
        if (step !== SAME_OPTION && menu.focused === SwarmTitleAction.Difficulty) this.cycleDifficulty(menu, step);
        else if (step !== SAME_OPTION) this.cycleShip(menu, step);
        if (input.actionPressed(actions.cycleHighScores)) {
            menu.panel = nextScoresPanel(menu.panel);
            playUiNavigateSound(this.world);
        }
        this.applyChoice(menu);
    }

    private choose(action: SwarmTitleAction, menu: SwarmTitleMenu): void {
        switch (action) {
            case SwarmTitleAction.Ship:
                this.cycleShip(menu, NEXT_OPTION);
                return;
            case SwarmTitleAction.Difficulty:
                this.cycleDifficulty(menu, NEXT_OPTION);
                return;
            case SwarmTitleAction.Play:
                this.world.resources.getOrCreate(SwarmRunRequests).startFromTitle = true;
                return;
            case SwarmTitleAction.Coop:
                menu.coopRequested = true;
                return;
            case SwarmTitleAction.HighScores:
                menu.panel = nextScoresPanel(menu.panel);
                playUiNavigateSound(this.world);
                return;
            case SwarmTitleAction.Stats:
                showNextStatsPage(menu, statsPageCount(this.world.resources.get(SwarmConfig)));
                playUiNavigateSound(this.world);
                return;
            case SwarmTitleAction.HowToPlay:
                menu.panel = toggledHowToPlay(menu.panel);
                playUiNavigateSound(this.world);
                return;
            case SwarmTitleAction.Settings:
                this.world.tryGetSystem(SwarmSettingsMenuSystem)?.openMenu();
                return;
            case SwarmTitleAction.Quit:
                quitWhereOffered(this.world);
                return;
        }
    }

    private cycleShip(menu: SwarmTitleMenu, step: number): void {
        menu.ship = cycledOption(menu.ship, step, this.world.resources.get(SwarmConfig).shipModels.length, SHIP_MODELS_LIST);
        playUiNavigateSound(this.world);
    }

    private cycleDifficulty(menu: SwarmTitleMenu, step: number): void {
        menu.difficulty = cycledOption(menu.difficulty, step, this.world.resources.get(SwarmConfig).difficulties.length, DIFFICULTIES_LIST);
        playUiNavigateSound(this.world);
    }

    private applyChoice(menu: SwarmTitleMenu): void {
        const options = this.world.resources.get(SwarmRunOptions), config = this.world.resources.get(SwarmConfig), unlocks = swarmProgressOf(this.world).unlocks;
        const chosenShip = isShipUnlocked(config, unlocks, menu.ship) && options.ship !== menu.ship;
        const chosenDifficulty = isDifficultyUnlocked(config, unlocks, menu.difficulty) && options.difficulty !== menu.difficulty;
        if (chosenShip) options.ship = menu.ship;
        if (chosenDifficulty) options.difficulty = menu.difficulty;
        if (chosenShip || chosenDifficulty) saveRunOptions(this.world);
    }

    private followFocus(): SwarmTitleAction | undefined {
        const focus = this.world.resources.getOrCreate(UiFocus);
        if (this.inTree(focus.focused) && isTitleEntry(this.world, focus.focused)) {
            this._lastFocused = focus.focused;
            return enabledTitleActionOf(this.world, focus.focused);
        }
        const restored = this.inTree(this._lastFocused) && isTitleEntry(this.world, this._lastFocused) ? this._lastFocused : this.playButton();
        if (!this.inTree(restored)) return undefined;
        focus.focus(restored);
        this._lastFocused = restored;
        return enabledTitleActionOf(this.world, restored);
    }

    private moveFocus(direction: number): void {
        const titlePanel = this._huds.tryGetSingleton({hud: SwarmHud})?.hud.titlePanel ?? NULL_ENTITY;
        moveMenuFocus(this.world, titlePanel, direction, this._entryOrder, isTitleEntry);
        const focused = this.world.resources.getOrCreate(UiFocus).focused;
        this._lastFocused = focused;
        titleMenuOf(this.world).focused = enabledTitleActionOf(this.world, focused);
    }

    private playButton(): Entity {
        this._playButton = NULL_ENTITY;
        this._buttons.stream(BUTTON_ROWS, WITH_ENTITIES).consume(({entity, button}) => {
            if (button.action === SwarmTitleAction.Play) this._playButton = entity;
        });
        return this._playButton;
    }

    private inTree(entity: Entity): boolean {
        const tree = this.world.resources.tryGet(UiTreeIndex);
        return entity !== NULL_ENTITY && tree !== undefined && tree.indexOf(entity) !== NOT_IN_TREE;
    }

    private stepOf(input: Input, previous: InputAction, next: InputAction): number {
        if (input.actionPressed(previous)) return PREVIOUS_OPTION;
        if (input.actionPressed(next)) return NEXT_OPTION;
        return SAME_OPTION;
    }
}

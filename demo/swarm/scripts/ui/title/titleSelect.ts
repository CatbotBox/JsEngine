import {canJoinCoop} from "@jsengine/engine/coop";
import {CoopMenuSystem, isCoopMenuOpen, openCoopMenu} from "@jsengine/engine/coop/menu";
import {BeforeTranslationSystemGroup, NetworkRoles, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {quitWhereOffered} from "@jsengine/engine/hostWindow";
import {Input} from "@jsengine/engine/input";
import type {InputAction} from "@jsengine/engine/input";
import {leaderboardsOf} from "@jsengine/engine/leaderboards";
import {showUiNode} from "@jsengine/engine/ui";
import {cueMenu, GameMenu, MenuCue} from "@jsengine/engine/ui/gameMenu";
import {projectInputActionsOf} from "../../../generated/inputActions";
import type {ProjectInputActions} from "../../../generated/inputActions";
import {SwarmHighScoresSystem} from "../highScores/highScoresMenu";
import {isHighScoresOpen} from "../highScores/highScoresState";
import {SwarmSettingsMenu} from "../settings/settingsComponents";
import {SwarmConfig, SwarmPhase, SwarmRunOptions, SwarmState} from "../../../generated/resources";
import {isConnectedClient} from "../../session";
import {cycledOption} from "../../flow/runOptions";
import {SwarmRunRequests} from "../../flow/runTransitions";
import {SwarmSettingsMenuSystem} from "../settings/settingsMenu";
import {saveRunOptions, swarmProgressOf} from "../../progress/progress";
import {nextScoresPanel, showNextStatsPage, showsScores, titleMenuOf, TitlePanel, toggledHowToPlay} from "./titleMenu";
import type {SwarmTitleMenu} from "./titleMenu";
import {statsPageCount} from "./statsPanel";
import {isDifficultyUnlocked, isShipUnlocked} from "../../progress/unlocks";
import {ShipCommandSystem} from "../../player/shipCommandSystem";
import {SwarmHud} from "../hud/hudComponents";
import {SwarmTitleAction, SwarmTitleButton} from "./titleComponents";

const NEXT_OPTION = 1;
const PREVIOUS_OPTION = -1;
const SAME_OPTION = 0;
const SHIP_MODELS_LIST = "shipModels";
const DIFFICULTIES_LIST = "difficulties";

export class TitleSelectSystem extends System {
    private _settingsMenus = this.createEntityQuery([SwarmSettingsMenu]);
    private _huds = this.createEntityQuery([SwarmHud]);
    private readonly _menu = new GameMenu(this, SwarmTitleButton);
    private _actions!: ProjectInputActions;
    private _lastFocused: SwarmTitleAction = SwarmTitleAction.Play;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SwarmSettingsMenuSystem, SwarmHighScoresSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [ShipCommandSystem, CoopMenuSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmRunOptions);
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        if (this.world.resources.get(SwarmState).phase !== SwarmPhase.Title || this.menuOpen() || isConnectedClient(this.world)) return;
        const input = this.world.resources.get(Input), actions = this._actions, menu = titleMenuOf(this.world);
        this.keepFocus();
        const chosen = this._menu.run();
        menu.focused = this._menu.focusedAction();
        if (chosen !== undefined) this.choose(chosen, menu);
        const step = menu.panel === TitlePanel.None ? this.stepOf(input, actions.navigateLeft, actions.navigateRight) : SAME_OPTION;
        if (step !== SAME_OPTION && menu.focused === SwarmTitleAction.Difficulty) this.cycleDifficulty(menu, step);
        else if (step !== SAME_OPTION) this.cycleShip(menu, step);
        if (input.actionPressed(actions.openCoop) && !input.actionPressed(actions.quit)) {
            openCoopMenu(this.world);
            cueMenu(this.world, MenuCue.Confirm);
        }
        if (input.actionPressed(actions.cycleHighScores)) {
            this.showHighScores(menu);
            cueMenu(this.world, MenuCue.Move);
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
                openCoopMenu(this.world);
                return;
            case SwarmTitleAction.HighScores:
                this.showHighScores(menu);
                return;
            case SwarmTitleAction.Stats:
                showNextStatsPage(menu, statsPageCount(this.world.resources.get(SwarmConfig)));
                return;
            case SwarmTitleAction.HowToPlay:
                menu.panel = toggledHowToPlay(menu.panel);
                return;
            case SwarmTitleAction.Settings:
                this.world.tryGetSystem(SwarmSettingsMenuSystem)?.openMenu();
                return;
            case SwarmTitleAction.Quit:
                quitWhereOffered(this.world);
                return;
        }
    }

    private menuOpen(): boolean {
        return this._settingsMenus.hasEntity() || isCoopMenuOpen(this.world) || isHighScoresOpen(this.world);
    }

    private showHighScores(menu: SwarmTitleMenu): void {
        if (!leaderboardsOf(this.world).offered) {
            menu.panel = nextScoresPanel(menu.panel);
            return;
        }
        if (showsScores(menu.panel)) menu.panel = TitlePanel.None;
        this.world.tryGetSystem(SwarmHighScoresSystem)?.openMenu(menu.difficulty);
    }

    private cycleShip(menu: SwarmTitleMenu, step: number): void {
        menu.ship = cycledOption(menu.ship, step, this.world.resources.get(SwarmConfig).shipModels.length, SHIP_MODELS_LIST);
        cueMenu(this.world, MenuCue.Move);
    }

    private cycleDifficulty(menu: SwarmTitleMenu, step: number): void {
        menu.difficulty = cycledOption(menu.difficulty, step, this.world.resources.get(SwarmConfig).difficulties.length, DIFFICULTIES_LIST);
        cueMenu(this.world, MenuCue.Move);
    }

    private applyChoice(menu: SwarmTitleMenu): void {
        const options = this.world.resources.get(SwarmRunOptions), config = this.world.resources.get(SwarmConfig), unlocks = swarmProgressOf(this.world).unlocks;
        const chosenShip = isShipUnlocked(config, unlocks, menu.ship) && options.ship !== menu.ship;
        const chosenDifficulty = isDifficultyUnlocked(config, unlocks, menu.difficulty) && options.difficulty !== menu.difficulty;
        if (chosenShip) options.ship = menu.ship;
        if (chosenDifficulty) options.difficulty = menu.difficulty;
        if (chosenShip || chosenDifficulty) saveRunOptions(this.world);
    }

    private keepFocus(): void {
        const root = this._huds.tryGetSingleton({hud: SwarmHud})?.hud.titlePanel ?? NULL_ENTITY, isNewTitle = root !== this._menu.root;
        this._menu.adopt(root);
        showUiNode(this.world, this._menu.buttonOf(SwarmTitleAction.Coop), canJoinCoop(this.world));
        const focused = isNewTitle ? undefined : this._menu.focusedAction();
        if (isNewTitle) this._lastFocused = SwarmTitleAction.Play;
        if (focused === undefined) this._menu.focus(this._lastFocused);
        else this._lastFocused = focused;
    }

    private stepOf(input: Input, previous: InputAction, next: InputAction): number {
        if (input.actionPressed(previous)) return PREVIOUS_OPTION;
        if (input.actionPressed(next)) return NEXT_OPTION;
        return SAME_OPTION;
    }
}

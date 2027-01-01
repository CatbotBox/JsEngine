import {isQuickPlayOffered} from "@jsengine/engine/coop";
import {BeforeTranslationSystemGroup, NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {Input, PointerButton} from "@jsengine/engine/input";
import {leaderboardsOf, RestedRefresh} from "@jsengine/engine/leaderboards";
import type {LeaderboardKey} from "@jsengine/engine/leaderboards";
import {NameMenuPhase, NameMenuWatch} from "@jsengine/engine/leaderboards/menu";
import {requirePrefab} from "@jsengine/engine/scene";
import {UiEvents, UiFocus, UiRect, uiTextMetricsOf} from "@jsengine/engine/ui";
import {cueMenu, GameMenu, MenuCue, MenuStep} from "@jsengine/engine/ui/gameMenu";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../../generated/resources";
import {projectInputActionsOf} from "../../../generated/inputActions";
import type {ProjectInputActions} from "../../../generated/inputActions";
import {playUiConfirmSound} from "../../audio/cueSounds";
import {cycledOption, difficultyAt} from "../../flow/runOptions";
import {HighScoreMode} from "../../progress/highScores";
import {swarmProgressOf} from "../../progress/progress";
import {leaderboardOf} from "../../progress/scoreBoards";
import {SWARM_CONFIG_FILE} from "../../session";
import {ChangeWatch} from "../hud/changeWatch";
import {screenSpaceOf} from "../look/uiSpace";
import {SwarmSettingsMenuSystem} from "../settings/settingsMenu";
import {SwarmHighScoresAction, SwarmHighScoresButton, SwarmHighScoresMenu} from "./highScoresComponents";
import {openSwarmNameMenu, SwarmHighScoresState} from "./highScoresState";
import {HighScoresSource, HighScoresView} from "./highScoresView";

const PREFAB_FIELD = "SwarmConfig.menu.highScores.prefab";
const DIFFICULTIES_LIST = "difficulties";
const FIRST_DIFFICULTY = 0;
const NEXT_OPTION = 1;
const PREVIOUS_OPTION = -1;
const HALF = 0.5;

function isTab({action}: Readonly<SwarmHighScoresButton>): boolean {
    return action === SwarmHighScoresAction.ShowDevice || action === SwarmHighScoresAction.ShowOnline;
}

function isFooterButton({action}: Readonly<SwarmHighScoresButton>): boolean {
    return action === SwarmHighScoresAction.EnterName || action === SwarmHighScoresAction.Close;
}

export class SwarmHighScoresSystem extends System {
    private readonly _menu = new GameMenu(this, SwarmHighScoresButton);
    private readonly _view = new HighScoresView();
    private readonly _nameMenu = new NameMenuWatch();
    private readonly _loading = new RestedRefresh();
    private readonly _watch = new ChangeWatch();
    private _actions!: ProjectInputActions;
    private _source: HighScoresSource = HighScoresSource.Device;
    private _mode: HighScoreMode = HighScoreMode.Solo;
    private _difficulty = FIRST_DIFFICULTY;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SwarmSettingsMenuSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this._actions = projectInputActionsOf(this.world);
    }

    public openMenu(difficulty: number): void {
        if (this._menu.isOpen) return;
        const prefab = requirePrefab(this.world.resources.get(SwarmConfig).menu.highScores.prefab, PREFAB_FIELD, SWARM_CONFIG_FILE);
        this.world.resources.getOrCreate(SwarmHighScoresState).root = this._menu.open(prefab, SwarmHighScoresAction.ShowDevice).root;
        this._source = HighScoresSource.Device;
        this._mode = HighScoreMode.Solo;
        this._difficulty = difficulty;
        this._loading.cancel();
        this._watch.forget();
        playUiConfirmSound(this.world);
    }

    onUpdate(): void {
        if (!this._menu.isOpen) return;
        if (this.world.resources.get(SwarmState).phase !== SwarmPhase.Title) {
            this._menu.close();
            return;
        }
        const nameMenu = this._nameMenu.phaseIn(this.world);
        if (nameMenu === NameMenuPhase.Open || !this._menu.isSpawned) return;
        if (nameMenu === NameMenuPhase.JustClosed) this.loadOnlineList();
        else this.runMenu();
        if (!this._menu.isOpen) return;
        this._loading.update(this.world);
        this.refresh();
    }

    private runMenu(): void {
        if (this._menu.focusedAction() === undefined) this._menu.focus(this.shownTab());
        const input = this.world.resources.get(Input), actions = this._actions, chosen = this._menu.run(SwarmHighScoresAction.Close);
        if (chosen !== undefined) this.choose(chosen);
        else if (input.actionPressed(actions.cycleHighScores)) {
            cueMenu(this.world, MenuCue.Back);
            this._menu.close();
        } else if (input.actionPressed(actions.navigateRight)) this.stepSideways(NEXT_OPTION);
        else if (input.actionPressed(actions.navigateLeft)) this.stepSideways(PREVIOUS_OPTION);
    }

    private shownTab(): SwarmHighScoresAction {
        return this._source === HighScoresSource.Online ? SwarmHighScoresAction.ShowOnline : SwarmHighScoresAction.ShowDevice;
    }

    private choose(action: SwarmHighScoresAction): void {
        this._menu.focus(action);
        switch (action) {
            case SwarmHighScoresAction.ShowDevice:
                this.showSource(HighScoresSource.Device);
                return;
            case SwarmHighScoresAction.ShowOnline:
                this.showSource(HighScoresSource.Online);
                return;
            case SwarmHighScoresAction.Difficulty:
                this.cycleDifficulty(this.tappedStep());
                return;
            case SwarmHighScoresAction.Mode:
                this.switchMode();
                return;
            case SwarmHighScoresAction.EnterName:
                openSwarmNameMenu(this.world);
                return;
            case SwarmHighScoresAction.Close:
                this._menu.close();
                return;
        }
    }

    private stepSideways(step: number): void {
        const focused = this._menu.focusedButton(), direction = step === NEXT_OPTION ? MenuStep.Next : MenuStep.Previous;
        if (focused === undefined) return;
        if (isTab(focused)) this._menu.step(direction, isTab);
        else if (isFooterButton(focused)) this._menu.step(direction, isFooterButton);
        else if (focused.action === SwarmHighScoresAction.Mode) this.switchMode();
        else this.cycleDifficulty(step);
    }

    private tappedStep(): number {
        const picker = this._menu.chosen, rect = this.entityManager.getComponent<UiRect>(picker, UiRect);
        const tap = this.world.resources.tryGet(UiEvents)?.of("click").find(({button, target}) => button === PointerButton.Left && target === picker);
        return tap !== undefined && rect !== undefined && tap.x < rect.x + rect.width * HALF ? PREVIOUS_OPTION : NEXT_OPTION;
    }

    private showSource(source: HighScoresSource): void {
        this._source = source;
        this.loadOnlineList();
    }

    private switchMode(): void {
        this._mode = this._mode === HighScoreMode.Solo ? HighScoreMode.Coop : HighScoreMode.Solo;
        this.loadOnlineListAfterRest();
        cueMenu(this.world, MenuCue.Move);
    }

    private cycleDifficulty(step: number): void {
        this._difficulty = cycledOption(this._difficulty, step, this.world.resources.get(SwarmConfig).difficulties.length, DIFFICULTIES_LIST);
        this.loadOnlineListAfterRest();
        cueMenu(this.world, MenuCue.Move);
    }

    private difficultyName(): string {
        return difficultyAt(this.world.resources.get(SwarmConfig), this._difficulty).name;
    }

    private loadOnlineList(): void {
        if (this._source === HighScoresSource.Online) this._loading.now(this.world, this.shownBoard());
        else this._loading.cancel();
    }

    private loadOnlineListAfterRest(): void {
        if (this._source === HighScoresSource.Online) this._loading.afterRest(this.shownBoard());
    }

    private shownBoard(): LeaderboardKey {
        return leaderboardOf(this.shownMode(), this.difficultyName());
    }

    private shownMode(): HighScoreMode {
        return this._source === HighScoresSource.Online && !isQuickPlayOffered(this.world) ? HighScoreMode.Solo : this._mode;
    }

    private refresh(): void {
        const focused = this.world.resources.getOrCreate(UiFocus).focused, difficulty = this.difficultyName(), mode = this.shownMode(), teamsOffered = isQuickPlayOffered(this.world);
        const screen = screenSpaceOf(this.world), metrics = uiTextMetricsOf(this.world);
        const nodes = this.entityManager.getComponent<SwarmHighScoresMenu>(this._menu.root, SwarmHighScoresMenu);
        for (const value of [this._source, mode, difficulty, focused, teamsOffered, swarmProgressOf(this.world).revision, leaderboardsOf(this.world).revision]) this._watch.see(value);
        for (const value of [screen.columns, screen.rows, metrics, metrics.version]) this._watch.see(value);
        if (!this._watch.takeChanged() || nodes === undefined) return;
        this._view.show(this.world, nodes, {source: this._source, mode, difficulty, focused, teamsOffered});
    }
}

import type {Command} from "./commandRegistry";
import {GAME_VIEW_ASPECTS, gameViewAspectOf} from "./gameViewAspect";
import {GAME_VIEW_OPTION_LABELS, GAME_VIEW_OPTIONS} from "./gameViewOptions";
import type {GameViewOption} from "./gameViewOptions";
import {recordOf} from "./recordOf";
import type {WorkspaceCommandScope} from "./workspaceCommandScope";

type FocusableView = "scene" | "game";

export interface ViewCommands {
    readonly views: Readonly<Record<FocusableView, Command<void>>>;
    readonly gameViewAspect: Command<string>;
    readonly gameViewOptions: Readonly<Record<GameViewOption, Command<void>>>;
    readonly othersSelections: Command<void>;
}

export interface GameViewAspectHost {
    gameViewAspect(): string;

    setGameViewAspect(id: string): void;
}

export interface ViewCommandHooks {
    readonly aspect: GameViewAspectHost;

    focusView(view: FocusableView): void;
}

export const VIEW_CATEGORY = "View";
export const GAME_VIEW_CATEGORY = "Game View";
export const SCENE_VIEW_CATEGORY = "Scene View";
export const OTHERS_SELECTIONS_LABEL = "Others' Selections";
export const GAME_VIEW_ASPECT_LABEL = "Aspect";

const SCENE_VIEW_HIDDEN_REASON = "The Scene view is hidden while the game view is maximized";
const VIEW_LABELS: Readonly<Record<FocusableView, string>> = {scene: "Focus Scene View", game: "Focus Game View"};
const VIEW_ORDER: readonly FocusableView[] = ["scene", "game"];
const SCENE_VIEW: FocusableView = "scene";

function aspectCommand(scope: WorkspaceCommandScope, aspect: GameViewAspectHost): Command<string> {
    return scope.registry.addTargeted<string>({
        id: "view.gameViewAspect", category: GAME_VIEW_CATEGORY, label: GAME_VIEW_ASPECT_LABEL,
        labelFor: id => `${GAME_VIEW_ASPECT_LABEL} ${gameViewAspectOf(id).label}`,
        choices: () => GAME_VIEW_ASPECTS.map(choice => choice.id),
        checked: id => aspect.gameViewAspect() === id,
        run: id => aspect.setGameViewAspect(id),
    });
}

export function registerViewCommands(scope: WorkspaceCommandScope, hooks: ViewCommandHooks): ViewCommands {
    return {
        views: recordOf(VIEW_ORDER, shown => scope.registry.add({
            id: `view.${shown}`, category: VIEW_CATEGORY, label: VIEW_LABELS[shown],
            disabledReason: scope.whenOpen(workspace => shown === SCENE_VIEW && !workspace.sceneViewShown ? SCENE_VIEW_HIDDEN_REASON : undefined),
            run: () => hooks.focusView(shown),
        })),
        gameViewAspect: aspectCommand(scope, hooks.aspect),
        gameViewOptions: recordOf(GAME_VIEW_OPTIONS, option => scope.action(`view.${option}`, GAME_VIEW_CATEGORY, GAME_VIEW_OPTION_LABELS[option], workspace => {
            workspace.setGameViewOption({option, enabled: !workspace.gameViewOptions[option]});
        }, {
            checked: () => scope.workspaceOrNone()?.gameViewOptions[option] === true,
            disabledReason: () => scope.sessionProblem(),
        })),
        othersSelections: scope.action("view.othersSelections", SCENE_VIEW_CATEGORY, OTHERS_SELECTIONS_LABEL, workspace => {
            workspace.setOthersSelectionsShown(!workspace.othersSelections.shown);
        }, {
            checked: () => scope.workspaceOrNone()?.othersSelections.shown === true,
            disabledReason: () => scope.sessionProblem(),
        }),
    };
}

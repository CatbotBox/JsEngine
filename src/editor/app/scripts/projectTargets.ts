import type {GameTargetCommandOptions} from "../../model/gameTargetCommand";
import {gameTargetName} from "../../model/gameTargetNames";
import {projectWorldTargetProblem} from "../../model/projectWorldTargets";
import type {EditorAppProject} from "./editorAppProject";
import {closeProjectProblemOf} from "./projectClosing";

const NO_TARGET_TEXT = "No target";

export function gameTargetOptionsOf(project: EditorAppProject): GameTargetCommandOptions {
    return {
        current: () => project.session?.gameTarget,
        switchProblem: () => closeProjectProblemOf(project),
        targetProblem: gameTarget => {
            const session = project.session;
            return session === undefined ? undefined : projectWorldTargetProblem(session.frames.backend, gameTarget);
        },
        choose: gameTarget => void project.session?.switchTarget(gameTarget),
    };
}

export function gameTargetTextOf(project: EditorAppProject): string {
    const current = project.session?.gameTarget;
    return current === undefined ? NO_TARGET_TEXT : gameTargetName(current);
}

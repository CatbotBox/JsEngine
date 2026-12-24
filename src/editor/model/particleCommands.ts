import type {Command} from "./commandRegistry";
import type {EditorWorkspace} from "./editorWorkspace";
import type {WorkspaceCommandScope} from "./workspaceCommandScope";

export interface ParticleCommands {
    readonly restart: Command<void>;
    readonly pause: Command<void>;
    readonly step: Command<void>;
}

export const PARTICLES_CATEGORY = "Particles";
export const RESTART_PARTICLES_LABEL = "Restart";
export const PAUSE_PARTICLES_LABEL = "Pause";
export const PLAY_PARTICLES_LABEL = "Play";
export const STEP_PARTICLES_LABEL = "Step";
export const NO_EMITTER_PLAYS_REASON = "Select an entity with a particle emitter while editing to see its particles";

function emitterProblem({emitterPreview}: EditorWorkspace): string | undefined {
    return emitterPreview.emitters > 0 ? undefined : NO_EMITTER_PLAYS_REASON;
}

export function registerParticleCommands(scope: WorkspaceCommandScope): ParticleCommands {
    const disabledReason = scope.whenOpen(emitterProblem), paused = (): boolean => scope.workspaceOrNone()?.emitterPreview.paused === true;
    return {
        restart: scope.action("particles.restart", PARTICLES_CATEGORY, RESTART_PARTICLES_LABEL, workspace => void workspace.controlEmitterPreview("restart"), {disabledReason}),
        pause: scope.action("particles.pause", PARTICLES_CATEGORY, PAUSE_PARTICLES_LABEL, workspace => void workspace.controlEmitterPreview(paused() ? "play" : "pause"), {
            labelFor: () => paused() ? PLAY_PARTICLES_LABEL : PAUSE_PARTICLES_LABEL,
            disabledReason,
        }),
        step: scope.action("particles.step", PARTICLES_CATEGORY, STEP_PARTICLES_LABEL, workspace => void workspace.controlEmitterPreview("step"), {disabledReason}),
    };
}

import {PresentationSystemGroup} from "@jsengine/engine/core";
import type {System, SystemCtor} from "@jsengine/engine/core";
import {LaunchParameters} from "@jsengine/engine/project";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {GAME_VIEW_PACING_LOG_PREFIX, GAME_VIEW_PACING_PARAMETER, GameViewPacing, gameViewPacingText, sampledFramesOf} from "../../model/gameViewPacing";
import {NO_CLIENT} from "../../model/projectGameView";
import {EditorAppProject} from "./editorAppProject";
import {errorText} from "@jsengine/engine/debugging";

const EDIT_MODE = "edit";
const PLAY_MODE = "play";

export class EditorAppGameViewPacingProbe extends PresentationSystemGroup {
    private _project!: EditorAppProject;
    private _pacingOrNone: GameViewPacing | undefined = undefined;
    private _playPressed = false;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected override onCreate(): void {
        this._project = this.world.resources.getOrCreate(EditorAppProject);
        const sampledFrames = sampledFramesOf(this.world.resources.tryGet(LaunchParameters)?.get(GAME_VIEW_PACING_PARAMETER));
        if (sampledFrames === undefined) this.enabled = false;
        else this._pacingOrNone = new GameViewPacing(sampledFrames);
    }

    override onUpdate(): void {
        const project = this._project, pacing = this._pacingOrNone;
        if (pacing === undefined || pacing.reported || !project.running) return;
        const mode = project.play.mode;
        if (mode === EDIT_MODE && !this._playPressed && project.play.playProblem === undefined) {
            this._playPressed = true;
            project.play.togglePlay().catch(error => project.notice("error", errorText(error)));
            return;
        }
        const frames = project.gameViewOf(NO_CLIENT)?.frames;
        if (mode !== PLAY_MODE || frames === undefined) return;
        const report = pacing.sample({shownFrameNumber: frames.frameNumber, atMs: this.world.platform.now()});
        if (report === undefined) return;
        console.log(GAME_VIEW_PACING_LOG_PREFIX + JSON.stringify(report));
        project.notice("info", gameViewPacingText(report));
    }
}

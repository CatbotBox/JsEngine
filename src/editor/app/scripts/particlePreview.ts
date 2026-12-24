import type {World} from "@jsengine/engine/core";
import {errorText} from "@jsengine/engine/debugging";
import {HostedProject, hostedProjectWorld, HostedProjects, HostedWorldView} from "@jsengine/engine/hostedWorlds";
import {PARTICLE_EFFECT_TYPE_NAME} from "@jsengine/engine/particles";
import {MOST_PREVIEWED_PER_LAYER} from "../../model/previewLimits";
import type {ProjectFileSystem} from "../../project/projectFileSystem";
import {PreviewedEffect} from "../previews/particles/scripts/previewedEffect";
import {NO_TEXT} from "./dialogTree";
import {DraftAssetLoader} from "./draftAssetLoader";

export const PARTICLE_PREVIEW_PROJECT = "previews/particles";

const LOADING_TEXT = "Loading…";
const ONE_PARTICLE = 1;
const HELD_BACK_TEXT = `, the preview shows at most ${MOST_PREVIEWED_PER_LAYER} of a layer`;

function problemText(error: unknown): string {
    return `This effect cannot be shown: ${errorText(error)}`;
}

export class ParticlePreview {
    public readonly hosted: HostedWorldView;
    private readonly _previewed: PreviewedEffect;
    private readonly _stopListening: () => void;
    private _loader: DraftAssetLoader | undefined;
    private _wantedText: string | undefined;
    private _shownText: string | undefined;
    private _problem: string | undefined;

    public constructor(private readonly world: World, projects: HostedProjects, private readonly files: ProjectFileSystem, public readonly path: string) {
        const child = hostedProjectWorld(world);
        this._previewed = child.resources.getOrCreate(PreviewedEffect);
        this.hosted = new HostedWorldView({world: child, backends: projects.backendsOf(PARTICLE_PREVIEW_PROJECT)});
        this._stopListening = files.onChange(({paths}) => {
            if (this._loader?.forgetChanged(paths) === true) this._shownText = undefined;
        });
    }

    public get paused(): boolean {
        return this._previewed.paused;
    }

    public get status(): string {
        const {state, error} = this.hosted, {effect, aliveCount, holdsBack} = this._previewed;
        if (state === "failed") return problemText(error);
        if (this._problem !== undefined) return this._problem;
        if (effect === undefined) return LOADING_TEXT;
        return `${aliveCount} ${aliveCount === ONE_PARTICLE ? "particle" : "particles"}${holdsBack ? HELD_BACK_TEXT : NO_TEXT}`;
    }

    public show(text: string): void {
        this._wantedText = text;
    }

    public restart(): void {
        this._previewed.restarts++;
    }

    public togglePause(): void {
        this._previewed.paused = !this._previewed.paused;
    }

    public step(): void {
        this._previewed.paused = true;
        this._previewed.steps++;
    }

    public update(): void {
        const {hosted} = this;
        if (hosted.state !== "running") return;
        if (hosted.frames.hidden) hosted.rest();
        else if (hosted.resting) hosted.goOn();
        if (this._wantedText === undefined || this._wantedText === this._shownText) return;
        this._shownText = this._wantedText;
        void this.load(this._wantedText);
    }

    public dispose(): void {
        this._stopListening();
    }

    private async load(text: string): Promise<void> {
        const {child} = this.hosted, {registry} = child.resources.get(HostedProject).game;
        this._loader ??= new DraftAssetLoader(this.files, {path: this.path, type: PARTICLE_EFFECT_TYPE_NAME}, registry, this.world.platform.inflate);
        try {
            const effect = await this._loader.load(text);
            if (effect === undefined) return;
            this._previewed.effect = effect as PreviewedEffect["effect"];
            this._previewed.changes++;
            this._problem = undefined;
        } catch (error) {
            this._problem = problemText(error);
        }
    }
}

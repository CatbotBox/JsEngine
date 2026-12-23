import {AudioSource} from "@jsengine/engine/audio";
import type {AudioClip} from "@jsengine/engine/audio";
import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {UiAudioPreviews} from "@jsengine/engine/ui/audio";
import {AudioClipFiles} from "../../model/audioClipFiles";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppSystem} from "./editorAppSystem";

export class EditorAppAudioClips extends Resource {
    private files: AudioClipFiles | undefined;

    public clip(world: World, path: string): AudioClip {
        this.files ??= new AudioClipFiles(() => world.resources.get(EditorAppProject).workspace!.session.files, clip => AudioSource.unloadClip(world, clip));
        return this.files.clip(path);
    }

    public unloadMeasured(world: World): void {
        const playing = world.resources.tryGet(UiAudioPreviews)?.playingClipOrNone;
        for (const clip of this.files?.all() ?? []) {
            const measured = clip.durationSeconds !== undefined || clip.problem !== undefined;
            if (measured && clip !== playing) AudioSource.unloadClip(world, clip);
        }
    }
}

export class EditorAppAudioClipsSystem extends EditorAppSystem {
    protected onCreate(): void {
        this.requireResourceForUpdate(EditorAppAudioClips);
    }

    onUpdate(): void {
        this.world.resources.get(EditorAppAudioClips).unloadMeasured(this.world);
    }
}

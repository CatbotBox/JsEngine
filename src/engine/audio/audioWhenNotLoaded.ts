export enum AudioWhenNotLoaded {
    StartWhenReady,
    Skip,
}

export function audioWhenNotLoadedSchemaMembers(): Readonly<Record<string, AudioWhenNotLoaded>> {
    return {StartWhenReady: AudioWhenNotLoaded.StartWhenReady, Skip: AudioWhenNotLoaded.Skip};
}

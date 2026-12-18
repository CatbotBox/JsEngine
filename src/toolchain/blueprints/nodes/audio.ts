import {AUDIO_CLIP_ASSET_TYPE_NAME} from "../../../engine/audio/audioClip";
import {AUDIO_ONE_SHOT, MUSIC_PLAYER} from "../blueprintEngineNames";
import {ALWAYS_A_SIDE_EFFECT, NO_SETTINGS} from "../blueprintNodeDefinition";
import type {StatementContext, StatementNodeDefinition} from "../blueprintNodeDefinition";
import {dataInput, EXEC_THEN, execInput, execOutput, optionalInput} from "../blueprintPins";

const AUDIO_CATEGORY = "Audio";
const CLIP_PIN = "clip";
const VOLUME_PIN = "volume";
const CLIP_HINT = "clip";
const NO_TRACK = "undefined";
const ARGUMENT_SEPARATOR = ", ";

function musicTrack(context: StatementContext): string {
    return `${context.world}.resources.getOrCreate(${context.value(MUSIC_PLAYER)}).track`;
}

function emitOneShot(context: StatementContext): void {
    const clip = context.local(CLIP_HINT);
    context.line(`const ${clip} = ${context.input(CLIP_PIN).text};`);
    const playArguments = [context.world, clip];
    if (context.isGiven(VOLUME_PIN)) playArguments.push(`{volume: ${context.input(VOLUME_PIN).text}}`);
    context.line(`if (${clip} !== undefined) ${context.value(AUDIO_ONE_SHOT)}.play(${playArguments.join(ARGUMENT_SEPARATOR)});`);
    context.exec(EXEC_THEN);
}

export const PLAY_ONE_SHOT_NODE: StatementNodeDefinition = {
    type: "audio.playOneShot",
    title: "Play Sound",
    category: AUDIO_CATEGORY,
    kind: "statement",
    settings: NO_SETTINGS,
    sideEffect: ALWAYS_A_SIDE_EFFECT,
    pins: () => [execInput(), dataInput(CLIP_PIN, AUDIO_CLIP_ASSET_TYPE_NAME), optionalInput(VOLUME_PIN, "number"), execOutput()],
    emit: emitOneShot,
};

export const PLAY_MUSIC_NODE: StatementNodeDefinition = {
    type: "audio.playMusic",
    title: "Play Music",
    category: AUDIO_CATEGORY,
    kind: "statement",
    settings: NO_SETTINGS,
    sideEffect: ALWAYS_A_SIDE_EFFECT,
    pins: () => [execInput(), dataInput(CLIP_PIN, AUDIO_CLIP_ASSET_TYPE_NAME), execOutput()],
    emit: context => {
        context.line(`${musicTrack(context)} = ${context.input(CLIP_PIN).text};`);
        context.exec(EXEC_THEN);
    },
};

export const STOP_MUSIC_NODE: StatementNodeDefinition = {
    type: "audio.stopMusic",
    title: "Stop Music",
    category: AUDIO_CATEGORY,
    kind: "statement",
    settings: NO_SETTINGS,
    sideEffect: ALWAYS_A_SIDE_EFFECT,
    pins: () => [execInput(), execOutput()],
    emit: context => {
        context.line(`${musicTrack(context)} = ${NO_TRACK};`);
        context.exec(EXEC_THEN);
    },
};

export const AUDIO_NODES: readonly StatementNodeDefinition[] = [PLAY_ONE_SHOT_NODE, PLAY_MUSIC_NODE, STOP_MUSIC_NODE];

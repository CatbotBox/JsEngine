import {AUDIO_CHANNEL_NAME, AUDIO_REPLY_OPCODES} from "@jsengine/engine/audio";
import type {System, SystemCtor, World} from "@jsengine/engine/core";
import {HostCommands} from "@jsengine/engine/hostCommands";
import type {HostCommandPlayer} from "@jsengine/engine/hostCommands";
import {UI_AUDIO_PREVIEW_SYSTEMS} from "@jsengine/engine/ui/audio";
import {EditorAppAudioClipsSystem} from "./audioClips";

export const AUDIO_PREVIEW_TEST_SYSTEMS: readonly SystemCtor<System>[] = [...UI_AUDIO_PREVIEW_SYSTEMS, EditorAppAudioClipsSystem];

const CLIP_FIELD = 0;

interface PlayedCommand {
    readonly channel: string;
    readonly opcode: number;
    readonly fields: readonly number[];
}

export interface RecordingPlayer extends HostCommandPlayer {
    readonly played: readonly PlayedCommand[];
}

export class AudioTestPlayer {
    private readonly commands: HostCommands;

    public constructor(world: World, private readonly player: RecordingPlayer) {
        this.commands = world.resources.getOrCreate(HostCommands);
        this.commands.player = player;
    }

    public opcodes(): number[] {
        return this.player.played.filter(({channel}) => channel === AUDIO_CHANNEL_NAME).map(({opcode}) => opcode);
    }

    public countOf(opcode: number): number {
        return this.opcodes().filter(played => played === opcode).length;
    }

    public lastClipOf(opcode: number): number {
        const played = this.player.played.filter(command => command.opcode === opcode).at(-1);
        if (played === undefined) throw new Error(`no audio command ${opcode} was played`);
        return played.fields[CLIP_FIELD];
    }

    public decoded(clip: number, durationSeconds: number): void {
        this.reply(AUDIO_REPLY_OPCODES.clipDecoded, [clip, durationSeconds]);
    }

    public failed(clip: number, problem: string): void {
        this.reply(AUDIO_REPLY_OPCODES.clipFailed, [clip], problem);
    }

    private reply(opcode: number, fields: readonly number[], textOrNone?: string): void {
        this.commands.receive({channel: AUDIO_CHANNEL_NAME, opcode, fields, ...(textOrNone === undefined ? {} : {textOrNone})});
    }
}

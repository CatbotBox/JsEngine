import {describe, expect, test} from "../testing/harness";
import {MemoryHostCommandPlayer} from "../testing/memoryHostCommandPlayer";
import {HostCommandReader} from "../hostCommands/hostCommandReader";
import {HostCommands} from "../hostCommands/hostCommands";
import {AUDIO_CHANNEL_NAME, AUDIO_OPCODES, SET_VOICE_GAIN_FIELDS, SET_VOICE_RATE_FIELDS} from "./audioCommands";
import {readAudioCommand} from "./audioCommandDecoding";
import type {AudioCommand} from "./audioCommandDecoding";
import {HALF} from "../math/units";

const VOICE = 3;
const DOUBLE_RATE = 2;
const UNKNOWN_OPCODE = 99;

function decoded(record: (commands: HostCommands, channel: number) => void): AudioCommand[] {
    const commands = new HostCommands(), player = new MemoryHostCommandPlayer(), reader = new HostCommandReader();
    commands.player = player;
    record(commands, commands.channel(AUDIO_CHANNEL_NAME));
    commands.playBack();
    const read: AudioCommand[] = [];
    reader.reset(player.batches[0]);
    while (reader.next()) read.push(readAudioCommand(reader));
    return read;
}

describe("readAudioCommand", () => {
    test("decodes voice gain and rate commands by their field indices", () => {
        expect([SET_VOICE_GAIN_FIELDS, SET_VOICE_RATE_FIELDS]).toEqual([{voice: 0, gain: 1}, {voice: 0, rate: 1}]);
        expect(decoded((commands, channel) => {
            commands.beginRecord(channel, AUDIO_OPCODES.setVoiceGain);
            commands.pushField(VOICE);
            commands.pushField(HALF);
            commands.beginRecord(channel, AUDIO_OPCODES.setVoiceRate);
            commands.pushField(VOICE);
            commands.pushField(DOUBLE_RATE);
        })).toEqual([{kind: "setVoiceGain", voice: VOICE, gain: HALF}, {kind: "setVoiceRate", voice: VOICE, rate: DOUBLE_RATE}]);
    });

    test("an unknown opcode throws naming it", () => {
        expect(() => decoded((commands, channel) => commands.beginRecord(channel, UNKNOWN_OPCODE))).toThrow(`${UNKNOWN_OPCODE} is not an audio opcode`);
    });
});

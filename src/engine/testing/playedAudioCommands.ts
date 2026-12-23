import {readAudioCommand} from "../audio/audioCommandDecoding";
import {AUDIO_CHANNEL_NAME} from "../audio/audioCommands";
import {HostCommandReader} from "../hostCommands/hostCommandReader";
import type {MemoryHostCommandPlayer} from "./memoryHostCommandPlayer";

export function takePlayedAudioCommands(player: MemoryHostCommandPlayer): unknown[] {
    const reader = new HostCommandReader(), commands: unknown[] = [];
    for (const batch of player.batches) {
        reader.reset(batch);
        while (reader.next()) {
            if (reader.channel !== AUDIO_CHANNEL_NAME) continue;
            const command = readAudioCommand(reader);
            commands.push(command.kind === "loadClip" ? {kind: command.kind, clip: command.clip, bytes: [...new Uint8Array(command.bytes)]} : command);
        }
    }
    player.clear();
    return commands;
}

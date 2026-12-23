import {describe, expect, test} from "../testing/harness";
import {MemoryHostCommandPlayer} from "../testing/memoryHostCommandPlayer";
import {HostCommands} from "./hostCommands";
import type {HostCommandReply} from "./hostCommandReply";
import {HOST_COMMAND_SCOPE_OPCODES, hostedChannelOf, hostedScopeOrNone, isWithinScope} from "./hostCommandScopeNames";

const AUDIO = "audio";
const PLAY = 2;
const VOICE = 7;
const ENDED = 3;

function commandsPlayedBy(player: MemoryHostCommandPlayer | HostCommands["player"]): HostCommands {
    const commands = new HostCommands();
    commands.player = player;
    return commands;
}

function record(commands: HostCommands): void {
    commands.beginRecord(commands.channel(AUDIO), PLAY);
    commands.pushField(VOICE);
    commands.playBack();
}

describe("HostCommandScope", () => {
    test("plays another world's commands on the host's player under its own channel name, until it is closed", () => {
        const player = new MemoryHostCommandPlayer(), host = commandsPlayedBy(player);
        const first = host.openScope(), second = host.openScope();
        record(commandsPlayedBy(first));
        record(commandsPlayedBy(second));
        first.close();
        first.close();
        record(commandsPlayedBy(first));
        const played = player.played.map(({channel, opcode, fields}) => ({channel: hostedChannelOf(channel), scope: hostedScopeOrNone(channel), opcode, fields}));
        expect(played).toEqual([
            {channel: AUDIO, scope: first.name, opcode: PLAY, fields: [VOICE]},
            {channel: AUDIO, scope: second.name, opcode: PLAY, fields: [VOICE]},
            {channel: "scopes", scope: first.name, opcode: HOST_COMMAND_SCOPE_OPCODES.close, fields: []},
        ]);
    });

    test("the host's replies reach the world whose command they answer, also through a world that is hosted itself", () => {
        const player = new MemoryHostCommandPlayer(), host = commandsPlayedBy(player);
        const hosted = commandsPlayedBy(host.openScope()), received: string[] = [];
        (hosted.player as ReturnType<HostCommands["openScope"]>).onReply(reply => hosted.receive(reply));
        const nested = hosted.openScope(), note = (who: string) => (reply: HostCommandReply): number => received.push(`${who} ${reply.channel} ${reply.fields.join()}`);
        nested.onReply(note("nested"));
        hosted.onReply(AUDIO, note("hosted"));
        const stop = host.onReply(AUDIO, note("host"));
        record(host);
        record(hosted);
        record(commandsPlayedBy(nested));
        for (const {channel, fields} of player.played) host.receive({channel, opcode: ENDED, fields});
        stop();
        host.receive({channel: AUDIO, opcode: ENDED, fields: [VOICE]});
        expect(received).toEqual([`host ${AUDIO} ${VOICE}`, `hosted ${AUDIO} ${VOICE}`, `nested ${AUDIO} ${VOICE}`]);
    });

    test("a scope opened inside a closed scope closes with it", () => {
        expect([isWithinScope("3", "3"), isWithinScope("1#3", "3"), isWithinScope("13", "3"), isWithinScope("3#1", "3")]).toEqual([true, true, false, false]);
    });
});

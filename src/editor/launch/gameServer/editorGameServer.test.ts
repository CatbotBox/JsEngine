import {describe, expect, test} from "../../../engine/testing/harness";
import {nextTask} from "../../../engine/testing/promises";
import {LocalGameServer, LocalGameServerState} from "../../../engine/network/localGameServer";
import {WEB_PAGE_CANNOT_HOST} from "../../../hosts/web/pageLocalGameServer";
import {hostedGameMessage} from "../../model/hostedGameMessages";
import type {HostedGameMessage, HostingAnswer} from "../../model/hostedGameMessages";
import {EditorGameServerLauncher} from "./editorGameServer";

const PORT = 7790;
const LAN_ADDRESSES = ["192.168.1.20"];
const FIRST_LAUNCH = 1;
const SECOND_LAUNCH = 2;

class Rig {
    public readonly asked: HostedGameMessage[] = [];
    public readonly local: LocalGameServer;
    private listener: (event: {readonly data: unknown}) => void = () => undefined;

    public constructor() {
        this.local = new LocalGameServer(new EditorGameServerLauncher({postMessage: message => this.asked.push(message as HostedGameMessage), addEventListener: (_type, listener) => this.listener = listener}), PORT);
    }

    public async answers(answer: HostingAnswer): Promise<void> {
        this.listener({data: hostedGameMessage(answer)});
        await nextTask();
    }
}

async function ownersRig(): Promise<Rig> {
    const rig = new Rig();
    expect(rig.asked.splice(0)).toEqual([hostedGameMessage({kind: "askCanHost"})]);
    await rig.answers({kind: "canHost"});
    return rig;
}

describe("hosting from a game in the editor's Play", () => {
    test("is as impossible as on a web page until the editor says it can", async () => {
        const rig = new Rig();
        expect(rig.local.unavailableReason).toBe(WEB_PAGE_CANNOT_HOST);
        rig.local.start();
        expect([rig.local.state, rig.local.failure, rig.asked.length]).toEqual([LocalGameServerState.Failed, WEB_PAGE_CANNOT_HOST, 1]);
        await rig.answers({kind: "canHost"});
        expect(rig.local.unavailableReason).toBe(undefined);
    });

    test("asks the editor to start on the game's port and to stop", async () => {
        const rig = await ownersRig();
        rig.local.start();
        await rig.answers({kind: "started", launch: FIRST_LAUNCH, address: {port: PORT, lanAddresses: LAN_ADDRESSES}});
        expect([rig.local.state, rig.local.port, rig.local.lanAddresses]).toEqual([LocalGameServerState.Running, PORT, LAN_ADDRESSES]);
        rig.local.stop();
        expect(rig.asked).toEqual([hostedGameMessage({kind: "start", launch: FIRST_LAUNCH, port: PORT}), hostedGameMessage({kind: "stop", launch: FIRST_LAUNCH})]);
    });

    test("shows the reason a start failed, and an answer to an earlier start changes nothing", async () => {
        const rig = await ownersRig();
        rig.local.start();
        await rig.answers({kind: "failed", launch: FIRST_LAUNCH, reason: "port 7790 is already in use"});
        expect([rig.local.state, rig.local.failure]).toEqual([LocalGameServerState.Failed, "port 7790 is already in use"]);
        rig.local.start();
        await rig.answers({kind: "failed", launch: FIRST_LAUNCH, reason: "late"});
        expect(rig.local.state).toBe(LocalGameServerState.Starting);
        await rig.answers({kind: "started", launch: SECOND_LAUNCH, address: {port: PORT, lanAddresses: LAN_ADDRESSES}});
        expect(rig.local.state).toBe(LocalGameServerState.Running);
    });

    test("stops a server that starts after the game gave up on it", async () => {
        const rig = await ownersRig();
        rig.local.start();
        rig.local.stop();
        await rig.answers({kind: "started", launch: FIRST_LAUNCH, address: {port: PORT, lanAddresses: LAN_ADDRESSES}});
        expect([rig.local.state, rig.asked.at(-1)]).toEqual([LocalGameServerState.Stopped, hostedGameMessage({kind: "stop", launch: FIRST_LAUNCH})]);
    });
});

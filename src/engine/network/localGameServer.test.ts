import {describe, expect, test} from "../testing/harness";
import {LocalGameServer, LocalGameServerState, NO_LOCAL_SERVER_PORT} from "./localGameServer";
import type {LocalGameServerLauncher, RunningLocalGameServer} from "./localGameServerLauncher";

const DEFAULT_PORT = 7777;
const CHOSEN_PORT = 9000;
const BOUND_PORT = 51234;
const LAN_ADDRESSES: readonly string[] = ["192.168.1.20", "10.0.0.5"];
const PORT_IN_USE = "port 7777 is already in use";
const NEEDS_BUN = "hosting needs bun";

class ScriptedLaunch {
    public resolve: (server: RunningLocalGameServer) => void = () => undefined;
    public reject: (error: unknown) => void = () => undefined;
}

class ScriptedLauncher implements LocalGameServerLauncher {
    public readonly launches: ScriptedLaunch[] = [];
    public readonly requestedPorts: number[] = [];

    public constructor(public readonly unavailableReason: string | undefined = undefined) {
    }

    public launch(port: number): Promise<RunningLocalGameServer> {
        this.requestedPorts.push(port);
        const launch = new ScriptedLaunch();
        this.launches.push(launch);
        return new Promise((resolve, reject) => {
            launch.resolve = resolve;
            launch.reject = reject;
        });
    }

    public lanAddresses(): readonly string[] {
        return LAN_ADDRESSES;
    }
}

class StoppableServer implements RunningLocalGameServer {
    public stops = 0;

    public constructor(public readonly port: number) {
    }

    public stop(): void {
        this.stops++;
    }
}

function settled(): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, 0));
}

describe("LocalGameServer", () => {
    test("starts on the default port, runs on the port the launcher bound with the LAN addresses, and stop stops it", async () => {
        const launcher = new ScriptedLauncher();
        const local = new LocalGameServer(launcher, DEFAULT_PORT);
        expect([local.state, local.port, local.unavailableReason]).toEqual([LocalGameServerState.Stopped, NO_LOCAL_SERVER_PORT, undefined]);
        local.start();
        expect([local.state, launcher.requestedPorts]).toEqual([LocalGameServerState.Starting, [DEFAULT_PORT]]);
        const server = new StoppableServer(BOUND_PORT);
        launcher.launches[0].resolve(server);
        await settled();
        expect([local.state, local.port, local.lanAddresses]).toEqual([LocalGameServerState.Running, BOUND_PORT, LAN_ADDRESSES]);
        local.stop();
        expect([local.state, local.port, local.lanAddresses, server.stops]).toEqual([LocalGameServerState.Stopped, NO_LOCAL_SERVER_PORT, [], 1]);
    });

    test("a failed launch reports its error and can be started again on another port", async () => {
        const launcher = new ScriptedLauncher();
        const local = new LocalGameServer(launcher, DEFAULT_PORT);
        local.start();
        launcher.launches[0].reject(new Error(PORT_IN_USE));
        await settled();
        expect([local.state, local.failure]).toEqual([LocalGameServerState.Failed, PORT_IN_USE]);
        local.start(CHOSEN_PORT);
        expect([local.state, local.failure, launcher.requestedPorts]).toEqual([LocalGameServerState.Starting, "", [DEFAULT_PORT, CHOSEN_PORT]]);
    });

    test("stopping while it starts stops the server the launch brings up later, and keeps it stopped", async () => {
        const launcher = new ScriptedLauncher();
        const local = new LocalGameServer(launcher, DEFAULT_PORT);
        local.start();
        local.stop();
        const late = new StoppableServer(BOUND_PORT);
        launcher.launches[0].resolve(late);
        await settled();
        expect([local.state, local.port, late.stops]).toEqual([LocalGameServerState.Stopped, NO_LOCAL_SERVER_PORT, 1]);
    });

    test("a launch failing after a stop leaves it stopped", async () => {
        const launcher = new ScriptedLauncher();
        const local = new LocalGameServer(launcher, DEFAULT_PORT);
        local.start();
        local.stop();
        launcher.launches[0].reject(new Error(PORT_IN_USE));
        await settled();
        expect([local.state, local.failure]).toEqual([LocalGameServerState.Stopped, ""]);
    });

    test("an unavailable launcher fails at once with its reason and launches nothing", () => {
        const launcher = new ScriptedLauncher(NEEDS_BUN);
        const local = new LocalGameServer(launcher, DEFAULT_PORT);
        expect(local.unavailableReason).toBe(NEEDS_BUN);
        local.start();
        expect([local.state, local.failure, launcher.launches.length]).toEqual([LocalGameServerState.Failed, NEEDS_BUN, 0]);
    });

    test("starting while it starts or runs throws", async () => {
        const launcher = new ScriptedLauncher();
        const local = new LocalGameServer(launcher, DEFAULT_PORT);
        local.start();
        expect(() => local.start()).toThrow("the server is starting");
        launcher.launches[0].resolve(new StoppableServer(BOUND_PORT));
        await settled();
        expect(() => local.start()).toThrow("the server is running");
    });
});

export interface RunningLocalGameServer {
    readonly port: number;
    stop(): void;
}

export interface LocalGameServerLauncher {
    readonly unavailableReason: string | undefined;
    launch(port: number): Promise<RunningLocalGameServer>;
    lanAddresses(): readonly string[];
}

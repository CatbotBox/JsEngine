export interface GameServerFiles {
    readonly script: string;
    readonly dataDirectory: string;
}

const SCRIPT_FLAG = "game-server";
const DATA_FLAG = "game-data";

export function gameServerFlags({script, dataDirectory}: GameServerFiles): string[] {
    return [`--${SCRIPT_FLAG}=${script}`, `--${DATA_FLAG}=${dataDirectory}`];
}

export function gameServerOfFlags(valueOf: (name: string) => string | undefined): GameServerFiles | undefined {
    const script = valueOf(SCRIPT_FLAG), dataDirectory = valueOf(DATA_FLAG);
    return script === undefined || dataDirectory === undefined ? undefined : {script, dataDirectory};
}

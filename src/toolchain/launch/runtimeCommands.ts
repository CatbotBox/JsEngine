const NODE_COMMAND: readonly string[] = ["node", "-r", "ts-node/register/transpile-only"];
const BUN_START_FIX = "check that bun can start";
const NODE_START_FIX = "install node >= 22 or drop --node";

export const GameRuntime = {
    Bun: "bun",
    Node: "node",
} as const;

export type GameRuntime = typeof GameRuntime[keyof typeof GameRuntime];

export function runtimeCommandOf(runtime: GameRuntime): readonly string[] {
    return runtime === GameRuntime.Node ? NODE_COMMAND : [process.execPath];
}

export function startFixOf(runtime: GameRuntime): string {
    return runtime === GameRuntime.Node ? NODE_START_FIX : BUN_START_FIX;
}

const KERNEL_LEAVES_BUSY_CHILDREN = process.platform === "darwin";
const KILL_SIGNAL = "SIGKILL";
const KILL_AT_END_OF_INPUT = `trap "" HUP INT TERM; read -r line; kill -KILL "$0"`;
const NO_ENVIRONMENT = {};

function startedGuardOf(processId: number): Bun.Subprocess<"pipe", "ignore", "ignore"> {
    try {
        return Bun.spawn(["/bin/sh", "-c", KILL_AT_END_OF_INPUT, String(processId)], {env: NO_ENVIRONMENT, stdio: ["pipe", "ignore", "ignore"]});
    } catch (error) {
        process.kill(processId, KILL_SIGNAL);
        throw error;
    }
}

export function killWithThisProcess(processId: number, ended: Promise<unknown>): void {
    if (!KERNEL_LEAVES_BUSY_CHILDREN) return;
    const guard = startedGuardOf(processId);
    guard.unref();
    void ended.then(() => guard.kill(KILL_SIGNAL));
}

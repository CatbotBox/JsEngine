const NEXT_TASK_DELAY_MS = 0;
const WAIT_LIMIT_MS = 2000;
const WAIT_POLL_MS = 1;

export function nextTask(): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, NEXT_TASK_DELAY_MS));
}

export async function failureOf(promise: Promise<unknown>): Promise<string> {
    try {
        await promise;
    } catch (error) {
        return error instanceof Error ? error.message : String(error);
    }
    return "(no error)";
}

export async function rejectionOf(promise: Promise<unknown>): Promise<Error> {
    try {
        await promise;
    } catch (error) {
        return error as Error;
    }
    throw new Error("expected the promise to reject");
}

export async function waitUntil(condition: () => boolean): Promise<boolean> {
    const deadline = performance.now() + WAIT_LIMIT_MS;
    while (!condition()) {
        if (performance.now() > deadline) return false;
        await new Promise(resolve => setTimeout(resolve, WAIT_POLL_MS));
    }
    return true;
}

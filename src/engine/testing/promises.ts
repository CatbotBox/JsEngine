const NEXT_TASK_DELAY_MS = 0;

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

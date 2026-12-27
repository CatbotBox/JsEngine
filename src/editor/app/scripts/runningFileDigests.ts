const NEXT_TASK_DELAY_MS = 0;

const running = new Set<Promise<void>>();
const subtle = globalThis.crypto.subtle;
const digest = subtle.digest.bind(subtle);

function ignore(): void {
}

subtle.digest = (algorithm: AlgorithmIdentifier, bytes: BufferSource): Promise<ArrayBuffer> => {
    const result = digest(algorithm, bytes);
    const ended = result.then(ignore, ignore);
    running.add(ended);
    void ended.then(() => running.delete(ended));
    return result;
};

export async function fileDigestsDone(): Promise<void> {
    do {
        await Promise.all(running);
        await new Promise(done => setTimeout(done, NEXT_TASK_DELAY_MS));
    } while (running.size > 0);
}

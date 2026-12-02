interface NodeTtyReadStream {
    readonly isTTY?: boolean;
    setRawMode(raw: boolean): void;
    setEncoding(encoding: "utf8"): void;
    resume(): void;
    pause(): void;
    on(event: "data", listener: (chunk: string) => void): void;
    removeListener(event: "data", listener: (chunk: string) => void): void;
}

interface NodeTtyWriteStream {
    readonly isTTY?: boolean;
    readonly columns: number;
    readonly rows: number;
    write(chunk: string): unknown;
    on(event: "resize", listener: () => void): void;
    removeListener(event: "resize", listener: () => void): void;
    _refreshSize?(): void;
}

interface NodeStdio {
    readonly stdin: NodeTtyReadStream;
    readonly stdout: NodeTtyWriteStream;
    readonly stderr: NodeTtyWriteStream;
    readonly env: Readonly<Record<string, string | undefined>>;
}

export function nodeStdio(): NodeStdio {
    return process as unknown as NodeStdio;
}

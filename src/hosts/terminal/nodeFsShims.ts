export interface NodeFs {
    readFileSync(path: string): Uint8Array;
    readFileSync(path: string, encoding: "utf8"): string;
    existsSync(path: string): boolean;
    statSync(path: string): {readonly size: number, readonly mtimeMs: number};
    writeFileSync(path: string, bytes: Uint8Array): void;
    mkdirSync(path: string, options: {recursive: true}): unknown;
}

export interface NodePath {
    dirname(path: string): string;
}

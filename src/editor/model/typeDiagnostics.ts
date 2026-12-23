const TYPE_DIAGNOSTICS_TITLE = "The game code has type errors";

export function typeDiagnosticsStatusText(lines: readonly string[]): string {
    return `${TYPE_DIAGNOSTICS_TITLE} (${lines.length}, the game still runs): ${lines[0]}`;
}

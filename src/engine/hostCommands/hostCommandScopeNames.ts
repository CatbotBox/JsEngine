const SCOPE_SEPARATOR = "#";
const NOT_FOUND = -1;

export const HOST_COMMAND_SCOPES_CHANNEL_NAME = "scopes";
export const HOST_COMMAND_SCOPE_OPCODES = {close: 1} as const;

export function scopedChannelName(channel: string, scope: string): string {
    return `${channel}${SCOPE_SEPARATOR}${scope}`;
}

export function hostedChannelOf(name: string): string {
    const at = name.indexOf(SCOPE_SEPARATOR);
    return at === NOT_FOUND ? name : name.slice(0, at);
}

export function hostedScopeOrNone(name: string): string | undefined {
    const at = name.indexOf(SCOPE_SEPARATOR);
    return at === NOT_FOUND ? undefined : name.slice(at + SCOPE_SEPARATOR.length);
}

export function outermostScopeOrNone(name: string): string | undefined {
    const at = name.lastIndexOf(SCOPE_SEPARATOR);
    return at === NOT_FOUND ? undefined : name.slice(at + SCOPE_SEPARATOR.length);
}

export function withoutOutermostScope(name: string): string {
    const at = name.lastIndexOf(SCOPE_SEPARATOR);
    return at === NOT_FOUND ? name : name.slice(0, at);
}

export function isWithinScope(scope: string, closedScope: string): boolean {
    return scope === closedScope || scope.endsWith(`${SCOPE_SEPARATOR}${closedScope}`);
}

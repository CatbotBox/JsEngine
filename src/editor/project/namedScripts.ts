import {base64Of} from "./base64";

const NAMED_SCRIPT_ADDRESS = /data:text\/javascript;name=([^;,]+);base64,[A-Za-z0-9+/=]*/g;

export function scriptAddress(script: string): string {
    return `data:text/javascript;base64,${base64Of(script)}`;
}

export function namedScriptAddress(script: string, name: string): string {
    return `data:text/javascript;name=${encodeURIComponent(name)};base64,${base64Of(script)}`;
}

export function withScriptNames(stack: string): string {
    return stack.replace(NAMED_SCRIPT_ADDRESS, (_, name: string) => decodeURIComponent(name));
}

import {usageError} from "../cliArguments";

export const PUBLIC_ADDRESS_VARIABLE = "JSENGINE_PUBLIC_ADDRESS";

const ENTRY_SEPARATOR = ",";
const WEB_SCHEMES: readonly string[] = ["https:", "http:"];
const NO_ADDRESSES: readonly string[] = [];

function originIn(written: string, source: string): string {
    const url = URL.canParse(written) ? new URL(written) : undefined;
    if (url === undefined || !WEB_SCHEMES.includes(url.protocol) || url.href !== `${url.origin}/`) throw usageError(`${source} needs the address visitors open, e.g. https://games.example or https://games.example:8443; got "${written}"`);
    return url.origin;
}

export function publicAddressesIn(text: string, source: string): readonly string[] {
    return [...new Set(text.split(ENTRY_SEPARATOR).map(entry => originIn(entry.trim(), source)))];
}

export function configuredPublicAddresses(optionOrNone?: string, optionName: string = PUBLIC_ADDRESS_VARIABLE): readonly string[] {
    if (optionOrNone !== undefined) return publicAddressesIn(optionOrNone, optionName);
    const variable = process.env[PUBLIC_ADDRESS_VARIABLE];
    return variable === undefined || variable.trim() === "" ? NO_ADDRESSES : publicAddressesIn(variable, PUBLIC_ADDRESS_VARIABLE);
}

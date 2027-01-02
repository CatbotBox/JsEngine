import {parseOptions, usageError} from "../cliArguments";
import {editorAppFolder} from "../projectSites";
import {ServedReach, serveSite, SiteOffer} from "../serve/devServer";
import {configuredPublicAddresses} from "../serve/publicAddresses";
import {KEEP_RUNNING, requireScope} from "./command";
import type {CommandResult} from "./command";
import {ONLINE_DATA_OPTION, onlineDataFolderOf} from "./onlineData";

const PROD_OPTION = "prod";
const LAN_OPTION = "lan";
const ONLINE_OPTION = "online";
const NO_ONLINE_OPTION = "no-online";

const ONLY_EDITOR_OPTION = "only-editor";
const PUBLIC_ADDRESS_OPTION = "public-address";
const PORT_OPTION = "port";
const MAX_PORT = 65535;

const OPTIONS = {
    [PROD_OPTION]: {kind: "flag"},
    [LAN_OPTION]: {kind: "flag"},
    [ONLINE_OPTION]: {kind: "flag"},
    [NO_ONLINE_OPTION]: {kind: "flag"},
    [ONLINE_DATA_OPTION]: {kind: "value"},
    [ONLY_EDITOR_OPTION]: {kind: "flag"},
    [PUBLIC_ADDRESS_OPTION]: {kind: "value"},
    [PORT_OPTION]: {kind: "value"},
    "no-build": {kind: "flag"},
    "no-coi": {kind: "flag"},
} as const;

function portIn(text: string | undefined): number | undefined {
    if (text === undefined) return undefined;
    const port = Number(text);
    if (!/^\d+$/.test(text) || port > MAX_PORT) throw usageError(`--${PORT_OPTION} needs a port number, e.g. --${PORT_OPTION} 8094; got "${text}"`);
    return port;
}

export async function serveCommand(args: readonly string[]): Promise<CommandResult> {
    const options = parseOptions("serve", args, OPTIONS);
    const prod = options.flag(PROD_OPTION);
    requireScope(options, [LAN_OPTION, NO_ONLINE_OPTION, ONLY_EDITOR_OPTION, PUBLIC_ADDRESS_OPTION], prod, `--${PROD_OPTION}`);
    requireScope(options, [ONLINE_OPTION], !prod, `the dev server (--${PROD_OPTION} has online scores anyway)`);
    const onlyEditor = options.flag(ONLY_EDITOR_OPTION);
    requireScope(options, [NO_ONLINE_OPTION], !onlyEditor, `a server with games (--${ONLY_EDITOR_OPTION} never has online scores)`);
    const isOnline = prod ? !onlyEditor && !options.flag(NO_ONLINE_OPTION) : options.flag(ONLINE_OPTION);
    requireScope(options, [ONLINE_DATA_OPTION], isOnline, `a server with online scores (--${PROD_OPTION} without --${NO_ONLINE_OPTION}, or --${ONLINE_OPTION})`);
    const online = isOnline ? {dataFolder: onlineDataFolderOf(options)} : undefined;
    const reach = options.flag(LAN_OPTION) ? ServedReach.LocalNetwork : ServedReach.ThisComputer;
    await serveSite({
        prod,
        build: !options.flag("no-build"),
        isolated: !options.flag("no-coi"),
        reach,
        online,
        port: portIn(options.value(PORT_OPTION)),
        publicAddresses: prod ? configuredPublicAddresses(options.value(PUBLIC_ADDRESS_OPTION), `--${PUBLIC_ADDRESS_OPTION}`) : undefined,
        ...onlyEditor ? {project: editorAppFolder(), offer: SiteOffer.OnlyTheEditor} : {},
    });
    return KEEP_RUNNING;
}

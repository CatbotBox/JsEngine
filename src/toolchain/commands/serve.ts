import {parseOptions} from "../cliArguments";
import {ServedReach, serveSite} from "../serve/devServer";
import {KEEP_RUNNING, requireScope} from "./command";
import type {CommandResult} from "./command";
import {ONLINE_DATA_OPTION, onlineDataFolderOf} from "./onlineData";

const PROD_OPTION = "prod";
const LAN_OPTION = "lan";
const ONLINE_OPTION = "online";
const NO_ONLINE_OPTION = "no-online";

const OPTIONS = {
    [PROD_OPTION]: {kind: "flag"},
    [LAN_OPTION]: {kind: "flag"},
    [ONLINE_OPTION]: {kind: "flag"},
    [NO_ONLINE_OPTION]: {kind: "flag"},
    [ONLINE_DATA_OPTION]: {kind: "value"},
    "no-build": {kind: "flag"},
    "no-coi": {kind: "flag"},
} as const;

export async function serveCommand(args: readonly string[]): Promise<CommandResult> {
    const options = parseOptions("serve", args, OPTIONS);
    const prod = options.flag(PROD_OPTION);
    requireScope(options, [LAN_OPTION, NO_ONLINE_OPTION], prod, `--${PROD_OPTION}`);
    requireScope(options, [ONLINE_OPTION], !prod, `the dev server (--${PROD_OPTION} has online scores anyway)`);
    const isOnline = prod ? !options.flag(NO_ONLINE_OPTION) : options.flag(ONLINE_OPTION);
    requireScope(options, [ONLINE_DATA_OPTION], isOnline, `a server with online scores (--${PROD_OPTION} without --${NO_ONLINE_OPTION}, or --${ONLINE_OPTION})`);
    const online = isOnline ? {dataFolder: onlineDataFolderOf(options)} : undefined;
    const reach = options.flag(LAN_OPTION) ? ServedReach.LocalNetwork : ServedReach.ThisComputer;
    await serveSite({prod, build: !options.flag("no-build"), isolated: !options.flag("no-coi"), reach, online});
    return KEEP_RUNNING;
}

import {parseOptions} from "../cliArguments";
import {ServedReach, serveSite} from "../serve/devServer";
import {KEEP_RUNNING, requireScope} from "./command";
import type {CommandResult} from "./command";

const PROD_OPTION = "prod";
const LAN_OPTION = "lan";

const OPTIONS = {
    [PROD_OPTION]: {kind: "flag"},
    [LAN_OPTION]: {kind: "flag"},
    "no-build": {kind: "flag"},
    "no-coi": {kind: "flag"},
} as const;

export async function serveCommand(args: readonly string[]): Promise<CommandResult> {
    const options = parseOptions("serve", args, OPTIONS);
    const prod = options.flag(PROD_OPTION);
    requireScope(options, [LAN_OPTION], prod, `--${PROD_OPTION}`);
    const reach = options.flag(LAN_OPTION) ? ServedReach.LocalNetwork : ServedReach.ThisComputer;
    await serveSite({prod, build: !options.flag("no-build"), isolated: !options.flag("no-coi"), reach});
    return KEEP_RUNNING;
}

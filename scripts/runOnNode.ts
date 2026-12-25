import {spawn} from "child_process";
import {resolve} from "path";
import {nodeCommandFor} from "../tests/support/childServers";
import {inTemporaryFolder} from "../tests/support/temporaryFolder";

const BUNDLE_FOLDER_PREFIX = "jsengine-on-node-";
const FIRST_ARGUMENT = 2;
const FAILED_EXIT_CODE = 1;

async function main(): Promise<void> {
    const [script, ...args] = process.argv.slice(FIRST_ARGUMENT);
    process.exitCode = await inTemporaryFolder(BUNDLE_FOLDER_PREFIX, folder => new Promise<number>((settle, fail) => {
        const [node, ...nodeArguments] = nodeCommandFor(resolve(script), folder);
        spawn(node, [...nodeArguments, ...args], {stdio: "inherit"}).on("error", fail).on("close", exitCode => settle(exitCode ?? FAILED_EXIT_CODE));
    }));
}

void main();

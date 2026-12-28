import {HostedServerReach, isHostedGameServerReport} from "../../src/hosts/server";

const FIRST_ARGUMENT = 2;
const ANY_FREE_PORT = 0;
const NO_ENVIRONMENT = {};

const [script, directory] = process.argv.slice(FIRST_ARGUMENT);

const server = Bun.spawn([process.execPath, script], {
    env: NO_ENVIRONMENT,
    stdio: ["ignore", "ignore", "inherit"],
    ipc: report => {
        if (isHostedGameServerReport(report) && report.kind === "listening") console.log(`process ${server.pid} listens on port ${report.port}`);
        else console.error(`the server did not start: ${JSON.stringify(report)}`);
    },
});
server.send({kind: "start", port: ANY_FREE_PORT, directory, reach: HostedServerReach.ThisComputer});

import {HOSTILE_MESSAGE} from "./hostileProject";
import {ASK_IN_SERVER, SERVER_SCRIPT} from "./serverQuestions";

const APP_WORKER_SCRIPT = /\/app-\w+\.worker\.js$/;
const APP_WORKER_ADDRESS = "/(?:^|\\/)app-\\w+\\.worker\\.js/";
const PORT_MESSAGE = "jsengine-test-port";
const SERVER_READY = "server ready";

export const FOLLOW_WORKERS = `{
    const answers = new Map();
    let port, lastQuestion = 0;
    globalThis.testServer = {
        ready: false,
        ask: (question, deadlineMs) => new Promise(done => {
            const id = ++lastQuestion;
            answers.set(id, done);
            port.postMessage({id, question, deadlineMs});
        }),
    };
    const received = ({data}) => {
        if (data.server !== undefined) {
            port = data.server;
            port.onmessage = received;
        } else if (data === "${SERVER_READY}") testServer.ready = true;
        else if (data.line !== undefined) console.log(data.line);
        else if (answers.has(data.id)) {
            answers.get(data.id)(data.answer);
            answers.delete(data.id);
        }
    };
    globalThis.Worker = class extends Worker {
        constructor(url, options) {
            super(url, options);
            if (!${APP_WORKER_ADDRESS}.test(String(url))) return;
            const channel = new MessageChannel();
            channel.port1.onmessage = received;
            this.postMessage({type: "${PORT_MESSAGE}", port: channel.port2}, [channel.port2]);
        }
    };
}`;

const RECEIVE_PORT = `const receivePort = use => addEventListener("message", function receive(event) {
    if (event.data?.type !== "${PORT_MESSAGE}") return;
    event.stopImmediatePropagation();
    removeEventListener("message", receive);
    use(event.data.port);
});`;

const APP_WORKER_HOOK = `{
    ${RECEIVE_PORT}
    let page;
    receivePort(port => page = port);
    globalThis.Worker = class extends Worker {
        constructor(url, options) {
            super(url, options);
            if (page !== undefined && String(url).includes("${SERVER_SCRIPT}")) {
                const channel = new MessageChannel();
                page.postMessage({server: channel.port1}, [channel.port1]);
                this.postMessage({type: "${PORT_MESSAGE}", port: channel.port2}, [channel.port2]);
            }
            this.addEventListener("message", ({data}) => {
                if (data?.type === "${HOSTILE_MESSAGE}") page?.postMessage({line: data.line});
            });
        }
    };
}
`;

const SERVER_HOOK = `{
    ${RECEIVE_PORT}
    const ask = ${ASK_IN_SERVER};
    receivePort(port => {
        port.onmessage = async ({data: {id, question, deadlineMs}}) => port.postMessage({id, answer: await ask(question, deadlineMs)});
        port.postMessage("${SERVER_READY}");
    });
}
`;

export function workerHookOrNone(pathname: string): string | undefined {
    if (pathname.endsWith(SERVER_SCRIPT)) return SERVER_HOOK;
    return APP_WORKER_SCRIPT.test(pathname) ? APP_WORKER_HOOK : undefined;
}

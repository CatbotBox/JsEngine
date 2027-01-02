import {FETCH_RELAY_MESSAGE_TYPE} from "../../../src/editor/project/fetchRelayProtocol";

export interface ServerAnswer {
    readonly ok: boolean;
    readonly text: string;
}

export interface ServerQuestion {
    readonly requestId: number;
    readonly method: string;
    readonly url: string;
    readonly body: string | undefined;
}

export const SERVER_SCRIPT = "/inPage/projectServer.worker.js";

export const ASK_IN_SERVER = `(({requestId, method, url, body}, deadlineMs) => new Promise(done => {
    const post = self.postMessage, decoder = new TextDecoder(), request = {type: "${FETCH_RELAY_MESSAGE_TYPE}", kind: "request", requestId, url, init: {method, body}};
    let ok = false, text = "";
    self.postMessage = (message, transfer) => {
        if (message.requestId !== requestId) return post.call(self, message, transfer);
        if (message.kind === "head") ok = message.ok;
        if (message.kind === "chunk") text += decoder.decode(message.bytes, {stream: true});
        if (message.kind !== "end" && message.kind !== "failed") return;
        self.postMessage = post;
        done({ok, text});
    };
    setTimeout(() => done({ok, text: "no answer"}), deadlineMs);
    self.dispatchEvent(new MessageEvent("message", {data: request}));
}))`;

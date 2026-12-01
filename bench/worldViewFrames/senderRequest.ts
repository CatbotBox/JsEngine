import type {SenderMessage, SenderRequest} from "./protocol";

export type SenderReply<Type extends SenderMessage["type"]> = Extract<SenderMessage, {type: Type}>;

export function requestFromSender<Type extends SenderMessage["type"]>(sender: Worker, request: SenderRequest, reply: Type): Promise<SenderReply<Type>> {
    return new Promise((resolve, reject) => {
        const listener = (event: MessageEvent<SenderMessage>): void => {
            const message = event.data;
            if (message.type === "error") reject(new Error(`nested world: ${message.message}`));
            else if (message.type === reply) resolve(message as SenderReply<Type>);
            else return;
            sender.removeEventListener("message", listener);
        };
        sender.addEventListener("message", listener);
        sender.addEventListener("error", event => reject(new Error(`nested world failed: ${event.message}`)));
        sender.postMessage(request);
    });
}

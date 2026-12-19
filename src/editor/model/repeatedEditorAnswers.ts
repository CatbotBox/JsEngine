import {EDITOR_MESSAGE_TYPE} from "../editorProtocol";
import {isEditorResponseMessage} from "../editorProtocolGuards";

const MAX_REMEMBERED_ANSWERS = 64;

interface SentRequestFields {
    readonly type?: unknown;
    readonly requestId?: unknown;
    readonly request?: unknown;
}

function sentRequestFieldsOf(message: unknown): SentRequestFields {
    return typeof message === "object" && message !== null ? message as SentRequestFields : {};
}

export class RepeatedEditorAnswers {
    private readonly _requestKeys = new Map<number, string>();
    private readonly _lastAnswers = new Map<string, string>();

    public sent(message: unknown): void {
        const fields = sentRequestFieldsOf(message);
        if (fields.type !== EDITOR_MESSAGE_TYPE || typeof fields.requestId !== "number" || fields.request === undefined) return;
        this._requestKeys.set(fields.requestId, JSON.stringify(fields.request));
    }

    public repeatsLastAnswer(data: unknown): boolean {
        if (!isEditorResponseMessage(data)) return false;
        const requestKey = this._requestKeys.get(data.requestId);
        if (requestKey === undefined) return false;
        this._requestKeys.delete(data.requestId);
        const answer = JSON.stringify(data.ok ? {result: data.result} : {error: data.error, stack: data.stack});
        if (this._lastAnswers.get(requestKey) === answer) return true;
        this._lastAnswers.delete(requestKey);
        this._lastAnswers.set(requestKey, answer);
        if (this._lastAnswers.size > MAX_REMEMBERED_ANSWERS) this._lastAnswers.delete(this._lastAnswers.keys().next().value!);
        return false;
    }
}

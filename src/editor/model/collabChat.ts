import {MAX_CHAT_TEXT_LENGTH} from "../project/collabProtocol";
import type {CollabRgb} from "../project/collabProtocol";
import type {WorkspaceCollaboration} from "./workspaceCollaboration";

export interface ChatLine {
    readonly id: number;
    readonly time: string;
    readonly name: string;
    readonly text: string;
    readonly color: CollabRgb;
}

export const CHAT_HEADING = "Chat";
export const CHAT_PLACEHOLDER = "Message everyone in the session (Enter sends)";
export const CHAT_EMPTY_TEXT = "No messages yet";
export const CHAT_MAX_LENGTH = MAX_CHAT_TEXT_LENGTH;

const NO_LINES: readonly ChatLine[] = [];
const TIME_DIGITS = 2;
const NONE_UNREAD = 0;

function twoDigits(value: number): string {
    return String(value).padStart(TIME_DIGITS, "0");
}

export function chatTimeText(timeMs: number): string {
    const time = new Date(timeMs);
    return `${twoDigits(time.getHours())}:${twoDigits(time.getMinutes())}`;
}

export function chatLines(collaborationOrNone: WorkspaceCollaboration | undefined): readonly ChatLine[] {
    if (collaborationOrNone === undefined || collaborationOrNone.chat.length === 0) return NO_LINES;
    return collaborationOrNone.chat.map(message => ({id: message.id, time: chatTimeText(message.timeMs), name: message.name, text: message.text, color: message.color}));
}

export function chatLineText(line: ChatLine): string {
    return `${line.time} ${line.name}: ${line.text}`;
}

export function chatAvailable(collaborationOrNone: WorkspaceCollaboration | undefined): boolean {
    return collaborationOrNone !== undefined && collaborationOrNone.members.length > 0;
}

export function titleWithUnread(title: string, unread: number): string {
    return unread === NONE_UNREAD ? title : `${title} (${unread})`;
}

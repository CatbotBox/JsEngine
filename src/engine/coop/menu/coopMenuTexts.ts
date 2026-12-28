import type {World} from "../../core";
import {hintTextFor} from "../../input/deviceHint";
import {lastInputDeviceOf} from "../../input/lastInputDevice";
import {LocalGameServer} from "../../network/localGameServer";
import {formatHudText} from "../../ui/text/hudText";
import {COLUMN_METRICS} from "../../ui/text/textMetrics";
import {wrapTextLines} from "../../ui/text/wrapTextLines";
import {shownCoopAddress} from "../coopNotices";
import {CoopRole, coopSessionOf, CoopStage} from "../coopSession";
import type {CoopSession} from "../coopSession";
import {coopSettingsOf} from "../coopSettings";
import {isQuickPlayOffered} from "../quickPlay/quickPlayOffer";
import type {CoopAddressEditor} from "./coopAddressEditor";
import {CoopMenuTextRole, CoopMenuView} from "./coopMenuComponents";
import type {CoopMenuHintRole, CoopMenuWrittenRole} from "./coopMenuComponents";

export interface CoopMenuLabels {
    readonly host: string;
    readonly quickPlay: string;
}

const NO_TEXT = "";
const LINE_SEPARATOR = "\n";

export function coopMenuViewOf(session: CoopSession): CoopMenuView {
    if (session.notice !== undefined) return CoopMenuView.Notice;
    const busy = session.stage === CoopStage.StartingServer || session.stage === CoopStage.FindingMatch || session.stage === CoopStage.Connecting;
    return busy && !session.leaving ? CoopMenuView.Busy : CoopMenuView.Join;
}

export function isCoopMenuHint(role: CoopMenuTextRole): role is CoopMenuHintRole {
    return role === CoopMenuTextRole.Hint || role === CoopMenuTextRole.QuickPlayHint;
}

function viewHolding(role: CoopMenuWrittenRole): CoopMenuView {
    switch (role) {
        case CoopMenuTextRole.Busy:
            return CoopMenuView.Busy;
        case CoopMenuTextRole.NoticeHeading:
        case CoopMenuTextRole.NoticeMessage:
            return CoopMenuView.Notice;
        default:
            return CoopMenuView.Join;
    }
}

function hostNoteOf(world: World, host: string): string {
    const settings = coopSettingsOf(world), local = world.resources.tryGet(LocalGameServer);
    const reason = local === undefined ? settings.noLocalServer : local.unavailableReason;
    if (reason !== undefined) return formatHudText(settings.hostUnavailable, {reason});
    return formatHudText(hintTextFor(settings.hostNote, lastInputDeviceOf(world)), {host, port: local!.defaultPort});
}

function quickPlayNoteOf(world: World, quickPlay: string): string {
    return isQuickPlayOffered(world) ? formatHudText(hintTextFor(coopSettingsOf(world).match.note, lastInputDeviceOf(world)), {quickPlay}) : NO_TEXT;
}

function busyTextOf(world: World, session: CoopSession): string {
    const settings = coopSettingsOf(world);
    if (session.role === CoopRole.Matched) return settings.match.finding;
    if (session.stage === CoopStage.StartingServer) return formatHudText(settings.startingServer, {port: session.port});
    return formatHudText(settings.connecting, {address: shownCoopAddress(settings, session)});
}

function textOf(world: World, role: CoopMenuWrittenRole, editor: CoopAddressEditor, labels: CoopMenuLabels): string {
    const session = coopSessionOf(world), settings = coopSettingsOf(world);
    switch (role) {
        case CoopMenuTextRole.Recent:
            return editor.recent.length === 0 ? NO_TEXT : formatHudText(settings.recent, {addresses: editor.recent.join(settings.addressSeparator)});
        case CoopMenuTextRole.Problem:
            return editor.problem;
        case CoopMenuTextRole.HostNote:
            return hostNoteOf(world, labels.host);
        case CoopMenuTextRole.QuickPlayNote:
            return quickPlayNoteOf(world, labels.quickPlay);
        case CoopMenuTextRole.Busy:
            return busyTextOf(world, session);
        case CoopMenuTextRole.NoticeHeading:
            return session.notice?.heading ?? NO_TEXT;
        case CoopMenuTextRole.NoticeMessage:
            return session.notice?.message ?? NO_TEXT;
    }
}

export function coopMenuTextIn(view: CoopMenuView, world: World, role: CoopMenuWrittenRole, editor: CoopAddressEditor, labels: CoopMenuLabels): string | undefined {
    if (viewHolding(role) !== view) return undefined;
    return wrapTextLines(textOf(world, role, editor, labels), coopSettingsOf(world).textColumns, COLUMN_METRICS).join(LINE_SEPARATOR);
}

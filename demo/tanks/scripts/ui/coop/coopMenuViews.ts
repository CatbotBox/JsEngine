import {canHostCoop, coopSettingsOf, CoopStage, shownCoopAddress} from "@jsengine/engine/coop";
import type {CoopSession} from "@jsengine/engine/coop";
import {commandBufferOf} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {LocalGameServer} from "@jsengine/engine/network";
import {COLUMN_METRICS, formatHudText, UiInteractable, UiText, wrapTextLines} from "@jsengine/engine/ui";
import type {HudValues} from "@jsengine/engine/ui";
import type {CoopMenuConfig} from "../../../generated/config";
import {TanksCoopAction, TanksCoopTextRole, TanksCoopView} from "./coopComponents";
import {hostsSurvival} from "../../online/teamRequests";
import type {CoopMenuParts} from "./coopMenuParts";

const NO_TEXT = "";
const LINE_SEPARATOR = "\n";
const VIEWS: readonly TanksCoopView[] = [TanksCoopView.Join, TanksCoopView.Busy, TanksCoopView.Notice];
const HOST_ACTIONS: readonly TanksCoopAction[] = [TanksCoopAction.HostCoop, TanksCoopAction.HostVersus];

export interface CoopJoinTexts {
    readonly recent: readonly string[];
    readonly problem: string;
}

export function coopViewOf(session: CoopSession): TanksCoopView {
    if (session.notice !== undefined) return TanksCoopView.Notice;
    const busy = session.stage === CoopStage.StartingServer || session.stage === CoopStage.Connecting;
    return busy && !session.leaving ? TanksCoopView.Busy : TanksCoopView.Join;
}

function setShown(world: World, entity: Entity, shown: boolean): void {
    const entityManager = world.entityManager;
    if (!entityManager.exists(entity) || entityManager.isEnabled(entity) === shown) return;
    commandBufferOf(world).setEnabledState(entity, shown);
}

function hostButtonTextOf(world: World, menu: CoopMenuConfig): string {
    return hostsSurvival(world) ? menu.hostSurvivalButton : menu.hostCoopButton;
}

function hostNoteOf(world: World, menu: CoopMenuConfig): string {
    const local = world.resources.tryGet(LocalGameServer);
    if (local === undefined) return formatHudText(menu.hostUnavailableFormat, {reason: menu.noLocalServerReason});
    const reason = local.unavailableReason;
    if (reason !== undefined) return formatHudText(menu.hostUnavailableFormat, {reason});
    return formatHudText(menu.hostNote, {host: hostButtonTextOf(world, menu).trim(), port: local.defaultPort});
}

function busyTextOf(world: World, menu: CoopMenuConfig, session: CoopSession): string {
    if (session.stage === CoopStage.StartingServer) return formatHudText(menu.startingFormat, {port: session.port});
    return formatHudText(menu.connectingFormat, {address: shownCoopAddress(coopSettingsOf(world), session)});
}

export class CoopMenuTexts {
    public constructor(private readonly world: World, private readonly parts: CoopMenuParts, private readonly menu: CoopMenuConfig, private readonly hints: HudValues) {
    }

    public showView(view: TanksCoopView): void {
        for (const each of VIEWS) setShown(this.world, this.parts.panel(each), each === view);
    }

    public showHostButtons(): void {
        const disabled = !canHostCoop(this.world), entityManager = this.world.entityManager;
        for (const action of HOST_ACTIONS) {
            const interactable = entityManager.getComponent<UiInteractable>(this.parts.button(action), UiInteractable);
            if (interactable !== undefined && interactable.disabled !== disabled) interactable.disabled = disabled;
        }
        const label = entityManager.getComponent<UiText>(this.parts.button(TanksCoopAction.HostCoop), UiText);
        const text = hostButtonTextOf(this.world, this.menu);
        if (label !== undefined && label.text !== text) label.text = text;
    }

    public showJoin(join: CoopJoinTexts): void {
        const recent = join.recent.length === 0 ? NO_TEXT : formatHudText(this.menu.recentFormat, {addresses: join.recent.join(this.menu.addressSeparator)});
        this.showOptional(TanksCoopTextRole.Recent, recent);
        this.showOptional(TanksCoopTextRole.Problem, join.problem);
        this.show(TanksCoopTextRole.HostNote, hostNoteOf(this.world, this.menu));
        this.show(TanksCoopTextRole.JoinHint, formatHudText(this.menu.joinHintFormat, this.hints));
    }

    public showBusy(session: CoopSession): void {
        this.show(TanksCoopTextRole.Busy, busyTextOf(this.world, this.menu, session));
        this.show(TanksCoopTextRole.BusyHint, formatHudText(this.menu.busyHintFormat, this.hints));
    }

    public showNotice(session: CoopSession): void {
        this.show(TanksCoopTextRole.NoticeHeading, session.notice?.heading ?? NO_TEXT);
        this.show(TanksCoopTextRole.NoticeMessage, session.notice?.message ?? NO_TEXT);
        this.show(TanksCoopTextRole.NoticeHint, formatHudText(this.menu.noticeHintFormat, this.hints));
    }

    private show(role: TanksCoopTextRole, text: string): void {
        const label = this.world.entityManager.getComponent<UiText>(this.parts.text(role), UiText);
        const wrapped = wrapTextLines(text, this.menu.textColumns, COLUMN_METRICS).join(LINE_SEPARATOR);
        if (label !== undefined && label.text !== wrapped) label.text = wrapped;
    }

    private showOptional(role: TanksCoopTextRole, text: string): void {
        this.show(role, text);
        setShown(this.world, this.parts.text(role), text !== NO_TEXT);
    }
}

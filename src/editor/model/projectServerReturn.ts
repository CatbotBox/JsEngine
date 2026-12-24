import {HTTP_FORBIDDEN, HTTP_NOT_FOUND, HTTP_UNAUTHORIZED} from "../project/projectServerApi";
import type {ServerConnection, ServerEventStream} from "../project/serverEvents";
import {PROJECT_EVENT_SHARING_ENDED} from "../project/sharingApi";

export type ServerTrouble = "away" | "unpaired" | "otherProject" | "sharingEnded";

export interface ProjectServerReturnHost {
    openAgain(): Promise<void>;

    returned(): Promise<void>;

    changed(): void;
}

export class ProjectServerReturn {
    public readonly stop: () => void;
    private shown: ServerTrouble | undefined;

    public constructor(events: Pick<ServerEventStream, "on" | "onConnection" | "stopRetrying">, private readonly host: ProjectServerReturnHost) {
        const stopFollowingConnection = events.onConnection(connection => this.follow(connection));
        const stopFollowingEnd = events.on(PROJECT_EVENT_SHARING_ENDED, () => {
            events.stopRetrying();
            this.show("sharingEnded");
        });
        this.stop = () => {
            stopFollowingConnection();
            stopFollowingEnd();
        };
    }

    public get trouble(): ServerTrouble | undefined {
        return this.shown;
    }

    private async follow(connection: ServerConnection): Promise<void> {
        if (connection.kind === "open") {
            this.show(undefined);
            if (connection.reopened) await this.host.returned().catch(() => undefined);
        } else if (connection.kind === "unreachable") this.show("away");
        else await this.refused(connection.status);
    }

    private async refused(status: number): Promise<void> {
        if (status === HTTP_UNAUTHORIZED) this.show("unpaired");
        else if (status === HTTP_FORBIDDEN) this.show("otherProject");
        else if (status === HTTP_NOT_FOUND) await this.host.openAgain().catch(() => this.show("away"));
        else this.show("away");
    }

    private show(trouble: ServerTrouble | undefined): void {
        if (trouble === this.shown) return;
        this.shown = trouble;
        this.host.changed();
    }
}

import {BeforeTranslationSystemGroup, NetworkRoles, System} from "@jsengine/engine/core";
import {NetworkClient} from "@jsengine/engine/network";
import {UiToast} from "@jsengine/engine/ui/notice";
import {NOTICE} from "./notices";

export class NoticeSystem extends System {
    private _listensTo: NetworkClient | undefined;

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(NetworkClient);
    }

    public onUpdate(): void {
        const client = this.world.resources.get(NetworkClient);
        if (client === this._listensTo) return;
        this._listensTo = client;
        client.receive(NOTICE, ({text}) => UiToast.show(this.world, text));
    }
}

export const AUTOSTART_QUERY_PARAMETER = "autostart";
export const AUTOSTART_DECLINED = "0";
export const PAGE_AUTOSTARTS = "on";

const AUTOSTART_REQUESTED = "1";

export function startsByItself(search: string, pageAutostartOrNone: string | undefined): boolean {
    const asked = new URLSearchParams(search).get(AUTOSTART_QUERY_PARAMETER);
    return asked === AUTOSTART_REQUESTED || asked !== AUTOSTART_DECLINED && pageAutostartOrNone === PAGE_AUTOSTARTS;
}

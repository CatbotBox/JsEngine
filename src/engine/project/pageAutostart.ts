export const AUTOSTART_QUERY_PARAMETER = "autostart";
export const AUTOSTART_DECLINED = "0";

export function startsByItself(search: string): boolean {
    return new URLSearchParams(search).get(AUTOSTART_QUERY_PARAMETER) !== AUTOSTART_DECLINED;
}

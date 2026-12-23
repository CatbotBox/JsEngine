const COMPONENT_LINK = "component:";

export function componentLinkTo(component: string): string {
    return COMPONENT_LINK + component;
}

export function componentOfLink(link: string): string | undefined {
    return link.startsWith(COMPONENT_LINK) ? link.slice(COMPONENT_LINK.length) : undefined;
}

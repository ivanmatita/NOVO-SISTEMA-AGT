export interface ActiveSubTabSelection {
  moduleId: string;
  subTabId: string;
}

const WINDOW_KEY = '__IMATEC_ACTIVE_SUBTAB__';

/**
 * Records the clicked sidebar submenu option and notifies mounted modules.
 * Storing on window prevents a race condition when the target module mounts on the next render.
 */
export function dispatchSidebarSubTab(moduleId: string, subTabId: string): void {
  const payload: ActiveSubTabSelection = { moduleId, subTabId };
  (window as any)[WINDOW_KEY] = payload;
  window.dispatchEvent(new CustomEvent('sidebar_subtab_select', { detail: payload }));
}

/**
 * Returns the active sub-tab for a module if one was selected from the sidebar.
 */
export function getPendingSidebarSubTab(moduleId: string): string | null {
  const current = (window as any)[WINDOW_KEY] as ActiveSubTabSelection | undefined;
  if (current && current.moduleId === moduleId) {
    return current.subTabId;
  }
  return null;
}

export function clearPendingSidebarSubTab(): void {
  delete (window as any)[WINDOW_KEY];
}

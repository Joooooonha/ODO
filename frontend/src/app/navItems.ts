import { Bell, CalendarDays, Clapperboard, House, Users, type LucideIcon } from 'lucide-react';
import type { NavSection, NavState } from './navigation';

export const NAV_ICONS: Record<NavSection, LucideIcon> = {
  home: House,
  performances: Clapperboard,
  schedules: CalendarDays,
  notifications: Bell,
  team: Users,
};

/** 선택된 항목의 aria-current. 항목의 화면 자체면 "page", 그 항목에 속한 하위 화면이면 "true" */
export function ariaCurrentOf(section: NavSection, state: NavState): 'page' | 'true' | undefined {
  if (state.section !== section) return undefined;
  return state.topLevel ? 'page' : 'true';
}

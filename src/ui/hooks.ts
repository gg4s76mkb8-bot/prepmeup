import { useMemo } from 'react';
import { useWindowDimensions } from 'react-native';
import { activePlan, PlanKind, useStore } from '../store/store';
import { useUi } from './uiStore';
import { TABLET_MIN } from './theme';
import { WeekPlan } from '../domain/types';
import { plannable } from '../domain/planner';

export function useLayout() {
  const { width, height } = useWindowDimensions();
  return { width, height, tablet: width >= TABLET_MIN, landscape: width > height };
}

/** Der Plan, der gerade angezeigt und bearbeitet wird. */
export function useViewedPlan(): { plan?: WeekPlan; kind: PlanKind; hasDraft: boolean; hasAccepted: boolean; week: string } {
  const week = useUi((s) => s.week);
  const view = useUi((s) => s.view);
  const ws = useStore((s) => s.weeks[week]);
  return useMemo(() => {
    const hasDraft = !!ws?.draft;
    const hasAccepted = !!ws?.accepted;
    let kind: PlanKind = 'accepted';
    if (hasDraft && !(view === 'accepted' && hasAccepted)) kind = 'draft';
    return { plan: ws?.[kind], kind, hasDraft, hasAccepted, week };
  }, [ws, view, week]);
}

/** Plan für Einkaufsliste: übernommener Plan, sonst Entwurf. */
export function useShoppingPlan() {
  const week = useUi((s) => s.week);
  const ws = useStore((s) => s.weeks[week]);
  return { plan: activePlan(ws), isDraft: !ws?.accepted && !!ws?.draft, week };
}

/**
 * Nach dem Anlegen aus einer offenen Mahlzeit: Rezept direkt in den angezeigten Plan (Entwurf oder
 * bestätigter Plan) an Tag und Mahlzeit eintragen. Nur einplanbare Rezepte (keine reinen Ideen).
 */
export function planAfterSave(target: { day: number; slot: import('../domain/types').Slot } | undefined, r: import('../domain/types').Recipe): boolean {
  if (!target || !plannable(r)) return false;
  const { week, view } = useUi.getState();
  const st = useStore.getState();
  st.ensureWeek(week);
  const ws = useStore.getState().weeks[week];
  const kind: PlanKind = ws?.draft && !(view === 'accepted' && ws?.accepted) ? 'draft' : 'accepted';
  st.addEntry(week, kind, target.day, target.slot, r.id);
  return true;
}

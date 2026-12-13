import { useMemo } from 'react';
import { useWindowDimensions } from 'react-native';
import { activePlan, PlanKind, useStore } from '../store/store';
import { useUi } from './uiStore';
import { TABLET_MIN } from './theme';
import { WeekPlan } from '../domain/types';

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

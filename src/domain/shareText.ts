import { DAY_LONG, addDays, cookDayLabel, fmtDate, weekLabel } from './dates';
import { recipeNutrition, scaleIngredients } from './nutrition';
import { dayBalance } from './planner';
import { Profile, Recipe, SLOTS, SLOT_LABEL, WeekPlan } from './types';
import { fmtAmount, fmtNum } from './units';

export function recipeShareText(r: Recipe, servings = r.servings): string {
  const n = recipeNutrition(r);
  const out: string[] = [];
  out.push(`🍽 ${r.title}`);
  const meta = [`${fmtNum(servings, 1)} Portion${servings === 1 ? '' : 'en'}`];
  if (r.minutes) meta.push(`${r.minutes} Min.`);
  if (r.tags.length) meta.push(r.tags.join(', '));
  out.push(meta.join(' · '));
  out.push(
    `Pro Portion: ${n.provisional ? 'ca. ' : ''}${fmtNum(n.perServing.protein)} g Protein · ${fmtNum(n.perServing.kcal)} kcal${n.provisional ? ' (vorläufig, Werte fehlen)' : ''}`,
  );
  out.push('');
  out.push('ZUTATEN');
  for (const i of scaleIngredients(r, servings)) out.push(`• ${fmtAmount(i.amount, i.unit)} ${i.name}`);
  if (r.steps.length) {
    out.push('');
    out.push('ZUBEREITUNG');
    r.steps.forEach((s, idx) => out.push(`${idx + 1}. ${s}`));
  }
  if (r.sourceUrl) {
    out.push('');
    out.push(`Quelle: ${r.sourceUrl}`);
  }
  out.push('');
  out.push('Geteilt mit Prepmeup');
  return out.join('\n');
}

export function weekShareText(plan: WeekPlan, recipes: Record<string, Recipe>, profile: Profile): string {
  const out: string[] = [`🗓 Wochenplan ${weekLabel(plan.weekStart)}`, ''];
  for (let d = 0; d < 7; d++) {
    const b = dayBalance(plan, d, recipes, profile);
    out.push(`${DAY_LONG[d]}, ${fmtDate(addDays(plan.weekStart, d))}`);
    for (const slot of SLOTS) {
      for (const e of plan.entries.filter((x) => x.day === d && x.slot === slot)) {
        const r = recipes[e.recipeId];
        if (!r) continue;
        const portion = e.servings === 1 ? '' : ` (${fmtNum(e.servings, 1)} Port.)`;
        const prep = e.batchId ? ' [Meal Prep]' : '';
        out.push(`  ${SLOT_LABEL[slot]}: ${r.title}${portion}${prep}`);
      }
    }
    out.push(
      `  Protein geplant: ${b.provisional ? 'ca. ' : ''}${fmtNum(b.nutr.protein)} von ${b.target} g · Gemüse geplant: ${fmtNum(b.nutr.veg)} g · Obst geplant: ${fmtNum(b.nutr.fruit)} g`,
    );
    out.push('');
  }
  if (plan.batches.length) {
    out.push('MEAL PREP');
    for (const bt of plan.batches) {
      const r = recipes[bt.recipeId];
      if (!r) continue;
      const days = plan.entries.filter((e) => e.batchId === bt.id).map((e) => DAY_LONG[e.day]);
      out.push(`• ${cookDayLabel(bt.cookDay)}: ${fmtNum(bt.totalServings, 1)} Portionen ${r.title} → ${days.join(', ')}`);
    }
    out.push('');
  }
  const sources = [...new Set(plan.entries.map((e) => recipes[e.recipeId]).filter((r) => r?.sourceUrl))];
  if (sources.length) {
    out.push('QUELLEN');
    for (const r of sources) out.push(`• ${r!.title}: ${r!.sourceUrl}`);
    out.push('');
  }
  out.push('Geteilt mit Prepmeup');
  return out.join('\n');
}

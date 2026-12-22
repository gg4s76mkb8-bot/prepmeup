import { DAY_LONG, addDays, cookDayLabel, fmtDate, weekLabel } from './dates';
import { CAKE_LABEL, CAKE_PIECES, isCake, normalizeCake } from './cake';
import { recipeNutrition, scaleIngredients } from './nutrition';
import { weekSummary } from './planner';
import { storageText } from './mealprep';
import { allergenText, checkRecipe, defaultRules, rulesOf } from './rules';
import { Profile, Recipe, SLOTS, SLOT_LABEL, WeekPlan } from './types';
import { fmtAmount, fmtNum } from './units';

export function recipeShareText(r: Recipe, servings = r.servings, profile?: Profile): string {
  const out: string[] = [];
  out.push(`🍽 ${r.title}`);
  const cake = isCake(r);
  if (cake) {
    r = normalizeCake(r);
    servings = CAKE_PIECES;
  }
  const meta = [cake ? CAKE_LABEL : `${fmtNum(servings, 1)} Portion${servings === 1 ? '' : 'en'}`];
  if (r.minutes) meta.push(`${r.minutes} Min.`);
  if (r.tags.length) meta.push(r.tags.join(', '));
  out.push(meta.join(' · '));
  const n = recipeNutrition(r);
  out.push(
    `${cake ? 'Pro Stück' : 'Pro Portion'} (geschätzt): ${n.provisional ? 'ca. ' : ''}${fmtNum(n.perServing.protein)} g Protein · ${fmtNum(n.perServing.kcal)} kcal · ${fmtNum(n.perServing.fat)} g Fett · ${fmtNum(n.perServing.carbs)} g KH · ${fmtNum(n.perServing.fiber)} g Ballaststoffe${n.provisional ? ' (vorläufig, Werte fehlen)' : ''}`,
  );
  out.push('');
  out.push('ZUTATEN');
  for (const i of scaleIngredients(r, servings)) out.push(`• ${fmtAmount(i.amount, i.unit)} ${i.name}`);
  if (r.steps.length) {
    out.push('');
    out.push('ZUBEREITUNG');
    r.steps.forEach((s, idx) => out.push(`${idx + 1}. ${s}`));
  }
  out.push('');
  out.push(`Lagerung: ${storageText(r, profile)}`);
  const chk = checkRecipe(r, profile ? rulesOf(profile) : defaultRules());
  out.push(`Allergene: ${allergenText(chk.allergens)}`);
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
  const sum = weekSummary(plan, recipes, profile);
  for (let d = 0; d < 7; d++) {
    const b = sum.days[d];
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
      `  Protein geplant: ${b.provisional ? 'ca. ' : ''}${fmtNum(b.nutr.protein)} von ${b.target} g (${b.protein.text}) · Gemüse geplant: ${fmtNum(b.nutr.veg)} von ${fmtNum(b.vegGoal)} g · Obst geplant: ${fmtNum(b.nutr.fruit)} g · Ballaststoffe: ${fmtNum(b.nutr.fiber)} g`,
    );
    out.push('');
  }
  out.push('WOCHE');
  out.push(
    `  Durchschnitt pro Tag: Protein ${fmtNum(sum.avg.protein)} g (${sum.protein.text}) · Gemüse ${fmtNum(sum.avg.veg)} g · Obst ${fmtNum(sum.avg.fruit)} g · Ballaststoffe ${fmtNum(sum.avg.fiber)} g · ${fmtNum(sum.avg.kcal)} kcal`,
  );
  out.push(`  Ziele erreicht: Protein an ${sum.daysProteinOk}/${sum.plannedDays} Tagen, Gemüse an ${sum.daysVegOk}/${sum.plannedDays} Tagen`);
  out.push('');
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
  const used = [...new Set(plan.entries.map((e) => recipes[e.recipeId]).filter(Boolean))] as Recipe[];
  if (used.length) {
    out.push('LAGERUNG');
    for (const r of used) out.push(`• ${r.title}: ${storageText(r, profile)}`);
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

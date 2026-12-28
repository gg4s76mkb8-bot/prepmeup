import { DAY_LONG, addDays, cookDayLabel, fmtDate, weekLabel } from './dates';
import { amountText, batchFactor, isBatch, scaleBatch } from './quantity';
import { cakeLabel, cakePieces, isCake, normalizeCake } from './cake';
import { scaleIngredients } from './nutrition';
import { weekSummary } from './planner';
import { storageText } from './mealprep';
import { Profile, Recipe, SLOTS, SLOT_LABEL, WeekPlan } from './types';
import { fmtAmount, fmtIngredientLine, fmtNum, noFixedAmount } from './units';

/**
 * Rezept teilen: nur Titel, Zutaten, Zubereitung und Quelle – keine Nährwerte, Merkmale,
 * Lagerungs-, Allergen- oder Histaminhinweise. Die Portionszahl steht bei den Zutaten,
 * damit die Mengen verständlich bleiben.
 */
export function recipeShareText(r: Recipe, servings = r.servings, _profile?: Profile): string {
  const out: string[] = [];
  out.push(r.title);
  const cake = isCake(r);
  if (cake) {
    r = normalizeCake(r);
    servings = cakePieces(r);
  }
  out.push('');
  const batch = isBatch(r);
  out.push(`ZUTATEN (${cake ? `für ${cakeLabel(r)}` : batch ? amountText(r, servings) : `für ${fmtNum(servings, 1)} Portion${servings === 1 ? '' : 'en'}`})`);
  const list = batch ? scaleBatch(r.ingredients, batchFactor(r, servings)) : scaleIngredients(r, servings);
  list.forEach((i, k) => {
    // Zutatengruppen als Zwischenzeile („Für den Knetteig:“)
    if (list.some((x) => x.group) && (k === 0 || (list[k - 1].group ?? '') !== (i.group ?? ''))) out.push(`${i.group || 'Weitere Zutaten'}:`);
    out.push(`• ${noFixedAmount(i.unit) ? fmtIngredientLine(i) : `${i.amount !== undefined ? `${fmtAmount(i.amount, i.unit, i.rangeMin)} ` : ''}${i.name}`}${i.note ? ` (${i.note})` : ''}`);
  });
  if (r.steps.length) {
    out.push('');
    out.push('ZUBEREITUNG');
    r.steps.forEach((s, idx) => out.push(`${idx + 1}. ${s}`));
  }
  if (r.sourceUrl) {
    out.push('');
    out.push(`Quelle: ${r.sourceUrl}`);
  }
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

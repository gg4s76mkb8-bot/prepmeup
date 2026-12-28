/**
 * Druckfähige DIN-A4-Seiten: Wochenübersicht für den Kühlschrank, Rezepte, Einkaufsliste, Meal Prep.
 * Erzeugt ein eigenständiges HTML-Dokument (Web: Druckdialog des Browsers, iOS/Android: expo-print).
 */
import { amountText, batchNutrition, isBatch } from './quantity';
import { DAY_LONG, DAY_SHORT, addDays, fmtDate, weekLabel } from './dates';
import { mealPrepPlan, storageText } from './mealprep';
import { recipeNutrition, scaleIngredients } from './nutrition';
import { weekSummary } from './planner';
import { allergenText, checkRecipe, CELIAC_NOTE, GLUTEN_NOTE, HISTAMINE_DISCLAIMER, rulesOf } from './rules';
import { ItemPart, ShoppingItem, groupByTrip, itemQtyText, usesText } from './shopping';
import { Profile, Recipe, SLOTS, SLOT_LABEL, WeekPlan } from './types';
import { fmtAmount, fmtIngredientLine, fmtNum, noFixedAmount } from './units';

export type PrintPage = 'week' | 'recipes' | 'shopping' | 'mealprep';
export const PRINT_PAGES: { id: PrintPage; label: string }[] = [
  { id: 'week', label: 'Wochenübersicht (Kühlschrank)' },
  { id: 'recipes', label: 'Rezepte der Woche' },
  { id: 'shopping', label: 'Einkaufsliste' },
  { id: 'mealprep', label: 'Meal Prep' },
];

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const CSS = `
@page { size: A4; margin: 14mm; }
@page landscape { size: A4 landscape; margin: 10mm; }
* { box-sizing: border-box; }
body { font-family: 'Plus Jakarta Sans', -apple-system, 'Segoe UI', Roboto, Arial, sans-serif; color: #214669; margin: 0; font-size: 10.5pt; line-height: 1.4; }
h1 { font-size: 20pt; margin: 0 0 2mm; letter-spacing: -0.3px; }
h2 { font-size: 13pt; margin: 5mm 0 2mm; border-bottom: 2px solid #F275A6; padding-bottom: 1mm; }
h3 { font-size: 11pt; margin: 3mm 0 1mm; }
.brand { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 3px solid #214669; padding-bottom: 2mm; margin-bottom: 4mm; }
.brand b { font-size: 14pt; }
.muted { color: #4A5D70; font-size: 9pt; }
li.grp { list-style: none; margin-left: -1em; margin-top: 4pt; }
.page { page-break-after: always; break-after: page; }
.page:last-child { page-break-after: auto; break-after: auto; }
.landscape { page: landscape; }
table { width: 100%; border-collapse: collapse; }
th, td { border: 1px solid #CDBFB6; padding: 1.6mm; vertical-align: top; text-align: left; }
th { background: #214669; color: #fff; font-size: 9.5pt; }
td.slot { background: #ECE1DB; font-weight: 700; width: 22mm; }
.week td { font-size: 8.8pt; height: 22mm; }
.tot td { background: #FBF7F5; font-size: 8.5pt; }
.chip { display: inline-block; border: 1px solid #214669; border-radius: 99px; padding: 0 2mm; font-size: 8pt; margin-right: 1mm; }
.box { border: 1px solid #CDBFB6; border-radius: 3mm; padding: 3mm; margin: 2mm 0; break-inside: avoid; }
.note { background: #FCE3ED; border-left: 3px solid #F275A6; padding: 2mm 3mm; margin: 2mm 0; font-size: 9pt; }
ul { margin: 1mm 0 1mm 5mm; padding: 0; }
ol { margin: 1mm 0 1mm 5mm; padding: 0; }
.cols { columns: 2; column-gap: 8mm; }
.cb { display: inline-block; width: 3.4mm; height: 3.4mm; border: 1.2px solid #214669; border-radius: 0.8mm; margin-right: 2mm; vertical-align: -0.5mm; }
.item { break-inside: avoid; padding: 0.8mm 0; border-bottom: 1px dotted #CDBFB6; }
.shop .item { font-size: 9.5pt; padding: 0.6mm 0; }
.shop .qty { float: right; }
.shop h4 { font-size: 9.5pt; margin: 2mm 0 0.5mm; }
.shop .use { font-size: 8pt; color: #214669; margin-left: 5.4mm; }
.shop .hint { font-size: 8pt; color: #9C4F1C; margin-left: 5.4mm; }
.recipe { break-inside: avoid-page; }
.label { display: inline-block; width: 48%; border: 1.5px dashed #214669; border-radius: 2mm; padding: 2mm; margin: 1mm 1% 1mm 0; font-size: 9pt; break-inside: avoid; }
`;

function header(title: string, plan: WeekPlan) {
  return `<div class="brand"><b>Prepmeup</b><span>${esc(title)} · ${esc(weekLabel(plan.weekStart))}</span></div>`;
}

function weekPage(plan: WeekPlan, recipes: Record<string, Recipe>, profile: Profile) {
  const sum = weekSummary(plan, recipes, profile);
  const head = DAY_LONG.map((d, i) => `<th>${d}<br><span style="font-weight:400">${fmtDate(addDays(plan.weekStart, i))}</span></th>`).join('');
  const rows = SLOTS.map((slot) => {
    const cells = [0, 1, 2, 3, 4, 5, 6]
      .map((d) => {
        const es = plan.entries.filter((e) => e.day === d && e.slot === slot);
        return `<td>${es
          .map((e) => {
            const r = recipes[e.recipeId];
            if (!r) return '';
            return `${esc(r.title)}${e.servings !== 1 ? ` (${fmtNum(e.servings, 1)}×)` : ''}${e.batchId ? ' <span class="chip">Prep</span>' : ''}`;
          })
          .join('<br>')}</td>`;
      })
      .join('');
    return `<tr><td class="slot">${SLOT_LABEL[slot]}</td>${cells}</tr>`;
  }).join('');
  const totals = sum.days
    .map(
      (b) =>
        `<td>Protein ${fmtNum(b.nutr.protein)}/${b.target} g<br>${b.protein.status === 'within' ? '✓ im Ziel' : b.protein.status === 'below' ? `▼ ${fmtNum(-b.protein.diff)} g` : `▲ ${fmtNum(b.protein.diff)} g`}<br>Gemüse ${fmtNum(b.nutr.veg)} g · Obst ${fmtNum(b.nutr.fruit)} g<br>Ballastst. ${fmtNum(b.nutr.fiber)} g · ${fmtNum(b.nutr.kcal)} kcal</td>`,
    )
    .join('');
  return `<section class="page landscape">${header('Wochenübersicht', plan)}
<table class="week"><tr><th></th>${head}</tr>${rows}<tr class="tot"><td class="slot">Tag</td>${totals}</tr></table>
<p class="muted">Wochendurchschnitt: Protein ${fmtNum(sum.avg.protein)} g (${esc(sum.protein.text)}) · Gemüse ${fmtNum(sum.avg.veg)} g · Obst ${fmtNum(sum.avg.fruit)} g · Ballaststoffe ${fmtNum(sum.avg.fiber)} g · Ziele erreicht: Protein ${sum.daysProteinOk}/${sum.plannedDays}, Gemüse ${sum.daysVegOk}/${sum.plannedDays} Tage.</p>
</section>`;
}

function recipesPage(plan: WeekPlan, recipes: Record<string, Recipe>, profile: Profile) {
  const rules = rulesOf(profile);
  const people = Math.max(1, profile.people ?? 1);
  const ids = [...new Set(plan.entries.map((e) => e.recipeId))].filter((id) => recipes[id]);
  const blocks = ids.map((id) => {
    const r = recipes[id];
    const n = recipeNutrition(r);
    const chk = checkRecipe(r, rules);
    // Rezeptmenge (Salat, Dip, Platte): Originalmenge mit Nährwerten pro 100 g – keine angenommene Portion
    const batch = isBatch(r);
    const servings = batch ? r.servings : r.servings * people;
    const bn = batch ? batchNutrition(r) : undefined;
    const info = bn
      ? `Originalmenge${r.minutes ? ` · ${r.minutes} Min.` : ''}${bn.per100 ? ` · pro 100 g: ${fmtNum(bn.per100.protein, 1)} g Protein, ${fmtNum(bn.per100.kcal)} kcal` : ''} · gesamt: ${fmtNum(bn.total.protein)} g Protein, ${fmtNum(bn.total.kcal)} kcal${bn.complete ? ' (geschätzt)' : ' (geschätzt, Werte unvollständig)'}`
      : `${fmtNum(servings, 1)} Portionen${r.minutes ? ` · ${r.minutes} Min.` : ''} · pro Portion: ${fmtNum(n.perServing.protein)} g Protein, ${fmtNum(n.perServing.kcal)} kcal, ${fmtNum(n.perServing.fat)} g Fett, ${fmtNum(n.perServing.carbs)} g KH, ${fmtNum(n.perServing.fiber)} g Ballaststoffe${n.provisional || n.unknown.length ? ' (geschätzt, Werte unvollständig)' : ' (geschätzt)'}`;
    return `<div class="recipe box"><h3>${esc(r.title)}</h3>
<div class="muted">${info}</div>
<div class="cols"><ul>${scaleIngredients(r, servings).map((i) => `<li>${noFixedAmount(i.unit) ? esc(fmtIngredientLine(i)) : `${esc(fmtAmount(i.amount, i.unit, i.rangeMin))} ${esc(i.name)}`}</li>`).join('')}</ul></div>
<ol>${r.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
<div class="muted"><b>Lagerung:</b> ${esc(storageText(r, profile))}<br><b>Allergene:</b> ${esc(allergenText(chk.allergens))}${chk.issues.length ? `<br><b>Hinweise:</b> ${chk.issues.map((i) => esc(i.text)).join(' · ')}` : ''}${r.sourceUrl ? `<br>Quelle: ${esc(r.sourceUrl)}` : ''}</div></div>`;
  });
  return `<section class="page">${header('Rezepte', plan)}${blocks.join('') || '<p>Keine Rezepte geplant.</p>'}</section>`;
}

/** Kompakte Einkaufsliste: Haken, Name, Gesamtmenge, Rezeptzuordnung, Kaufempfehlung – ohne Vorrats- und Packungsdetails. */
const itemHtml = (it: ShoppingItem, part?: ItemPart) => {
  const split = !!part && it.parts.length > 1;
  const total = split ? part!.text : itemQtyText(it, 'toBuy');
  const uses = usesText(split && part!.prep?.length ? it.uses.filter((u) => u.prepDay !== undefined && part!.prep!.includes(u.prepDay)) : it.uses);
  const prep = it.prepHint && (!part || part.prep?.length) ? it.prepHint : '';
  const hint = !part || !split ? it.hint : '';
  return `<div class="item"><span class="cb"></span><b>${esc(it.name)}</b>${total ? ` <b class="qty">${esc(total)}</b>` : ''}${uses ? `<div class="use">${esc(uses)}</div>` : ''}${prep ? `<div class="hint">Meal Prep · ${esc(prep.replace(/^Meal Prep: /, ''))}</div>` : ''}${hint ? `<div class="hint">⏱ ${esc(hint)}</div>` : ''}</div>`;
};

/**
 * Kompakte Einkaufsliste: Haken, Name, Gesamtmenge, Rezeptzuordnung, Kaufempfehlung – ohne Vorrats- und Packungsdetails.
 * Mehrere Einkaufstage (z. B. Samstag fürs Meal Prep, Mittwoch frisch): nach Einkaufstag gegliedert.
 */
export function shoppingPage(plan: WeekPlan, items: ShoppingItem[], profile: Profile) {
  const basics = items.filter((i) => i.basic).map((i) => i.name);
  const buy = items.filter((i) => !i.basic && i.needsPurchase);
  const trips = groupByTrip(buy);
  let body: string;
  if (trips.length > 1) {
    body = trips
      .map(
        (g) =>
          `<h3>${esc(g.title)}</h3>${g.sub ? `<div class="muted">${esc(g.sub)}</div>` : ''}${g.rows
            .map((r, i) => (i === 0 || g.rows[i - 1].it.aisle !== r.it.aisle ? `<h4>${esc(r.it.aisle)}</h4>` : '') + itemHtml(r.it, r.part))
            .join('')}`,
      )
      .join('');
  } else {
    const groups = new Map<string, ShoppingItem[]>();
    for (const it of buy) groups.set(it.aisle, [...(groups.get(it.aisle) ?? []), it]);
    body = (trips[0] ? `<h3>${esc(trips[0].title)}</h3>${trips[0].sub ? `<div class="muted">${esc(trips[0].sub)}</div>` : ''}` : '') +
      [...groups.entries()].map(([g, list]) => `<h4>${esc(g)}</h4>${list.map((it) => itemHtml(it)).join('')}`).join('');
  }
  const rules = rulesOf(profile);
  return `<section class="page">${header('Einkaufsliste', plan)}${profile.people > 1 ? `<p class="muted">Für ${profile.people} Personen.</p>` : ''}<div class="cols shop">${body || '<p>Nichts zu kaufen.</p>'}</div>
${basics.length ? `<p class="muted">Vermutlich zu Hause: ${basics.map(esc).join(', ')}</p>` : ''}${rules.strictGluten ? `<div class="note">${esc(GLUTEN_NOTE)}</div>` : ''}</section>`;
}

function mealPrepPage(plan: WeekPlan, recipes: Record<string, Recipe>, profile: Profile) {
  const mp = mealPrepPlan(plan, recipes, profile);
  const sessions = mp.sessions
    .map(
      (s) => `<h2>${esc(s.title)} <span class="muted">· ${esc(s.minutesText)}</span></h2>${s.tasks
        .map(
          (t) => `<div class="box"><h3>${esc(t.recipe.title)} – ${esc(amountText(t.recipe, t.totalServings))}</h3>
<div class="cols"><ul>${t.ingredients.map((i, k) => `${t.ingredients.some((x) => x.group) && (k === 0 || (t.ingredients[k - 1].group ?? '') !== (i.group ?? '')) ? `<li class="grp"><b>${esc(i.group || 'Weitere Zutaten')}</b></li>` : ''}<li>${noFixedAmount(i.unit) ? esc(fmtIngredientLine(i)) : `${esc(fmtAmount(i.amount, i.unit, i.rangeMin))} ${esc(i.name)}`}${i.note ? ` <span class="muted">(${esc(i.note)})</span>` : ''}</li>`).join('')}</ul></div>
<ol>${t.steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>
<div>${t.labels.map((l) => `<span class="label"><b>${esc(l.text)}</b><br>${esc(l.storage)} – ${esc(l.hint)}</span>`).join('')}</div></div>`,
        )
        .join('')}`,
    )
    .join('');
  const fresh = mp.fresh.length
    ? `<h2>Frisch zubereiten</h2><ul>${mp.fresh.map((f) => `<li>${DAY_SHORT[f.day]}: ${esc(f.recipe.title)} (${fmtNum(f.servings, 1)} Port.)</li>`).join('')}</ul>`
    : '';
  return `<section class="page">${header('Meal Prep', plan)}${sessions || '<p>Keine Meal-Prep-Chargen geplant.</p>'}${fresh}
<h2>Lebensmittelsicherheit</h2><ul>${mp.safety.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
${mp.histamineNote ? `<div class="note">${esc(mp.histamineNote)}</div>` : ''}</section>`;
}

export function printHtml(
  pages: PrintPage[],
  plan: WeekPlan,
  recipes: Record<string, Recipe>,
  profile: Profile,
  items: ShoppingItem[],
): string {
  const rules = rulesOf(profile);
  const parts = pages.map((p) =>
    p === 'week' ? weekPage(plan, recipes, profile) : p === 'recipes' ? recipesPage(plan, recipes, profile) : p === 'shopping' ? shoppingPage(plan, items, profile) : mealPrepPage(plan, recipes, profile),
  );
  const foot = [rules.celiac ? CELIAC_NOTE : '', rules.histamine !== 'off' ? HISTAMINE_DISCLAIMER : ''].filter(Boolean);
  if (foot.length && parts.length) parts[parts.length - 1] = parts[parts.length - 1].replace('</section>', `<p class="muted">${foot.map(esc).join('<br>')}</p></section>`);
  return `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><title>Prepmeup – ${esc(weekLabel(plan.weekStart))}</title><style>${CSS}</style></head><body>${parts.join('')}</body></html>`;
}


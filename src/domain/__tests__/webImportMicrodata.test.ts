import fs from 'fs';
import path from 'path';
import { parseRecipeHtml } from '../webImport';

// Aufbau wie bei rezeptwelt.de: Zutat in mehrere <span> geteilt (Menge, Einheit, Name, Zusatz)
it('Microdata: Zutaten aus mehreren <span> vollständig übernommen', () => {
  const html = fs.readFileSync(path.join(__dirname, 'fixtures/microdata-spans.html'), 'utf8');
  const d = parseRecipeHtml(html, 'https://www.rezeptwelt.de/x');
  expect(d.ingredients).toHaveLength(10);
  const show = d.ingredients.map((i) => [i.amount, i.unit, i.name]);
  expect(show[0]).toEqual([250, 'g', expect.stringMatching(/^Brokkoli/)]);
  expect(show[1][0]).toBe(1);
  expect(show[1][2]).toMatch(/Paprika/);
  expect(show[7]).toEqual([1.5, 'TL', 'Senf']);
  expect(show[9]).toEqual([0.5, 'TL', 'Pfeffer']);
  expect(d.steps[0]).toMatch(/Alle Zutaten in den Mixtopf/);
});

it('Microdata: Portionen, Kräutersalz, Pinienkerne, Senf', () => {
  const html = fs.readFileSync(path.join(__dirname, 'fixtures/microdata-spans.html'), 'utf8').replace('<h3>Zutaten</h3>', '<span itemprop="recipeYield"> 6 </span><span> Portion/en</span><h3>Zutaten</h3>');
  const d = parseRecipeHtml(html, 'https://www.rezeptwelt.de/x');
  expect(d.servings).toBe(6);
  const by = (n: string) => d.ingredients.find((i) => i.name.includes(n))!.foodId;
  expect(by('Kräutersalz')).toBe('gewuerz');
  expect(by('Pinienkerne')).toBe('pinienkerne');
  expect(by('Senf')).toBe('senf');
});

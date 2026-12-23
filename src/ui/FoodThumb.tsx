import React, { useMemo } from 'react';
import { View } from 'react-native';
import { PhotoChain } from './RecipePhoto';
import { allPhotos } from '../domain/photos';
import { rng } from '../domain/dates';
import { FOOD_BY_ID, Food } from '../domain/foods';
import { ingredientNutrition } from '../domain/nutrition';
import { Recipe } from '../domain/types';
import { C, shadow } from './theme';

/**
 * Kleine Gericht-Vorschau: eigenes Foto, sonst ein appetitlich angerichteter Teller,
 * der aus den echten Zutaten des Rezepts (Farbe, Menge, Art) gezeichnet wird.
 */
export function FoodThumb({ recipe, size = 72, radius }: { recipe: Pick<Recipe, 'id' | 'photoUri' | 'photoCandidates' | 'ingredients' | 'category' | 'title'>; size?: number; radius?: number }) {
  const br = radius ?? Math.round(size * 0.26);
  const plate = <Plate recipe={recipe} size={size} radius={br} />;
  // Hauptbild wie überall: Titelbild, sonst erstes vorhandenes Foto (Wochenplan, Heute, Meal Prep, Favoriten)
  const uris = allPhotos(recipe);
  if (uris.length) return <PhotoChain uris={uris} style={{ width: size, height: size, borderRadius: br, backgroundColor: C.sandDeep }} label={`Foto: ${recipe.title}`} fallback={plate} />;
  return plate;
}

type Piece = { x: number; y: number; w: number; h: number; r: number; rot: number; color: string; border?: string };

const BG = ['#E4D5CC', '#F7D2E1', '#D7E0EA', '#EADFD8'];

function shade(hex: string, k: number) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  const r = ch((n >> 16) & 255);
  const g = ch((n >> 8) & 255);
  const b = ch(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

function Plate({ recipe, size, radius }: { recipe: Pick<Recipe, 'id' | 'ingredients' | 'category' | 'title'>; size: number; radius: number }) {
  const model = useMemo(() => buildPlate(recipe, size), [recipe, size]);
  const plate = size * 0.88;
  const off = (size - plate) / 2;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`Vorschau: ${recipe.title}`}
      style={{ width: size, height: size, borderRadius: radius, backgroundColor: model.bg, overflow: 'hidden' }}
    >
      {/* Leinen-Serviette */}
      <View style={{ position: 'absolute', width: size * 0.5, height: size * 1.3, left: -size * 0.18, top: -size * 0.15, backgroundColor: 'rgba(255,255,255,0.35)', transform: [{ rotate: '18deg' }] }} />
      <View style={[{ position: 'absolute', left: off, top: off, width: plate, height: plate, borderRadius: plate / 2, backgroundColor: '#FFFFFF', borderWidth: Math.max(1, size * 0.012), borderColor: '#EFE6E0' }, size >= 64 ? shadow : null]} />
      <View
        style={{
          position: 'absolute',
          left: size / 2 - model.baseR,
          top: size / 2 - model.baseR,
          width: model.baseR * 2,
          height: model.baseR * 2,
          borderRadius: model.baseR,
          backgroundColor: model.base,
          borderWidth: Math.max(1, size * 0.01),
          borderColor: shade(model.base, 0.92),
        }}
      />
      {model.pieces.map((p, i) => (
        <View
          key={i}
          style={{
            position: 'absolute',
            left: p.x - p.w / 2,
            top: p.y - p.h / 2,
            width: p.w,
            height: p.h,
            borderRadius: p.r,
            backgroundColor: p.color,
            borderWidth: p.border ? Math.max(0.5, size * 0.008) : 0,
            borderColor: p.border,
            transform: [{ rotate: `${p.rot}deg` }],
          }}
        />
      ))}
      {/* Glanzlicht */}
      <View style={{ position: 'absolute', left: size * 0.22, top: size * 0.16, width: size * 0.16, height: size * 0.05, borderRadius: size, backgroundColor: 'rgba(255,255,255,0.55)', transform: [{ rotate: '-30deg' }] }} />
    </View>
  );
}

function buildPlate(recipe: Pick<Recipe, 'id' | 'ingredients' | 'category'>, size: number) {
  const rand = rng(recipe.id + '|plate');
  const items = recipe.ingredients
    .map((i) => {
      const food: Food | undefined = i.foodId ? FOOD_BY_ID[i.foodId] : undefined;
      const g = ingredientNutrition(i).grams ?? (i.amount ? 30 : 15);
      return { food, g, name: i.name };
    })
    .filter((x) => x.food && x.food.kind !== 'spice' && x.food.id !== 'wasser' && x.food.id !== 'olivenoel' && x.food.id !== 'backpulver');
  // Basis: Getreide / Milchprodukt / Suppe mit größter Menge
  const baseCand = items
    .filter((x) => x.food!.kind === 'grain' || x.food!.kind === 'dairy')
    .sort((a, b) => b.g - a.g)[0];
  const soup = recipe.category === 'Suppe & Curry';
  const top = items.filter((x) => x !== baseCand).sort((a, b) => b.g - a.g).slice(0, 6);
  let base = baseCand ? baseCand.food!.color : '#F1E9DF';
  if (soup && top[0]) base = top[0].food!.color;
  const baseR = size * (soup ? 0.34 : 0.32);
  const cx = size / 2;
  const cy = size / 2;
  const pieces: Piece[] = [];
  const total = top.reduce((a, x) => a + Math.sqrt(x.g), 0) || 1;
  let angle = rand() * Math.PI * 2;
  for (const it of top) {
    const f = it.food!;
    const share = Math.sqrt(it.g) / total;
    const span = share * Math.PI * 2;
    const count = Math.max(2, Math.min(soup ? 3 : 7, Math.round(share * (soup ? 6 : 16))));
    for (let k = 0; k < count; k++) {
      const a = angle + span * ((k + 0.5) / count) + (rand() - 0.5) * span * 0.3;
      const dist = baseR * (soup ? 0.35 + rand() * 0.45 : 0.25 + rand() * 0.6);
      const x = cx + Math.cos(a) * dist;
      const y = cy + Math.sin(a) * dist;
      const kind = f.kind;
      let w = size * 0.11;
      let h = size * 0.11;
      let r = w / 2;
      if (kind === 'protein') {
        w = size * (0.15 + rand() * 0.05);
        h = size * (0.1 + rand() * 0.03);
        r = size * 0.035;
      } else if (kind === 'veg' || kind === 'legume') {
        w = size * (0.09 + rand() * 0.05);
        h = size * (0.07 + rand() * 0.04);
        r = size * 0.03;
      } else if (kind === 'fruit') {
        w = h = size * (0.075 + rand() * 0.04);
        r = w / 2;
      } else if (kind === 'fat') {
        w = h = size * 0.045;
        r = w / 2;
      } else if (kind === 'grain' || kind === 'dairy') {
        w = size * 0.12;
        h = size * 0.08;
        r = h / 2;
      }
      pieces.push({ x, y, w, h, r, rot: rand() * 180, color: f.color, border: shade(f.color, 0.82) });
    }
    angle += span;
  }
  // Kräuter-Topping
  if (recipe.ingredients.some((i) => i.foodId === 'petersilie')) {
    for (let k = 0; k < 6; k++) {
      const a = rand() * Math.PI * 2;
      const d = baseR * rand() * 0.8;
      pieces.push({ x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d, w: size * 0.035, h: size * 0.02, r: size * 0.01, rot: rand() * 180, color: '#3F7D3A' });
    }
  }
  const bg = BG[Math.floor(rand() * BG.length)];
  return { base, baseR, pieces, bg };
}

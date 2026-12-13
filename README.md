# Prepmeup

Prepmeup ist eine fröhliche App im LA-Beach-Look (Meer-Türkis, Strand-Beige, zartes Rosa) für Meal Prep, Rezepte und Wochenplanung für iPhone, iPad und Android (eine Codebasis: Expo SDK 58, React Native, TypeScript). Alles läuft lokal und offline, ein Konto braucht es nicht.

| Smartphone | iPad (quer) |
| --- | --- |
| ![Woche](docs/screenshots/01-woche-phone.png) | ![iPad](docs/screenshots/07-ipad-quer.png) |

## Starten

```bash
npm install
npx expo start
```

- **iPhone/iPad:** Expo Go aus dem App Store installieren und den QR-Code im Terminal mit der Kamera scannen. Alle verwendeten Module (Fotos, Zwischenablage, Speicher) sind in Expo Go enthalten.
- **Android:** Expo Go aus dem Play Store installieren und den QR-Code in Expo Go scannen.
- **Eigene App bauen (App Store / TestFlight / APK):** `npx eas-cli@latest build -p ios` bzw. `-p android`. Der Anzeigename ist „Prepmeup“, das Bundle heißt `app.prepmeup`.
- **Im Browser zum Ausprobieren:** `npx expo start --web`

Prüfen:

```bash
npm test                                         # Logik- und Ablauf-Tests (Jest)
npm run typecheck
npx expo export --platform web && node e2e/flow.e2e.js   # Klick-Durchlauf im Browser (Playwright)
```

## Web-App (GitHub Pages)

Bei jedem Push auf `main` baut `.github/workflows/pages.yml` die Web-Version, führt vorher Typecheck und Tests aus und veröffentlicht sie unter `https://<github-name>.github.io/<repository>/`.

1. Einmalig auf GitHub unter **Settings → Pages → Build and deployment → Source** „**GitHub Actions**“ auswählen.
2. Pushen (oder unter **Actions** den Workflow manuell starten).
3. Auf iPhone/iPad die Adresse in **Safari** öffnen → **Teilen** → **Zum Home-Bildschirm**. Auf Android in Chrome: Menü → **App installieren**.

Die Web-App startet im Vollbild mit eigenem Icon und funktioniert nach dem ersten Öffnen auch offline. Daten liegen im Speicher des Browsers auf dem Gerät. Wer die Website-Daten in Safari löscht, löscht auch die Rezepte.

Lokal mit Unterpfad testen: `EXPO_BASE_URL=/prepmeup npx expo export --platform web`.

## Aufbau

| Bereich | Datei |
| --- | --- |
| Nährwerttabelle & Zutatenerkennung | `src/domain/foods.ts` |
| Protein-, Obst- und Gemüseberechnung, Portionen | `src/domain/nutrition.ts`, `src/domain/protein.ts` |
| Automatischer Wochenplan, Tagesbilanz, Ergänzungsvorschlag | `src/domain/planner.ts` |
| Einkaufsliste, Einheiten, Vorrat, Packungen, Reste | `src/domain/shopping.ts`, `src/domain/units.ts` |
| Instagram-Link und Caption-Parser | `src/domain/instagram.ts` |
| Text zum Teilen | `src/domain/shareText.ts` |
| Gespeicherter Zustand (AsyncStorage) | `src/store/store.ts` |
| Oberfläche (Tabs / iPad-Seitenleiste, Ansichten, Dialoge) | `src/ui/` |

Die Navigation ist bewusst eigenständig gehalten statt mit Expo Router umgesetzt. So kann dieselbe Ansicht am Smartphone als Tab-Leiste und auf dem iPad als Seitenleiste mit Detailansicht erscheinen.

## Fachliche Grundlagen

- **Proteinziel:** Körpergewicht (kg) × Faktor nach den DGE-Referenzwerten. Der Faktor beträgt 0,8 g/kg von 19 bis unter 65 Jahren und gilt für Frauen und Männer gleich. Ab 65 Jahren sind es 1,0 g/kg, bei Jugendlichen 0,8 bzw. 0,9 g/kg. In der Schwangerschaft gelten 0,9 g/kg im 2. und 1,0 g/kg im 3. Trimester, in der Stillzeit 1,2 g/kg. Der Rechenweg steht im Profil. Ein manuelles Ziel bleibt bei Profiländerungen aktiv.
- **Rezeptprotein:** Summe der Zutatenwerte geteilt durch die Rezeptportionen. Mengen in EL, TL und Stück werden über hinterlegte Gewichte geschätzt und als Schätzwert markiert. Fehlende Werte machen die Bilanz „vorläufig“, und die fehlenden Werte werden benannt. Korrekturen sind pro Zutat (je 100 g) oder pro Portion möglich.
- **Nährwertquelle:** gerundete Richtwerte je 100 g, angelehnt an den Bundeslebensmittelschlüssel (BLS) und USDA FoodData Central (`src/domain/foods.ts`).
- **Obst & Gemüse:** Standardziele sind 400 g Gemüse und 250 g Obst am Tag nach DGE „5 am Tag“, beide einstellbar. Hülsenfrüchte zählen zum Gemüse, Kartoffeln nicht.

## Daten & Geräte

Rezepte, Fotos, Wochenpläne, Vorräte, Packungsgrößen, Haken und Einstellungen liegen nur auf dem jeweiligen Gerät. Fotos werden ins Dokumentenverzeichnis der App kopiert. **Zwischen Geräten wird nichts synchronisiert.** Rezepte, Wochenpläne und Einkaufslisten lassen sich als Text über das System-Teilen-Menü weitergeben.

## Instagram-Import

- Funktioniert immer: Link einfügen (auch direkt aus der Zwischenablage), dann Caption oder Transkript einfügen. Daraus entsteht ein bearbeitbarer Entwurf. Fehlende oder unklare Mengen werden markiert und nie erfunden. Ein reiner Link lässt sich als Rezeptidee speichern.
- Deep Link: `prepmeup://import?url=<Instagram-Link>` öffnet den Import mit dem Link.
- **Braucht eine externe Einrichtung:**
  - *Plattformzugriff:* Instagram gibt Captions nur über die Meta-oEmbed-API heraus, und dafür braucht es eine von Meta freigegebene App. Wer ein Token in `EXPO_PUBLIC_IG_OEMBED_TOKEN` hinterlegt, bekommt den Text automatisch vorausgefüllt. Ohne Token wird nichts abgerufen.
  - *„Teilen“ direkt aus Instagram:* Dafür braucht es eine iOS-Share-Extension bzw. einen Android-Share-Intent, also eine native Einrichtung (z. B. das Paket `expo-share-intent`) und einen Development-Build statt Expo Go. Die App wertet geteilten Text bereits aus, sobald er als `prepmeup://import?text=…` ankommt.

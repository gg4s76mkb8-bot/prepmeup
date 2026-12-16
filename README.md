# Prepmeup

Prepmeup ist eine App für Meal Prep, Rezepte und Wochenplanung für iPhone, iPad und Android (eine Codebasis: Expo SDK 58, React Native, TypeScript). Die Ernährungslogik folgt verbindlich dem Dokument „Prepmeup – Ernährungsbriefing“. Alles läuft lokal und offline, ein Konto braucht es nicht.

| Woche (Briefing-Profil) | Rezepte mit Vorschaubildern | iPad (quer) |
| --- | --- | --- |
| ![Woche](docs/screenshots/13-woche-briefing.png) | ![Rezepte](docs/screenshots/11-rezepte-vorschau.png) | ![iPad](docs/screenshots/07-ipad-quer.png) |

| Profil & Regeln | Import mit Prüfung |
| --- | --- |
| ![Profil](docs/screenshots/10-profil-regeln.png) | ![Import](docs/screenshots/12-import-pruefung.png) |

## Marke & Design-Tokens

Die Markenfarben sind zentral in `src/ui/theme.ts` (`BRAND`, `T`, `C`) hinterlegt und werden auf allen Screens für Smartphone und iPad genutzt. Die Aufteilung ist etwa 60/30/10.

| Token | Farbe | Einsatz |
| --- | --- | --- |
| Soft Linen | `#ECE1DB` | Hintergründe, ruhige Flächen |
| Harbor Navy | `#214669` | Logo, Überschriften, Navigation, primäre Buttons (Text darauf weiß) |
| Candy Pink | `#F275A6` | Highlights, aktive Elemente, Akzente (Text darauf dunkel) |

- **Kontraste (WCAG AA):**
  - Navy auf Linen: 7,6 : 1.
  - Weiß auf Navy: 9,8 : 1.
  - Dunkles Ink auf Pink: über 5 : 1.
  - Rosa wird nie als Textfarbe auf hellem Grund verwendet.
- **Barrierearmut:**
  - Status wird nie allein über Farbe vermittelt, sondern immer zusätzlich über Icon und Text.
  - Tippflächen sind mindestens 44 pt groß.
  - Bedienelemente haben Screenreader-Labels.
- **Typografie:** Plus Jakarta Sans (`@expo-google-fonts/plus-jakarta-sans`).
- **Vorschaubilder:** Rezeptkarten zeigen kleine Bilder (`src/ui/FoodThumb.tsx`). Ist ein eigenes Foto vorhanden, wird es angezeigt. Sonst entsteht automatisch eine Teller-Illustration aus den Farben der Zutaten.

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
| Ernährungsregeln (Gluten, Histamin, Schwein, gesperrte Zutaten, Allergene) | `src/domain/rules.ts` |
| Referenzwerte, Quellen, Mikronährstoffe | `src/domain/references.ts` |
| Automatischer Wochenplan, Tagesbilanz, Ergänzungsvorschlag | `src/domain/planner.ts` |
| Meal Prep am Sonntag, Etiketten, Sicherheitsregeln | `src/domain/mealprep.ts` |
| Druckansicht DIN A4 | `src/domain/print.ts` |
| Einkaufsliste, Einheiten, Vorrat, Packungen, Reste | `src/domain/shopping.ts`, `src/domain/units.ts` |
| Instagram-Link und Caption-Parser | `src/domain/instagram.ts` |
| Text zum Teilen | `src/domain/shareText.ts` |
| Gespeicherter Zustand (AsyncStorage) | `src/store/store.ts` |
| Oberfläche (Tabs / iPad-Seitenleiste, Ansichten, Dialoge) | `src/ui/` |

Die Navigation ist bewusst eigenständig gehalten statt mit Expo Router umgesetzt. So kann dieselbe Ansicht am Smartphone als Tab-Leiste und auf dem iPad als Seitenleiste mit Detailansicht erscheinen.

## Fachliche Grundlagen (Ernährungsbriefing)

Alle Regeln gelten systemübergreifend und an denselben Stellen im Code. Betroffen sind die automatische Wochenplanung, der Import, der Rezepteditor, die Portionsberechnung, Meal Prep, die Einkaufsliste und der Export. Die Abnahmekriterien des Briefings sind als automatisierte Tests umgesetzt (`src/domain/__tests__/briefing.test.ts`), dazu kommt der Klick-Durchlauf `e2e/flow.e2e.js`.

- **Profil:**
  - Neutrale Voreinstellung: 0,8 g/kg.
  - Das Beispielprofil aus dem Briefing lässt sich mit einem Tipp übernehmen: weiblich, 185 cm, 70 kg, 2,0 g/kg = 140 g Protein, 600 g Gemüse, 250 g Obst, streng glutenfrei, streng histaminarm, kein Schwein, Milchprodukte möglichst pflanzlich.
  - Alle Werte bleiben anpassbar.
- **Protein:**
  - Berechnung: Gewicht × frei wählbarer Faktor. Voreinstellungen reichen von 0,8 g/kg (geringe Aktivität) bis 1,4–2,0 g/kg (Krafttraining).
  - Das Geschlecht allein legt den Faktor nicht fest. Der Rechenweg wird angezeigt.
  - Für Schwangerschaft, Stillzeit, Nierenerkrankung und Ähnliches gibt es keine automatische Empfehlung, nur den Hinweis auf ärztliche Abklärung.
  - Die Verteilung auf die Mahlzeiten ist gewichtet, standardmäßig 35/40/40/25 g.
  - Toleranz ±10 g pro Tag. Geprüft wird jeder Tag und der Wochendurchschnitt, Abweichungen erscheinen als Text („11 g unter dem Ziel“).
- **Energie:** Mifflin-St Jeor als optionale, gekennzeichnete Schätzung oder als manueller Wert. Es gibt kein automatisches Defizit.
- **Gemüse, Obst, Ballaststoffe:**
  - Gemüse wird separat gezählt (Kartoffeln und Obst ausgenommen).
  - Ballaststoffziel ca. 30 g.
  - Eisen, Calcium, Magnesium, Zink, Folat, B12, Vitamin D und Omega-3 werden berücksichtigt, ohne Supplementempfehlung.
- **Gluten (strenger Filter):**
  - Weizen, Dinkel, Einkorn, Emmer, Roggen und Gerste sind ausgeschlossen.
  - Hafer nur mit Kennzeichnung „glutenfrei“. Brühen, Gewürzmischungen, Saucen und Proteinpulver müssen bestätigt werden.
  - Unbekannte Zutaten werden nie als sicher freigegeben.
  - Hinweise auf Kreuzkontamination und auf die EU-Grenze von ≤ 20 mg/kg (VO (EU) 828/2014) werden angezeigt.
- **Histamin:**
  - Jede Zutat hat einen Status: verträglich, unklar oder unverträglich. Er lässt sich individuell überschreiben.
  - „Unverträglich“ wird ausgeschlossen. „Unklar“ wird markiert und im strengen Modus nicht automatisch eingeplant.
  - Ein Disclaimer weist auf ärztliche Abklärung hin.
- **Weitere Ausschlüsse:**
  - Schwein und individuell gesperrte Zutaten werden ausgeschlossen.
  - Regeln werden nie still gelockert. Fehlt ein passendes Rezept, sagt die App das und lässt den Platz frei.
- **Wochenplanung:** 7 Tage mit Frühstück, Mittag, Abend und Snack. Bevorzugt werden pflanzliche Milchprodukte, wenig Zucker, saisonale Zutaten und Eisenquellen.
- **Meal Prep (Sonntag):**
  - Sessions mit skalierten Zutaten, Etiketten („Mo · Mittagessen · … · 1 Portion“) und Lagerort.
  - Haltbarkeit: 1 Tag im Kühlschrank im Histaminmodus, sonst 2 Tage. Danach wird das Einfrieren empfohlen.
  - Dazu kommen fünf Sicherheitsregeln.
- **Einkaufsliste:**
  - Exakter Bedarf und optional gerundete Kaufmenge stehen getrennt.
  - Die Liste skaliert mit der Personenzahl und berücksichtigt den Vorrat.
  - Export für Bring! als Text (eine Zeile je Artikel, ohne Dubletten).
- **Druck:** Wochenplan, Rezepte, Einkaufsliste und Meal-Prep-Plan als DIN-A4-Seiten (`expo-print` auf dem Gerät, Druckdialog im Browser, auch „Als PDF sichern“).
- **Quellen:** DGE, BfR, VO (EU) 828/2014, VO (EU) 1169/2011, Mifflin-St Jeor (1990), Bundeslebensmittelschlüssel (BLS). Sie werden im Profil angezeigt.
- **Nährwerte:**
  - Nährwerte je 100 g sind gerundete Richtwerte.
  - Mengen in EL, TL und Stück werden geschätzt und gekennzeichnet.
  - Fehlende Werte oder Dichten werden benannt, nie erfunden.
- **Datenstand:** Ältere gespeicherte Daten werden beim Update migriert. Unveränderte Basisrezepte werden durch regelkonforme Fassungen ersetzt, eigene Rezepte bleiben unverändert.

## Daten & Geräte

Rezepte, Fotos, Wochenpläne, Vorräte, Packungsgrößen, Haken und Einstellungen liegen nur auf dem jeweiligen Gerät. Fotos werden ins Dokumentenverzeichnis der App kopiert. **Zwischen Geräten wird nichts synchronisiert.** Rezepte, Wochenpläne und Einkaufslisten lassen sich als Text über das System-Teilen-Menü weitergeben.

## Rezept-Import (Instagram, Text, Screenshot)

- Importierte Rezepte durchlaufen dieselben Regeln wie eigene. Eine Vorab-Prüfung erscheint schon im Import, die Live-Prüfung im Editor. Austauschzutaten werden sofort neu validiert.
- Ein Screenshot kann als Rezeptbild übernommen werden. Die App liest keinen Text aus Bildern, deshalb werden Zutaten mit Mengen eingetippt.

- Funktioniert immer: Link einfügen (auch direkt aus der Zwischenablage), dann Caption oder Transkript einfügen. Daraus entsteht ein bearbeitbarer Entwurf. Fehlende oder unklare Mengen werden markiert und nie erfunden. Ein reiner Link lässt sich als Rezeptidee speichern.
- Deep Link: `prepmeup://import?url=<Instagram-Link>` öffnet den Import mit dem Link.
- **Braucht eine externe Einrichtung:**
  - *Plattformzugriff:* Instagram gibt Captions nur über die Meta-oEmbed-API heraus, und dafür braucht es eine von Meta freigegebene App. Wer ein Token in `EXPO_PUBLIC_IG_OEMBED_TOKEN` hinterlegt, bekommt den Text automatisch vorausgefüllt. Ohne Token wird nichts abgerufen.
  - *„Teilen“ direkt aus Instagram:* Dafür braucht es eine iOS-Share-Extension bzw. einen Android-Share-Intent, also eine native Einrichtung (z. B. das Paket `expo-share-intent`) und einen Development-Build statt Expo Go. Die App wertet geteilten Text bereits aus, sobald er als `prepmeup://import?text=…` ankommt.

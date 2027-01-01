# Prepmeup

> **Less planning. More living.** · Deine Ernährung. Deine Familie. Dein Leben.

Prepmeup ist eine App für Meal Prep, Rezepte und Wochenplanung für iPhone, iPad und Android (eine Codebasis: Expo SDK 58, React Native, TypeScript). Die Ernährungslogik folgt verbindlich dem Dokument „Prepmeup – Ernährungsbriefing“ und den Erweiterungsbriefings (Teil 1 und 2): sichere Konten mit Synchronisierung zwischen Handy und iPad, Onboarding in Schritten, zwei Design-Modi, Prepmeup Family, Smart Recipe Adaptation, Events, Brotdosen, Sport, zentraler Kalender und Prep-Assistent.

Die App enthält **keine Demo- oder Beispielrezepte**. Rezepte entstehen durch Anlegen, Import oder den Rezept-Generator (gespeichert wird erst nach Bestätigung).

| Willkommen | Farbschema vor dem Start | Login in Harbor Blue |
| --- | --- | --- |
| ![Willkommen](docs/screenshots/00-willkommen.png) | ![Farbschema](docs/screenshots/00b-willkommen-harbor.png) | ![Login](docs/screenshots/00c-login.png) |

| Auswahlrädchen | Ziele (Mehrfachauswahl) | Wenig Fleisch | Maßeinheiten |
| --- | --- | --- | --- |
| ![Rädchen](docs/screenshots/01a-raedchen.png) | ![Ziele](docs/screenshots/01b-ziele-hauptziel.png) | ![Wenig Fleisch](docs/screenshots/01c-wenig-fleisch.png) | ![Einheiten](docs/screenshots/04b-einheiten.png) |

| Onboarding | Bedarf (transparent) | Heute | Harbor Blue Edition |
| --- | --- | --- | --- |
| ![Onboarding](docs/screenshots/01-onboarding.png) | ![Bedarf](docs/screenshots/02-bedarf.png) | ![Heute](docs/screenshots/03-heute.png) | ![Harbor Blue](docs/screenshots/07-harbor-blue.png) |

| Familie | Familienwoche | Familien-Einkauf | iPad (quer) |
| --- | --- | --- | --- |
| ![Familie](docs/screenshots/08-familie.png) | ![Familienwoche](docs/screenshots/09-familienwoche.png) | ![Einkauf](docs/screenshots/10-familie-einkauf.png) | ![iPad](docs/screenshots/11-ipad-quer.png) |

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
- **Startbildschirme (Willkommen, Login, Bestätigung):** Soft Linen, „Dein Look“ mit zwei Farbkreisen oben rechts, gestapelte Wortmarke „prep / meup.“ („me“ im dunklen Akzent), Claim und Subclaim, Markenbild (`assets/images/prepmeup-login.webp`, für Prepmeup generiertes Meal-Prep-Foto, 16:9, abgerundete Ecken, in beiden Farbschemata identisch; auch bei der Registrierung), weiße Eingabefelder ohne Rahmen, große Hauptaktion im Akzent, „Konto erstellen“ als Outline-Button, Fußzeile „Made for your everyday life.“
- **Onboarding:** Wortmarke links, Fortschrittsbalken in Segmenten, freundliche Überschriften („Erzähl uns von dir.“), Größe/Gewicht/Geburtsdatum als weiße Karten mit großem Auswahlrädchen und Leinen-Band, „Weiter“ als große Akzent-Schaltfläche.
- **Rezept prüfen/Detail:** Foto mit Quellen-Badge, großer Titel, Kategorie-Pillen mit Häkchen, Zeit und Portionen mit Symbolen, weiße Nährwertkarte (Protein groß mit Ring „% Tagesziel“, Eisen, Magnesium, Vitamin C, Omega-3, Energie, Ballaststoffe), Karte „An dein Profil anpassen“ mit Alternativen-Rädchen, Rezeptart als Pillen (gewählt in Navy mit Häkchen).
- **Typografie:** Plus Jakarta Sans (`@expo-google-fonts/plus-jakarta-sans`).
- **Vorschaubilder:** Rezeptkarten zeigen kleine Bilder (`src/ui/FoodThumb.tsx`). Ist ein eigenes Foto vorhanden, wird es angezeigt. Sonst entsteht automatisch eine Teller-Illustration aus den Farben der Zutaten.

### Rezeptbuch und Kennzeichnungen

- **Übersicht als Kartenraster:** Smartphone 1 Spalte, iPad 2–3 Spalten neben der Hauptnavigation; beim Öffnen ist kein Rezept vorausgewählt. Jede Karte zeigt Foto, Name, Kalorien und Protein mit Bezugsgröße („pro Portion“ bzw. bei Kuchen „pro Stück“), das Favoritenherz und bestätigte Badges „Glutenfrei“, „Vegan“ und „Laktosefrei“.
- **Eigene Detailseite** im Inhaltsbereich mit „Zurück zu Rezepten“ – Suche, Filter und Scrollposition bleiben erhalten.
- **Alternativen:** Der Button „Alternativen“ (zwei gegenläufige Pfeile) steht direkt über der Zutatenliste – in der Detailansicht und beim Import. Er blendet je Zutat das Austausch-Symbol ein; im Rädchen steht hinter jeder Option, was zutrifft, z. B. „Sojajoghurt (vegan, laktosefrei)“ oder „Weizenmehl (glutenhaltig)“. Gekennzeichnet wird nur, worin sich die Optionen unterscheiden und was aus den Zutatendaten eindeutig folgt (dieselben Regeln wie die Badges); Alternativen mit einem Allergen aus dem Profil werden nicht angeboten. Die Wahl wird sofort gespeichert (`src/domain/swaps.ts`): Zutat mit konkreter Bezeichnung und angepasster Menge, Zubereitung, Nährwerte, Tagesziel-%, Badges, Hinweise, Einkaufsliste, Wochenplan und Meal Prep nutzen die Alternative. Das Original bleibt im Rezept erhalten – je Zutat zurückwechseln oder „Originalrezept wiederherstellen“. Familienrezepte: Vorschau und eigene Variante wie bisher.
- **Schritte verschieben:** Beim Anlegen, Bearbeiten und im Import-Schritt „Prüfen“ hat jeder Zubereitungsschritt rechts einen Ziehgriff (drei Striche, Harbor Navy). Gedrückt halten und ziehen (Touch oder Maus) verschiebt den Schritt, die anderen rücken animiert zur Seite, die Nummerierung passt sich an; gespeichert wird die neue Reihenfolge. Nur der Griff startet das Ziehen – Scrollen und Texteingabe bleiben unverändert. Tastatur/Screenreader: Pfeiltasten bzw. Aktionen „nach oben/unten“ am Griff.
- **Mitwachsende Textfelder:** Zubereitungsschritte und lange Textfelder (z. B. Rezepttext beim Import) passen ihre Höhe automatisch dem Inhalt an – wachsen beim Schreiben, schrumpfen beim Kürzen und passen sich bei geänderter Breite (iPad drehen) an.
- **Anordnung der Detailseite:** vier Aktions-Icons oben rechts (Merken als Herz, Bearbeiten, Teilen, Als Meal Prep planen als Kalender – ohne Schriftzug, mit zugänglichem Namen) → Foto → Name → Badges → Zeit und Portionen → Protein (mit Ring „% Tagesziel“), Gemüse und Obst → Zutaten mit kompakten Hinweisen → Zubereitung → „Nährwerte“ (eingeklappt). Duplizieren, Für Personen anpassen und Mit Familie teilen stehen klein ganz unten.
- **Hinweise direkt bei den Zutaten** (`src/domain/hints.ts`), z. B. „Weizenmehl (glutenhaltig)“, „Milch (mit Laktose)“, „Parmesan (histaminhaltig)“. Unsichere Eigenschaften („ggf. mit Laktose“, „potenziell histaminreich“, „Angaben prüfen“) erscheinen bei passenden Einschränkungen im Profil und werden nie als verträglich gewertet; Allergien aus dem Profil stehen zuerst. Ein Austausch (⇄ an der Zutat) aktualisiert die Hinweise sofort.
- **Rezeptfotos dauerhaft** (`src/media/photos.ts`): Fotos werden verkleinert, unter einer eindeutigen ID im Medienspeicher abgelegt (lokal IndexedDB bzw. App-Dokumente, im Konto `users/{uid}/media`, für Familienrezepte `families/{fid}/media`) und im Rezept nur als `media:<id>` referenziert – nie als temporäre Bildadresse. Altfotos von Gerätepfaden werden automatisch übernommen. Nach Änderungen an `firestore.rules` die Regeln neu bereitstellen (`npx firebase-tools deploy --only firestore`).
- **Rezeptfotos entfernen** (Bearbeitungsmodus, `src/ui/sheets/RecipeEditor.tsx`, `src/domain/photos.ts`): Auf dem Titelbild und auf jedem weiteren Foto (z. B. Bildauswahl vom Web-Import) sitzt oben rechts ein kleines rundes „X“ (weiß, Navy-Symbol – passt zu Candy Pink und Harbor Blue; 34 px bzw. 26 px mit großzügiger Tippfläche) – nur im Bearbeitungsmodus, nie in der Rezeptansicht. Ohne Titelbild erscheint „+ Foto hinzufügen (optional)“; ein Rezept kann ohne Foto gespeichert werden. Entfernt wird erst mit „Speichern“ (Abbrechen behält die Fotos); die Löschung ist als `photoRemovedAt` markiert, damit sie auch auf anderen Geräten und nach dem Neustart gilt. Rezeptkarte, Detailseite und Wochenplan aktualisieren sich sofort.
- **Hauptbild** (`src/domain/photos.ts`: `allPhotos`, `mainPhoto`, `normalizePhotos`; Anzeige über `PhotoChain`/`FoodThumb`): Hauptbild ist das gewählte Titelbild, sonst das erste vorhandene Foto – einheitlich in Detailansicht, Rezeptübersicht, Favoriten, Wochenplan, Meal-Prep-Planung und Heute. Lässt sich ein Foto nicht laden, wird das nächste versucht; der gezeichnete Teller erscheint nur ohne ladbares Foto. Im Bearbeitungsmodus legt Antippen das Titelbild fest (dunkelblauer Rahmen, Hinweis „Titelbild“); wird es gelöscht, rückt das nächste Foto nach; neue Fotos werden ergänzt. Beim Speichern werden alle Fotos (importiert wie eigene) in den Medienspeicher übernommen und mit dem Konto synchronisiert. Ältere Rezepte mit Fotos, aber ohne Titelbild-Referenz werden beim Start automatisch korrigiert (Speicherversion 6) – ohne Fotos zu verlieren.
- **Rezept teilen** (`src/domain/shareText.ts`): nur Titel, Zutaten (mit Portionszahl der gewählten Menge), Zubereitung und Quelle – ohne Nährwerte, Merkmale, Lagerungs-, Allergen- oder Histaminhinweise.
- **Reiter „Woche“** (`src/ui/screens/WeekScreen.tsx`, `src/domain/weekOverview.ts`) – siehe Abschnitt „Wochenplan: erst planen, dann optimieren“.
- **Kalender-Symbole** (`src/ui/CalIcon.tsx`, `CAL_ICON` in `src/domain/calendar.ts`): Kalendereinträge zeigen links ein einheitliches Symbol in Harbor Navy (20 pt) – Mahlzeit Besteck, Meal Prep/Vorbereitung Timer, Einkauf Einkaufswagen, Sport Hantel, Events Kalender, Familienmahlzeit Personen, Schule & Kita Schule, Variante Verzweigung. Kalender, Heute und „Familie heute“ nutzen dieselbe Komponente; unbekannte Symbolnamen fallen auf ein Standardsymbol zurück, nie auf Text.
- **Rezept-Badges:** „Glutenfrei“, „Vegan“ und „Laktosefrei“ als die für Prepmeup erstellten PNG-Dateien (`assets/images/badges/`), über eine gemeinsame Komponente auf Karte und Detailseite – gleiche Höhe, Seitenverhältnis erhalten, Umbruch in die nächste Zeile, zugänglicher Name, in beiden Farbschemata identisch. Jedes Merkmal wird einzeln geprüft (z. B. laktosefreie Kuhmilch ⇒ „Laktosefrei“, aber nicht „Vegan“); eine Einstufung anhand der Zutaten ist keine Zertifizierung.
- **Manuelle Ernährungskennzeichnung** (Bearbeiten → „Ernährungskennzeichnung“, `src/domain/classify.ts`): Glutenfrei, Laktosefrei und Vegan lassen sich wählen oder entfernen. Automatisch erkannte und manuell gewählte Kennzeichnungen erscheinen als dasselbe Badge unter dem Rezeptnamen (Karte und Detailseite, gemeinsame Badge-Komponente) – ohne zusätzlichen Text-Tag; Mahlzeiten wie „Mittagessen“ bleiben separat. Gespeichert als `catOverrides` (ja/nein), bleibt bei Zutatenänderungen erhalten und wird nie stillschweigend überschrieben; entfernt heißt „nein“ und erscheint nicht wieder. Widerspricht eine Zutat (z. B. Eier bei „Vegan“), zeigt der Bearbeitungsmodus den Konflikt, und es erscheint kein Badge, bis er geklärt ist. Ältere Rezepte mit „Glutenfrei“/„Laktosefrei“/„Vegan“ als freiem Merkmal werden automatisch übernommen. Die Rezeptübersicht hat immer die Filter „Glutenfrei“, „Laktosefrei“ und „Vegan“; sie folgen den Badges.
- **Nur Bestätigtes sichtbar:** Übersicht, Detailseite und Import zeigen ausschließlich eindeutig zutreffende Merkmale; Unklares (z. B. Schokoladenstückchen ⇒ glutenfrei offen) erhält kein Badge. Eindeutige Einstufungen gelten immer (Eier ⇒ nicht vegan); nach Änderungen an den Zutaten wird neu eingestuft.
- **„Passt zu meinem Profil“** nutzt dieselbe Einstufung (`src/domain/fit.ts`): Ein offenes Merkmal zählt bei einer entsprechenden Unverträglichkeit nicht als Übereinstimmung.

| Smartphone: Karte | Detailseite | Bearbeiten |
| --- | --- | --- |
| ![Karte](docs/screenshots/14a-brownies-karte.png) | ![Detail](docs/screenshots/14b-brownies-detail.png) | ![Bearbeiten](docs/screenshots/14c-brownies-bearbeiten.png) |

![iPad Rezeptbuch](docs/screenshots/12-ipad-rezepte-quer.png)

| Badges auf der Detailseite | Umbruch auf schmaler Karte (320 px) | iPad hochkant |
| --- | --- | --- |
| ![Badges](docs/screenshots/15b-badges-detail.png) | ![Umbruch](docs/screenshots/15d-badges-umbruch-320.png) | ![iPad](docs/screenshots/15e-badges-ipad-hoch.png) |


### Kuchen: 1 Kuchen = 12 Stücke

Ist die Rezeptart „Kuchen“ automatisch erkannt oder manuell gewählt, gilt fest 1 Kuchen = 12 Stücke (`src/domain/cake.ts`). Rezeptansicht, Import und Bearbeiten zeigen „1 Kuchen · 12 Stücke“ ohne Plus/Minus. Die Zutatenmengen gelten für den ganzen Kuchen und bleiben beim Umstellen erhalten. Alle Nährwerte pro Stück sind die Gesamtwerte ÷ 12 (gerundet erst in der Anzeige, beschriftet „pro Stück“), z. B. 2.400 kcal / 60 g Protein → 200 kcal / 5 g pro Stück. Bereits gespeicherte Kuchen (auch mit anderer Portionszahl, lokal, in der Familie oder per Synchronisierung) werden automatisch auf 12 Stücke umgestellt; manuelle Nährwerte werden dabei so umgerechnet, dass die Gesamtwerte gleich bleiben. Wird „Kuchen“ abgewählt, sind die üblichen Portionsregler wieder da.

### App-Icon passend zum Farbschema

Das Icon (abgerundetes Logofeld mit „p“ und Punkt auf Harbor Navy) gibt es in zwei Varianten, die sich nur in der Akzentfarbe unterscheiden: Candy Pink `#F275A6` und Ocean Blue `#5B91BF`. Beide entstehen aus demselben Skript (`python3 tools/icons/gen.py`), daher sind Form, Schrift, Rundungen und Abstände identisch.

| Candy Pink | Harbor Blue |
| --- | --- |
| ![Pink](public/apple-touch-icon.png) | ![Blau](public/apple-touch-icon-harbor.png) |

- **Web-App (iPhone, iPad, Android):** Manifest (`manifest.json` / `manifest-harbor.json`, gleiche App-ID), Apple-Touch-Icon und Favicon folgen dem aktiven Farbschema – vor dem Login der Auswahl „Dein Look“ (Gerätespeicher), danach der Design-Einstellung im Profil (`src/ui/webIcons.ts`). Ein kleines Skript in `public/index.html` setzt das passende Icon schon vor dem Laden der App. „Zum Home-Bildschirm hinzufügen“ übernimmt so automatisch das Icon des gewählten Schemas.
- **Bereits installiert:** iOS/iPadOS ändern Icons auf dem Home-Bildschirm nie nachträglich; Chrome auf Android nur gelegentlich. Wechselt man in der installierten App das Schema, erklärt ein Hinweis unter „Design-Modus“, wie das neue Icon durch Entfernen und erneutes Hinzufügen erscheint. Auf iPhone/iPad haben installierte Web-Apps einen eigenen Speicher – nach dem erneuten Hinzufügen einmal anmelden.
- **Native App (Expo):** nutzt das pinke Standard-Icon (`assets/icon.png`); `assets/icon-harbor.png` liegt bereit. Ein Icon-Wechsel innerhalb der nativen App bräuchte alternative App-Icons (eigenes natives Modul und Development-Build); iOS fragt dabei systembedingt per Hinweis nach.

### Farbschema schon vor dem Login

Willkommens-, Login-, Registrierungs- und Bestätigungsbildschirm zeigen oben rechts zwei runde Farbfelder (**Candy Pink** · **Ocean Blue**); die aktive Auswahl trägt einen kleinen Haken. Es gibt keinen zusätzlichen Pflichtschritt; der Claim bleibt in beiden Varianten.

- **Sofort:** Die ganze Oberfläche wechselt beim Tippen (Tokens in `theme.ts`, Neuaufbau über `App.tsx`).
- **Unabhängig vom Geschlecht:** Standard ist Candy Pink, die Wahl ist rein persönlich.
- **Vor dem Login:** Die Auswahl liegt im Gerätespeicher (`src/store/device.ts`, Schlüssel `prepmeup-device`), nicht im Konto.
- **Nach dem Login** (`resolveLoginTheme`, aufgerufen in `session.attach`):
  - Neuregistrierung: Die Auswahl wird automatisch ins Profil übernommen.
  - Bestehendes Konto: Das zuletzt im Profil gespeicherte Schema wird geladen.
  - Wurde auf dem Login-Bildschirm bewusst neu gewählt, gilt diese Wahl und wird ins Profil geschrieben.
- **Danach** ist das Profil maßgeblich: änderbar unter **Profil → App-Design**, über `users/{uid}/state/profile` geräteübergreifend synchronisiert. Das Gerät merkt sich das zuletzt genutzte Schema für den nächsten Login-Bildschirm.
- **Familie:** Jedes Familienmitglied hat ein eigenes Konto und damit ein eigenes Schema.
- **Lokaler Modus** (ohne Firebase): Die Wahl auf dem Willkommensbildschirm geht direkt ins Profil; der Design-Schritt im Onboarding ist damit vorausgewählt.

### Auswahlrädchen für Geburtsdatum, Größe und Gewicht

`src/ui/Wheel.tsx` stellt Rädchen im Stil der iPhone-Datumsauswahl bereit: vertikal scrollbar, Einrasten auf dem Wert, hervorgehobene Mitte, ausgeblendete Nachbarwerte, leichtes haptisches Feedback (`expo-haptics`, wo verfügbar), keine Tastatur nötig.

- **Geburtsdatum:** Tag · Monat · Jahr; das Alter steht direkt daneben und aktualisiert sich sofort.
- **Größe:** 1-cm-Schritte mit „cm“.
- **Gewicht und optionales Wunschgewicht:** ganze Kilogramm + Nachkommastelle (z. B. 69,5 kg) mit „kg“.
- **Kinderprofile:** altersgerechte Bereiche (Jahrgänge bis 18 Jahre, 2–150 kg, 45–200 cm); kein Wunschgewicht für Kinder.
- **Barrierearm:** Screenreader-Wischgesten (Rolle „adjustable“), Pfeiltasten im Browser, Antippen eines sichtbaren Werts.
- Protein- und Energiebedarf werden aus dem Gewicht berechnet und folgen jeder Änderung automatisch, solange kein manueller Zielwert gesetzt ist.

### Ernährungspräferenz „Wenig Fleisch“

- Eigene Auswahl im Onboarding und unter **Profil → Ernährungsvorlieben**, kombinierbar mit „Proteinreich“, „Zuckerarm“ usw.; auch für Kinderprofile.
- Optional: gewünschte Anzahl fleischhaltiger Mahlzeiten pro Woche (1–7, Standard 3).
- **Wochenplan** (`src/domain/lowMeat.ts`, `planner.ts`): überwiegend fleischlos, Fleisch höchstens im gewählten Umfang, aber nicht ausgeschlossen. Fleischlose Gerichte mit Hülsenfrüchten, Soja, Ei oder Fisch werden bevorzugt; der Proteinbedarf bleibt das Ziel (Portionen und Ergänzungen wie bisher).
- **Proteinalternativen** passend zu Allergien, Unverträglichkeiten und Ernährungsform (z. B. bei Sojaallergie kein Tofu, bei Ei-/Milchallergie kein Ei/Hüttenkäse).
- **Familiengerichte:** Für Personen mit „Wenig Fleisch“ schlägt die Rezeptanpassung eine fleischreduzierte Variante vor: halbe Fleischmenge plus gleich viel Protein aus einer passenden Alternative. Annehmen oder ablehnen wie jede Variante. Die Familienwoche begrenzt Fleischgerichte für diese Personen.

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

Die Web-App startet im Vollbild mit eigenem Icon und funktioniert nach dem ersten Öffnen auch offline. Mit Konto liegen die Daten zusätzlich in Firestore und sind auf allen Geräten gleich; im lokalen Modus nur im Browser-Speicher des Geräts.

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
| Import (Links, JSON-LD, Pinterest, Instagram, Textbereinigung) | `src/domain/webImport.ts`, `src/domain/instagram.ts` |
| Kategorien, Rezeptarten, Alternativen, Mikronährstoffe | `src/domain/classify.ts`, `alternatives.ts`, `micros.ts` |
| Text zum Teilen | `src/domain/shareText.ts` |
| Personen, Ziele, Unverträglichkeiten, Bedarf | `src/domain/person.ts`, `src/domain/needs.ts` |
| Eignung je Person, Smart Recipe Adaptation, Ausgleich | `src/domain/suitability.ts`, `src/domain/adaptation.ts`, `src/domain/balance.ts` |
| Familie, Rollen, Familienwoche | `src/domain/family.ts`, `src/domain/familyPlan.ts` |
| Events, Brotdosen, Sport, Kalender, Prep-Assistent, Rezept-Generator | `src/domain/events.ts`, `kids.ts`, `sport.ts`, `calendar.ts`, `generator.ts` |
| Gespeicherter Zustand (persönlich / Familie) | `src/store/store.ts`, `src/store/family.ts` |
| Konto, Sync-Engine, Familiendienst, Sicherheitsregeln | `src/sync/`, `firestore.rules` |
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

## Eigene Zutatenalternativen

| Button unter dem Rad | Neue Zutat anlegen | Übernommen |
| --- | --- | --- |
| ![Button](docs/screenshots/30-alternative-button.png) | ![Anlegen](docs/screenshots/32-alternative-anlegen.png) | ![Übernommen](docs/screenshots/33-alternative-uebernommen.png) |

In der Rezeptdetailansicht unter „Alternativen“ (`src/ui/OwnAltForm.tsx`, `src/domain/ownAlts.ts`):

- Unter dem bestehenden Auswahlrad steht dezent **„+ Eigene Alternative hinzufügen“**. Erst beim Antippen öffnet sich ein Eingabefeld. Jede erkannte Zutat hat jetzt eine Zeile, auch ohne eingebaute Alternative.
- **Zutatenerkennung während der Eingabe:** Vorschläge aus der Lebensmitteldatenbank und den eigenen Zutaten. Eine vorhandene Zutat wird direkt übernommen. Ist sie neu, wird sie angelegt mit Menge und Einheit (vorausgefüllt mit der Originalmenge), Nährwerten je 100 g (Protein, Energie, Kohlenhydrate, Fett) und den Eigenschaften glutenfrei, laktosefrei und vegan (jeweils Ja, Nein oder Unklar). Darunter steht die Prüfung gegen das eigene Verträglichkeitsprofil.
- **Nichts wird erfunden:** Steckt die Ausgangszutat im Namen („Feta laktosefrei“), werden ihre bekannten Angaben übernommen (Nährwerte als Vorschlag, Histamin, Allergene, Abteilung). Ein Hinweis im Namen wie „laktosefrei“ ändert nur diese Eigenschaft. Laktosefreier Feta bleibt gereifter Käse (Histamin wie Feta) und enthält Milcheiweiß. Ohne Grundlage bleiben Nährwerte unbekannt und Eigenschaften unklar. Die Summen werden dann als vorläufig markiert, die Labels nicht vergeben, und das Profil meldet „bitte prüfen“.
- **Dauerhaft gemerkt:** Die Alternative (Ausgangszutat → Zutat, inkl. Mengenanpassung und optionalem Zubereitungshinweis) erscheint künftig in jedem Rezept mit dieser Zutat im Rad, mit ★ markiert. Bei gleicher Eignung steht sie vor den eingebauten Vorschlägen und ist im Rad automatisch vorausgewählt, solange sie zum Profil passt. Bei Konflikten, z. B. Histamin bei laktosefreiem Feta, gibt es keine Vorauswahl. Eigene Zutaten und Alternativen werden über das Konto synchronisiert (`users/{uid}/ownfoods`, `users/{uid}/ownalts`).
- **Automatisch aktualisiert:** Zutatenliste, Menge und Einheit, Nährwerte und Protein, Verträglichkeiten und Labels mit Icons, Zubereitungstext, Wochenplan und Einkaufsliste. Eigene Zutaten sind vollwertige Lebensmittel der App. „Originalrezept wiederherstellen“ bleibt verfügbar.
- Lange Bezeichnungen werden im Rad zweizeilig und in der Zutatenliste vollständig umbrochen angezeigt.

Tests: `src/domain/__tests__/ownAlts.test.ts`, Emulatortest „Eigene Zutatenalternativen“ (zweites Gerät) und `npm run test:e2e-alternatives` (Smartphone, iPad, Harbor, Candy).

### Kennzeichnung im Zutatennamen

`src/domain/claims.ts`: Ausdrückliche Kennzeichnungen im Zutatennamen haben Vorrang vor der allgemeinen Einstufung der Grundzutat. Das gilt in jeder Schreibweise: „Feta laktosefrei“, „Laktosefreier Feta“, „Feta (laktosefrei)“, „Laktose-freie Milch“, „Glutenfreie Nudeln“, „Veganer Frischkäse“ usw. Verneinungen wie „nicht als glutenfrei gekennzeichnet“ werden erkannt.

- Jede Eigenschaft wird einzeln bewertet. Laktosefreier Feta bleibt Käse aus Milch: Milcheiweiß und Histamin wie Feta, nicht vegan.
- Bei veganen Varianten tierischer Produkte werden Nährwerte und Allergene der Grundzutat nicht übernommen.
- Die Erkennung sitzt zentral im wirksamen Lebensmittel einer Zutat (`foodOfIng`). Darüber laufen Badges, Ernährungskennzeichnungen, Verträglichkeiten, Warnungen, Zutatenhinweise, Rezeptfilter, Wochenplanung, Nährwerte und Einkaufsliste. „Feta laktosefrei“ ist dort ein eigener Artikel.
- Die Erkennung wirkt auch für bereits gespeicherte, importierte und manuell angelegte Rezepte, weil der Name bei jeder Bewertung neu gelesen wird.
- Eigene Zutaten mit der ausdrücklichen Angabe „Nein“ gelten als echter Widerspruch und behalten Vorrang vor dem Namen.
- Alles bleibt eine Kennzeichnung laut Zutat bzw. Nutzer, keine unabhängige Zertifizierung.

## Ernährungstagebuch mit Barcode-Scan

| Tagebuch | Produkt gefunden | Menge | iPad |
| --- | --- | --- | --- |
| ![Tagebuch](docs/screenshots/24-tagebuch.png) | ![Treffer](docs/screenshots/21-produkt-gefunden.png) | ![Menge](docs/screenshots/22-menge.png) | ![iPad](docs/screenshots/26-tagebuch-ipad-quer.png) |

Im Tab „Heute“ (`src/ui/diary/`, `src/domain/diary.ts`):

- **Protein-Karte** (Harbor Navy) mit erfasstem Protein, persönlichem Tagesziel aus dem Profil, pinkem Fortschrittsbalken und „Noch … g“. Darunter die erfasste **Energie** und – bei hinterlegtem Ziel – die verbleibenden kcal.
- **„Essen eintragen“** (Suche in eigenen Rezepten, gespeicherten Produkten und optional in Open Food Facts; auch Getränke in ml; neues Produkt anlegen) und **„Barcode scannen“**.
- **Tagebuch** mit Frühstück, Mittagessen, Abendessen und Snack. Ein pinker Haken markiert Erfasstes; geplante Mahlzeiten zeigen „Als gegessen eintragen“ und zählen erst nach Bestätigung zur Bilanz. Die geplante Menge ist vorausgefüllt und lässt sich anpassen; Kuchen auch in halben Stücken (1 Stück = 1/12). Ein Planeintrag ergibt höchstens einen Tagebucheintrag (feste ID), ein Doppeltipp erzeugt nichts doppelt.

**Einträge bearbeiten und löschen**

| Bearbeiten | Wischen | Gelöscht · Rückgängig |
| --- | --- | --- |
| ![Bearbeiten](docs/screenshots/29a-tagebuch-bearbeiten.png) | ![Wischen](docs/screenshots/29b-tagebuch-wischen.png) | ![Rückgängig](docs/screenshots/29c-tagebuch-geloescht.png) |

- Jede Mahlzeit listet ihre Einträge einzeln (Name · Menge, Protein · kcal). **Antippen** öffnet eine kompakte Bearbeitung: Menge, Einheit (g/ml ↔ Portionen mit änderbarer Portionsgröße; Rezepte in Portionen bzw. Stücken), Mahlzeit wechseln und „Eintrag löschen“. Das gilt für eigene Rezepte, als gegessen bestätigte Planmahlzeiten, Barcode-Produkte und manuell angelegte Lebensmittel.
- **Nach links wischen** zeigt ein rotes „Löschen“ mit Papierkorb (`src/ui/diary/SwipeRow.tsx`, PanResponder, funktioniert auch mit Maus), weites Wischen löscht direkt. Kein dauerhaft sichtbarer Papierkorb, kein Bestätigungsdialog: Danach erscheint „Eintrag gelöscht · Rückgängig“ (6 s), Rückgängig stellt den Eintrag mit allen Nährwerten wieder her. Bildschirmleser bieten „Löschen“ als Aktion an.
- Energie, Protein, Kohlenhydrate, Fett, Ballaststoffe und die Tagesziele werden sofort neu berechnet.
- **Tagebuch und Planung bleiben getrennt:** Löschen entfernt nur den Tagebucheintrag. Rezept, Wochenplan, Einkaufsliste und Produktkatalog bleiben unverändert; eine geplante Mahlzeit zeigt wieder „Als gegessen eintragen“, auch wenn in derselben Mahlzeit schon anderes erfasst ist.
- **Löschvermerk statt Entfernen:** Früher wurde der Eintrag lokal entfernt; schloss man die App vor dem Abgleich, war offline oder kam der Serverstand später an, brachte die Synchronisierung den alten Eintrag zurück. Jetzt erhält der Eintrag `deletedAt` mit neuem Zeitstempel, wird wie jede Änderung synchronisiert (neuester Stand gewinnt) und nirgends mehr angezeigt oder gezählt. Rückgängig setzt einen noch neueren Stand. Löschvermerke werden nach 60 Tagen entfernt und nicht exportiert.

**Barcode und Produktkatalog**

1. Scan (Kamera über `expo-camera`, EAN/UPC) oder manuelle Barcode-Eingabe. Ist der Barcode gespeichert, erscheinen Name und Werte sofort – ohne Anfrage an die Datenbank.
2. Sonst Abfrage bei **Open Food Facts** (nur der Barcode wird übertragen). Der Treffer mit Name, Marke und verfügbaren Nährwerten wird zur Bestätigung gezeigt.
3. Fehlt das Produkt oder fehlen Werte, öffnet sich ein kurzes Formular mit übernommenem Barcode und allen verfügbaren Daten.
4. Das bestätigte Produkt wird im **persönlichen Produktkatalog** gespeichert: genau ein Eintrag pro Barcode (als Text, führende Nullen bleiben), Name, Marke, Quelle, Bezug (100 g/100 ml), Energie, Protein, Kohlenhydrate, Fett, optional Ballaststoffe, Packungs- und Portionsgröße. Bestätigte manuelle Korrekturen haben Vorrang. Der Katalog wird über das Konto synchronisiert (`users/{uid}/products`, Tagebuch unter `users/{uid}/diary`).
5. Ohne Kamera oder bei unlesbarem Barcode: manuelle Eingabe oder Produktsuche.

**Mengen und Bilanz:** Werte pro 100 g/ml werden auf die konsumierte Menge umgerechnet (Joghurt 10 g Protein/100 g × 150 g = 15 g); Packung und Portion stehen als Mengenauswahl bereit. Jeder Eintrag speichert Datum, Mahlzeit, Menge und die für ihn berechneten Nährwerte. Spätere Änderungen an Produkt oder Rezept gelten nur für neue Einträge. Fehlende Werte gelten als unbekannt, die Summe wird dann als unvollständig („mind.“) gekennzeichnet.

Tests: `src/domain/__tests__/diary.test.ts` (Umrechnung, Kuchenstücke, Katalog, Open-Food-Facts-Parser), `diaryEdit.test.ts` (Menge/Einheit/Portionsgröße, Löschen, Rückgängig mit allen Werten, Plan und Katalog bleiben), Emulatortests „Ernährungstagebuch“ (zweites Gerät, Korrektur lässt frühere Einträge unverändert, Zugriffsschutz; gelöschte Einträge kommen nach Neustart bzw. auf dem zweiten Gerät nicht zurück) und `npm run test:e2e-diary` (alle Abläufe mit simulierter Datenbank, Smartphone, iPad, Harbor).

## Essen fotografieren (KI-gestütztes Ernährungstracking)

| Heute | Kurz prüfen | Eintragen | Dein Tag |
| --- | --- | --- | --- |
| ![Heute](docs/screenshots/110-heute-essen-fotografieren.png) | ![Prüfen](docs/screenshots/118-ki-ergebnis.png) | ![Eintragen](docs/screenshots/113-eintragen.png) | ![Dein Tag](docs/screenshots/114-dein-tag.png) |

| Analyse läuft | Bearbeiten | iPad | Harbor |
| --- | --- | --- | --- |
| ![Analyse](docs/screenshots/117-analyse-laeuft.png) | ![Bearbeiten](docs/screenshots/112-kurz-pruefen.png) | ![iPad](docs/screenshots/115-fotoanalyse-ipad-quer.png) | ![Harbor](docs/screenshots/116-fotoanalyse-harbor.png) |

*Das Tellerbild in den Screenshots ist eine gezeichnete Illustration aus dem Test, kein fremdes Foto.*

**Ablauf: Fotografieren → Analysieren → Kurz prüfen → Eintragen** (`src/ui/diary/MealPhoto.tsx`, `src/domain/mealPhoto.ts`)

- **Einstieg:** „Essen fotografieren“ auf „Heute“ neben „Essen eintragen“ und „Barcode scannen“, zusätzlich ein Kamera-Knopf bei Frühstück, Mittagessen, Abendessen und Snack sowie im Sheet „Essen eintragen“. Foto aufnehmen, aus der Galerie wählen oder weitere Fotos derselben Mahlzeit hinzufügen (bis 4, z. B. von oben und von der Seite).
- **Analyse:** Eine multimodale KI (Claude über den vorhandenen Bilderkennungs-Server `tools/vision-worker`, Modus `meal`) erkennt die **einzelnen Bestandteile** statt nur den Gerichtnamen – z. B. Lachsfilet 150 g (gebraten), Kartoffeln 200 g (gekocht), Brokkoli 180 g (gedünstet) – mit Mengenspanne, Zubereitung, Rolle (Gemüse, Obst, Sauce, Fett …), Sichtbarkeit und Sicherheit. Keine Texterkennung, keine simulierten Ergebnisse: Ohne Anmeldung oder ohne eingerichteten Server sagt die App das klar und bietet an, die Mahlzeit aus einzelnen Lebensmitteln zusammenzustellen.
- **Unsichtbares wird nie als sicher erkannt:** Bratöl, Butter, Zucker & Co. erscheinen nur als Vorschlag („Nicht sichtbar, aber möglich: Bratöl, ca. 5 g“) mit kurzer Rückfrage und zählen erst nach „Ja, mitrechnen“.
- **Nährwerte aus der Lebensmitteltabelle, nicht vom Modell:** Die erkannten Lebensmittel werden der Prepmeup-Tabelle zugeordnet (BLS/USDA-Richtwerte, `foods.ts`, `micros.ts`). Gegartes wird auf Rohgewicht umgerechnet, wo die Tabelle Rohwerte führt (gebratener Fisch/Fleisch ÷ 0,75, Nudeln ÷ 2,3, Reis ÷ 2,6); gekochte Kartoffeln und gekochter Reis haben eigene Einträge. Nur für Lebensmittel, die die Tabelle nicht kennt, gelten die Richtwerte der KI – als „KI-Schätzung“ gekennzeichnet. Fehlen Werte, bleibt der Wert „nicht bestimmbar“ bzw. die Summe ein „mind.“-Wert; unbekannt wird **nie als 0** gezählt. Alle Angaben tragen „ca.“.
- **Ergebnis:** Fotos oben, vier Hauptwerte (Protein, Energie, Gemüse, Obst – Gemüse/Obst nach Tellergewicht, Hülsenfrüchte zählen als Gemüse, Kartoffeln nicht), darunter die kompakte Liste. **Jeder Bestandteil einzeln antippen** öffnet nur seine Felder: Menge (± oder Eingabe), Lebensmittel austauschen, Zubereitung korrigieren, entfernen. Dazu „+ Lebensmittel“, „+ Öl“ (1 EL), „+ Butter“, „+ Dressing“, „+ Sauce“ und „Wie viel hast du gegessen?“ (alles, ¾, Hälfte, ¼).
- **„Möchtest du etwas ergänzen?“** – z. B. „Der Lachs wurde mit einem Esslöffel Olivenöl gebraten.“ „Neu berechnen“ wertet den Satz sofort auf dem Gerät aus (1 EL Olivenöl ≈ 14 g ersetzt den Öl-Vorschlag, „ohne Dressing“ entfernt, „nur die Hälfte gegessen“ setzt den Anteil); „Mit KI neu analysieren“ schickt Fotos und Hinweis erneut an die Bilderkennung.
- **Weitere Nährwerte** (eingeklappt): Kohlenhydrate, Fett, Ballaststoffe, Zucker, gesättigte Fettsäuren, Eisen, Magnesium, Calcium, Vitamin C, Vitamin B12, Vitamin D, Omega-3, Zink. Gesättigte Fettsäuren, B12 und Vitamin D sind neu in der Tabelle; bei angereicherten Produkten (Pflanzendrinks, Pflanzenjoghurt, Hefeflocken) bewusst ohne B12-/Vitamin-D-Wert, weil das je Produkt stark schwankt.
- **Prüfhinweise** zu Unverträglichkeiten und Ausschlüssen aus dem Profil (glutenfrei, laktosefrei, histaminarm, vegan, eigene Sperren) – dezent und als „bitte prüfen“: Ein Foto zeigt nicht, ob etwas glutenfrei ist.
- **Eintragen:** Die Mahlzeit wird nach Uhrzeit vorgeschlagen und ist änderbar. Ist für diese Mahlzeit ein Rezept geplant, fragt die App „Ist das diese Mahlzeit?“ – „Ja“ verknüpft den Fotoeintrag mit dem Planeintrag (feste ID, ersetzt einen schon eingetragenen Planeintrag statt ihn zu verdoppeln), „Nein, zusätzlich“ trägt beides ein. „Mahlzeit eintragen“ aktualisiert die Tagesbilanz sofort. Das Foto wird **nur auf Wunsch** dauerhaft gespeichert (Medienspeicher, mit dem Konto synchronisiert). Später antippen öffnet die Mahlzeit mit allen Bestandteilen wieder; Ändern und Löschen (mit Rückgängig) passen die Summen an.
- **Dein Tag:** Sobald etwas erfasst ist, vergleicht eine Karte Gegessenes (Tagebuch) und noch Geplantes (getrennt ausgewiesen) mit den **persönlichen** Zielen aus dem Profil – Protein (aus Gewicht, Ziel, Sport oder eigener Vorgabe), Energie, Gemüse- und Obstziel; nichts ist fest verdrahtet. Beispiele: „Dir fehlen heute noch ca. 35 g Protein.“, „Mit deinem geplanten Abendessen erreichst du voraussichtlich dein Proteinziel.“, bei Muskelaufbau „… eine zusätzliche Zwischenmahlzeit könnte dir helfen, deinen Energiebedarf zu decken.“, „Heute könntest du noch etwas Gemüse ergänzen.“, wenig Omega-3. Vorschläge (Lebensmittel und eigene Rezepte) passen zu Unverträglichkeiten, Ernährungsform und Sperren; der Ton bleibt ermutigend (`src/domain/dayInsights.ts`).

**Kostenlos: ChatGPT-Antwort einfügen** (`src/domain/mealImport.ts`)

| Mahlzeit importieren | Kurz prüfen |
| --- | --- |
| ![Import](docs/screenshots/119-chatgpt-import.png) | ![Prüfen](docs/screenshots/120-chatgpt-kurz-pruefen.png) |

Ohne eingerichtete KI-Analyse (oder um API-Kosten zu sparen) lässt sich das Foto extern analysieren. „Essen fotografieren“ bietet drei Wege: Foto analysieren (KI in Prepmeup), **ChatGPT-Antwort einfügen** und ohne Foto zusammenstellen.

1. **„Anweisung kopieren“** legt eine hinterlegte Anweisung in die Zwischenablage, **„ChatGPT öffnen“** öffnet chatgpt.com bzw. die App. Foto und Anweisung dort einfügen.
2. Die Antwort kommt als Liste `Lebensmittel | Menge in g | gegart oder roh | Zubereitung | sicher/wahrscheinlich/unsicher`. Die ganze Antwort einfügen (auch „Aus Zwischenablage einfügen“) und **„Lebensmittel übernehmen“** tippen.
3. Die App liest die Antwort regelbasiert auf dem Gerät – ohne KI-Schnittstelle, ohne Kosten. Sie versteht auch Markdown-Tabellen mit Kopf- und Trennzeile, Codeblöcke, Aufzählungszeichen, zusätzliche Leerzeichen, Kommazahlen („120,5“), Spannen („180–220“) und freie Zeilen wie „Lachsfilet, gebraten – ca. 150 g“. Einleitungssätze werden ignoriert, Rückfragen erscheinen als Fragen unter „Kurz nachgefragt“ und werden nie als Lebensmittel importiert. Zeilen ohne Menge werden genannt, nicht geraten; „Keine Mahlzeit erkannt“ und unbrauchbare Antworten ergeben eine verständliche Meldung.
4. **Abgleich mit der Lebensmitteltabelle** unter Berücksichtigung von roh/gegart (gekochter Reis ≠ roher Reis, gekochte Nudeln werden auf Rohgewicht umgerechnet). Eindeutig zugeordnete Lebensmittel brauchen keine Bestätigung; nur ein nicht zugeordnetes Lebensmittel wird markiert, mit passenden Tabelleneinträgen zur Auswahl. Bis dahin zählen für dieses Lebensmittel keine Nährwerte (Summe als „mind.“).
5. **„(nicht sichtbar)“** wird zur Frage „Wurde Olivenöl verwendet?“ mit „Ja, mitrechnen“, „Menge ändern“ und „Nein“ – ohne Bestätigung zählt es nicht. „unsicher“ erkannte Lebensmittel sind dezent markiert. Alle Mengen bleiben bearbeitbar.
6. Danach wie bei der Fotoanalyse: vier Hauptwerte, alle weiteren Nährwerte aus der Tabelle, Mahlzeit nach Uhrzeit, Erkennen der geplanten Mahlzeit, Tagesbilanz und „Dein Tag“. Ein Foto kann optional hinzugefügt und gespeichert werden; Prepmeup analysiert es dabei nicht.

Datenschutz: Das Foto geht dabei unter deinem eigenen Konto an OpenAI. In ChatGPT lässt sich unter Einstellungen → Datenkontrollen abschalten, dass Chats zum Training verwendet werden. Im kostenlosen ChatGPT-Tarif ist die Zahl der Bild-Uploads pro Tag begrenzt.

**Einrichtung:** Keine zusätzliche – die Fotoanalyse nutzt denselben Server wie „Rezept aus Foto“ (Abschnitt „Rezept aus Foto oder Screenshot“: Secrets `ANTHROPIC_API_KEY`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, dann die Action „Bilderkennung (Cloudflare Worker) veröffentlichen“ und die Worker-Adresse als `EXPO_PUBLIC_VISION_URL` hinterlegen). Ist der Worker schon veröffentlicht, genügt ein erneuter Lauf der Action, damit der Modus `meal` aktiv wird.

**Datenschutz:** Der API-Schlüssel liegt nur im Worker. Der Worker antwortet nur angemeldeten Nutzern der eigenen App-Adresse. Gesendet werden nur die verkleinerten Fotos (lange Seite ≤ 1568 px, JPEG) und ein optionaler Hinweistext; der Worker speichert nichts. Dauerhaft im Konto liegt ein Foto nur, wenn „Foto im Tagebuch speichern“ eingeschaltet ist.

**Laufende Kosten (Schätzung):** Cloudflare Worker im kostenlosen Tarif. Modellkosten nach Verbrauch: Ein Foto sind etwa 2.500 Eingabe-Token, Anweisung und Schema etwa 1.200, die Antwort samt Denkschritten etwa 1.000–2.000 Ausgabe-Token. Mit dem voreingestellten Modell (4 $ / 20 $ je Mio. Token) sind das etwa **3–5 Cent pro Analyse** (jedes weitere Foto derselben Mahlzeit etwa +1 Cent, „Mit KI neu analysieren“ zählt als neue Analyse). Bei 3 Mahlzeiten am Tag rund 3–4,50 € pro Person und Monat. Mit einem kleineren Modell (`VISION_MODEL`) sinkt das auf unter 0,2 Cent pro Analyse, bei etwas schwächerer Mengenschätzung. Ohne Einrichtung entstehen keine Kosten.

Tests: `src/domain/__tests__/mealPhoto.test.ts` (Zuordnung, Rohgewicht, unbekannt ≠ 0, Anteil, Hinweistext, Tagebucheintrag, Prüfhinweise, gesättigte FS ≤ Fett, Empfehlungen aus eigenen Zielen), `tools/vision-worker/worker.test.js` (Modus `meal`: Anweisung, Schema, Hinweis, höchstens 4 Fotos, Anmeldung), `src/domain/__tests__/mealImport.test.ts` (Beispielantwort, roh/gegart, Markdown-Tabelle im Codeblock, Kommazahlen, Aufzählungen, Rückfragen, unbekannte Lebensmittel, leere/fehlerhafte Antworten, „Keine Mahlzeit erkannt“), `npm run test:e2e-mealphoto` (ohne KI: Hinweis, ChatGPT-Import mit Zwischenablage, Zusammenstellen, Bearbeiten, Anteil, geplante Mahlzeit, Bearbeiten/Löschen, iPad, Harbor) und `e2e/mealphoto-ai.e2e.js` in `npm run test:e2e-auth` (angemeldet, gemockter Server: Anfrage, Ladeanzeige, Ergebnis, Rückfrage, erneute Analyse, Foto gespeichert und synchronisiert, Fehlermeldungen). Ob ein echtes Modell einen bestimmten Teller gut schätzt, prüfen diese Tests nicht – das bitte nach dem Einrichten mit eigenen Fotos abnehmen.

## Startseite „Heute“

| Erster Start | Dashboard | iPad |
| --- | --- | --- |
| ![Einstieg](docs/screenshots/03-heute.png) | ![Dashboard](docs/screenshots/03b-heute-dashboard.png) | ![iPad](docs/screenshots/03d-heute-ipad-quer.png) |

Persönlicher Alltagsbegleiter statt Navigationsmenü (`src/ui/screens/TodayScreen.tsx`, `src/domain/today.ts`, `src/ui/todayData.ts`). Alle Werte stammen aus gespeicherten Plänen, Einkaufslisten, Ereignissen und Meal-Prep-Planungen – keine Beispielwerte.

- **Begrüßung** nach Tageszeit („Guten Morgen, Anna!“, „Hallo Anna!“, „Guten Abend, Anna!“), darüber Wochentag und Datum, darunter der Claim; rechts ein rundes Profil-Icon mit Anfangsbuchstaben.
- **Dein Tag auf einen Blick** (Harbor Navy): höchstens drei relevante Werte – geplante Mahlzeiten, heute einzukaufende Artikel (dieselbe Berechnung wie die Einkaufsliste, ohne Abgehaktes) und Meal-Prep- bzw. Kochzeit. Antippen öffnet Wochenplan, Einkaufsliste oder Vorbereitung; Werte ohne Inhalt werden nicht gezeigt.
- **Heute genießen:** die nächste offene Mahlzeit als große Rezeptkarte mit hinterlegtem Hauptfoto (sonst Platzhalter), „Als Nächstes“, Mahlzeit, Name, Zeit und Protein pro geplanter Portion. Die nächste Mahlzeit richtet sich nach Tageszeit und Abgehaktem; eine Mahlzeit gilt nie allein wegen der Uhrzeit als gegessen. Verträglichkeitskonflikte stehen direkt an der Karte. „Alle heutigen Mahlzeiten“ klappt die Tagesliste mit „gegessen?“ auf; „Zum Plan“ öffnet den heutigen Tag im Wochenplan.
- **Deine Tagesziele:** drei Ringe (Protein, Gemüse, Obst) mit Prozent sowie Wert/Ziel in g aus dem eigenen Profil, als „Geplant“ gekennzeichnet; bereits Gegessenes wird getrennt ausgewiesen. Energie, Ballaststoffe und Proteinergänzung erst beim Antippen.
- **Gut vorbereitet:** nur anstehende Aufgaben – „Heute/Morgen einkaufen“ (inkl. Samstagseinkauf für das Sonntags-Meal-Prep), „Dein nächstes Meal Prep“, das nächste angelegte Ereignis („In 3 Tagen · 4 Rezepte geplant“), „Training heute“. Am Meal-Prep-Tag eine hervorgehobene Karte mit Rezepten, Dauer und „Meal Prep starten“. „Vorbereitung ›“ bleibt immer erreichbar.
- **Schnellzugriff:** Kalender, Events, Sport, Inspiration (Rezepte erzeugen, Rezeptvorschläge, Genussmomente, Vorbereitung). Der Family-Hinweis steht im Profil; bei aktiver Familie gibt es oben den Wechsel Persönlich/Familie.
- **Ohne Wochenplan:** Einstieg „Mehr Zeit für die schönen Dinge.“ mit dem Prepmeup-Bild, „Meine Woche planen“ (erstellt einen Wochenentwurf bzw. ohne Rezepte den Rezept-Generator), „Rezepte entdecken“ und den Inspirationskarten Meal Prep und Genussmomente (mit eigenen Rezeptfotos, sonst Icon).

## Wochenplan: erst planen, dann optimieren

| Tagesansicht | Wochenübersicht | Mahlzeit hinzufügen | iPad |
| --- | --- | --- | --- |
| ![Woche](docs/screenshots/05-woche.png) | ![Wochenübersicht](docs/screenshots/05f-woche-uebersicht.png) | ![Bottom Sheet](docs/screenshots/05i-woche-mahlzeit-hinzufuegen.png) | ![iPad](docs/screenshots/11b-ipad-woche.png) |

Die Mahlzeiten stehen im Mittelpunkt; Hinweise und Einstellungen öffnen sich nur bei Bedarf (`src/ui/screens/WeekScreen.tsx`).

1. **Deine Woche** mit Drei-Punkte-Menü: Woche automatisch planen bzw. neu vorschlagen, Mahlzeit hinzufügen, Rezept importieren, Meal Prep planen, Verträglichkeiten ansehen, Woche teilen, Wochenplan drucken, ggf. Entwurf verwerfen.
2. Kalenderwoche und sieben Wochentage mit Status-Punkt.
3. **Wochenziele** kompakt in einer Karte: Protein, Gemüse, Obst nebeneinander (Icon, Prozent, schmaler Balken; „geplant“ – nicht verzehrt). Grammwerte, Tagesbilanz, kcal, Mikronährstoffe und Wochenschnitt erst beim Aufklappen.
4. Umschaltung **Tagesansicht / Wochenübersicht**. Smartphone: sieben Tage kompakt untereinander, ohne horizontales Scrollen; iPad: Kalender mit sieben Tagesspalten. Antippen eines Tags öffnet die Tagesansicht.
5. **Mahlzeiten:** offene Mahlzeiten als kompakte Karte (Icon, Name, „Noch offen“, +). Antippen öffnet ein Bottom Sheet: Aus meinen Rezepten wählen · Passendes Rezept vorschlagen (nur verträgliche Rezepte, Protein passend zur Mahlzeit) · Rezept importieren · Neues Rezept erstellen – Tag und Mahlzeit werden übernommen, neue oder importierte Rezepte direkt eingeplant. Eingeplante Mahlzeiten als Rezeptkarte mit Hauptfoto (sonst Platzhalter), Kategorie, Name, Protein pro geplanter Portion, Zeit, Meal-Prep-/Fixiert-Kennzeichnung und Drei-Punkte-Menü (Portionen, Fixieren, Tauschen, Verschieben, Kopieren, Entfernen).
6. **Verträglichkeit an der Mahlzeit:** Konflikte oder unklare Zutaten erscheinen direkt an der betroffenen Mahlzeit („1 Zutat prüfen“, bei Unverträglichkeit dunkel hervorgehoben). Antippen zeigt Zutaten, Gründe und „Passende Alternative finden“. Die Ausschlussregeln sind unverändert.
7. **Meal Prep** als aufklappbare Karte („Montag · 40 Min. · 1 Kochsession“); aufgeklappt Rezepte, Mengen, Portionen, Lagerung und Lebensmittelsicherheit.
8. **Wochenentwurf bearbeiten** als Zeile; das Bottom Sheet bietet Plan übernehmen, Woche neu vorschlagen, Entwurf bearbeiten (fixierte Mahlzeiten bleiben). Solange der Entwurf nicht übernommen ist, steht am Tag „Entwurf“.
9. **Planungshinweise** in einer geschlossenen Zeile („Planungshinweise · 1 Rezept prüfen“), aufgeklappt getrennt nach Unverträglichkeiten, unklaren Zutaten, Verträglichkeiten, offenen Mahlzeiten (zusammengefasst) und optionalen Empfehlungen.
10. **Zur Einkaufsliste.**

Mit Familie steht oben eine kompakte Zeile „Planen für · Nur für mich“, die Auswahl klappt beim Antippen auf.

## Profilseite

| Übersicht | Tagesbedarf aufgeklappt | iPad |
| --- | --- | --- |
| ![Profil](docs/screenshots/06-profil.png) | ![Tagesbedarf](docs/screenshots/06d-profil-tagesbedarf.png) | ![iPad](docs/screenshots/06i-profil-ipad.png) |

- **Kopf:** „Prepmeup · Dein Leben, deine Balance“, „Dein Profil“, Avatar mit Initialen, „Hallo, ‹Vorname›!“, dezenter Speicherstatus und Stift-Icon (öffnet „Persönliche Daten“).
- **Deine Tagesziele:** dunkelblaue Karte mit Protein, Gemüse und Obst aus dem eigenen Bedarf, darunter die wichtigsten Ziele. Der Pfeil öffnet die vollständigen Nährwertziele.
- **Drei Gruppen** mit kompakten Menüzeilen: *Deine Ernährung* (Persönliche Daten, Meine Ziele, Tagesbedarf & Nährwerte, Verträglichkeiten, Ernährungsvorlieben), *Dein Alltag* (Prepmeup Family, Meal Prep & Planung, Kalender, Sport, Events), *Einstellungen* (App-Design, Konto & Datenschutz, Hilfe & Informationen, Über Prepmeup). Auf dem iPad zweispaltig.
- **Aufklappen (˅) statt Unterseite (›):** Immer nur ein Bereich ist offen, alle starten geschlossen. Änderungen werden sofort gespeichert, beim Zuklappen geht nichts verloren; der geöffnete Bereich bleibt im Blick.
- **Tagesbedarf** als Tabelle (berechnet oder „eigenes Ziel“). „Tagesziele anpassen“ und „Wie wird mein Bedarf berechnet?“ öffnen Anpassung bzw. Rechenweg erst auf Wunsch. Ein eigenes Energieziel wird nur nach Bestätigung übernommen; Neuberechnungen nach Änderungen weiterhin nur nach Rückfrage.
- **Verträglichkeiten:** Unverträglichkeiten, Allergien, Ausschlüsse und Verträglichkeit je Zutat mit den Prepmeup-Ernährungsicons; Erklärungen hinter ⓘ, Sicherheitshinweise (Gluten, Histamin) bleiben sichtbar. Die Ausschlussregeln sind unverändert.
- **App-Design:** zwei kleine Karten (Candy Pink / Harbor Blue); die Anleitung zum Home-Bildschirm-Icon hinter einem Link.
- **Konto & Datenschutz** enthält E-Mail, Synchronisierung, Einwilligungen, Export, Zurücksetzen, Konto löschen und Abmelden. Das Beispielprofil erscheint nur noch in Entwicklungs-Builds (Testbereich unter „Hilfe & Informationen“).

## Profil: Alter, Ziele, Maßeinheiten

- **Alter automatisch:** Im Profil und in Kinderprofilen wird nur das Geburtsdatum eingegeben. Das Alter steht direkt daneben, ändert sich sofort mit dem Datum und wird beim App-Start, beim Zurückkehren in die App und beim Datumswechsel aktualisiert (Geburtstage). Bedarfsberechnung und Altersgruppen der Kinder nutzen immer das aktuelle Alter (`src/domain/person.ts`, `src/store/ages.ts`).
- **Ziele mit Mehrfachauswahl** in zwei Kategorien (`src/domain/goals.ts`):
  - *Persönlich:* Muskelaufbau, Gewichtserhalt, Gewichtsreduktion, Gewichtszunahme, gesund & ausgewogen, sportliche Leistung.
  - *Organisatorisch:* Familienorganisation, Meal Prep, Zeit sparen, weniger Verschwendung, Einkauf effizient, Schul- & Kita-Verpflegung, Ernährung & Sport koordinieren.
  - Alltagsziele widersprechen nie den Körperzielen. Bei Widerspruch (z. B. abnehmen + zunehmen, abnehmen + Muskelaufbau) fragt die App nach dem Hauptziel. Muskelaufbau + Gewichtserhalt ergibt „Muskelaufbau bei Gewichtserhalt“ (1,8–2,2 g/kg, kein Überschuss).
  - Die Ziele werden im Profil gespeichert, synchronisiert und wirken auf Bedarf, Wochenvorschlag und Familienplanung (z. B. schnelle Rezepte bei „Zeit sparen“, Vorkochen bei „Meal Prep“, Vorrat zuerst bei „weniger Verschwendung“).
- **Maßeinheiten:** g, kg, ml, l, Stück, EL, TL, Prise, Messerspitze, Tropfen, Schuss, Päckchen, Packung, Becher, Dose, Glas, Handvoll, Bund, Zweig, Blatt, Scheibe, Zehe. Mengen als ganze Zahl, Dezimalzahl oder Bruch („½“, „1/2“, „1 1/2“). Für Gebinde und Küchenmaße kann je Zutat „1 Päckchen = … g/ml“ hinterlegt werden. Gängige Größen sind nur lebensmittelbezogen hinterlegt (z. B. Päckchen Backpulver 15 g, Dose Kichererbsen 240 g), nie pauschal. Ohne Umrechnung bleibt der Nährwert offen und das Rezept wird als geschätzt bzw. vorläufig markiert. Import, Portionsanpassung, Einkaufsliste (inkl. Zusammenführung mit Grammangaben) und Vorrat kennen alle Einheiten.

## Konto, Synchronisierung & Familie (Firebase)

Konten, die Synchronisierung zwischen Geräten und Prepmeup Family laufen über **Firebase Authentication** (E-Mail + Passwort, E-Mail-Bestätigung, Passwort zurücksetzen) und **Cloud Firestore** (Echtzeit-Sync, offlinefähig). Ohne Firebase-Konfiguration startet die App im **lokalen Modus**: alles funktioniert auf einem Gerät, aber ohne Konto, Sync und Familienmitglieder mit eigenem Login.

### Einmalige Einrichtung

1. In der [Firebase-Konsole](https://console.firebase.google.com) ein Projekt anlegen. Als Firestore-Standort eine EU-Region wählen (z. B. `europe-west3`, Frankfurt).
2. **Authentication → Sign-in method → E-Mail/Passwort** aktivieren. Unter **Authentication → Settings → Authorized domains** die Pages-Domain `<github-name>.github.io` eintragen. Optional unter **Templates** die E-Mails auf Deutsch stellen.
3. **Firestore Database** anlegen (Produktionsmodus).
4. **Projekteinstellungen → Allgemein → Meine Apps → Web-App hinzufügen**. Die angezeigten Werte sind öffentliche Konfiguration, keine Geheimnisse.
5. Auf GitHub unter **Settings → Secrets and variables → Actions → Variables** anlegen:
   `EXPO_PUBLIC_FIREBASE_API_KEY`, `EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN`, `EXPO_PUBLIC_FIREBASE_PROJECT_ID`, `EXPO_PUBLIC_FIREBASE_APP_ID`, `EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`.
   Für lokale Builds dieselben Werte in eine `.env.local` schreiben (wird nicht eingecheckt).
6. Sicherheitsregeln und Indizes veröffentlichen:
   ```bash
   cp .firebaserc.example .firebaserc   # Projekt-ID eintragen
   npx firebase-tools login
   npx firebase-tools deploy --only firestore
   ```
7. Pushen – der Pages-Workflow baut die Web-App mit Konto-Funktionen.

### Nur auf Einladung (empfohlen für private Nutzung)

Die Seite auf GitHub Pages ist öffentlich erreichbar; die Daten sind durch Konto und Sicherheitsregeln geschützt. Damit sich niemand Fremdes registriert:

1. In Firebase unter **Authentication → Settings → Nutzeraktionen** den Haken bei **„Kontoerstellung aktivieren“** entfernen.
2. Konten für eingeladene Personen (auch erwachsene Familienmitglieder mit eigenem Login) unter **Authentication → Nutzer → Nutzer hinzufügen** anlegen. Sie setzen ihr Passwort selbst über „Passwort vergessen?“.
3. Wer sich trotzdem registrieren will, sieht in der App den Hinweis „Die Registrierung ist nur auf Einladung möglich …“.
4. Von Hand angelegte Konten haben das Registrierungsformular nie gesehen. Beim ersten Login fragt die App deshalb einmalig die Zustimmung zur Datenschutzerklärung und die ausdrückliche Einwilligung für Gesundheitsdaten (Art. 9 DSGVO) ab. Ohne beide Häkchen geht es nicht weiter (nur Abmelden). Zeitpunkt und Textversion werden im Konto gespeichert; auf weiteren Geräten erscheint die Abfrage nicht erneut.

![Einwilligung beim ersten Login](docs/screenshots/00e-einwilligung.png)

Die Web-App ist zusätzlich mit `noindex` markiert und erscheint nicht in Suchmaschinen.

### Datenmodell und Schutz

- `users/{uid}/…` – persönliche Daten (Profil, Rezepte, Wochen, Haken, Events, Sport, Einwilligungen). Nur der Kontoinhaber kann lesen und schreiben.
- `families/{fid}/…` – Familiendaten getrennt davon: Mitglieder, Kinderprofile, freigegebene Profile, Familienwochen, Einkaufshaken, Aufgaben, Rezepte, Events, Brotdosen, Vorrat, Einladungen.
- Alle Regeln verlangen eine **bestätigte E-Mail-Adresse**. Rechte (Plan, Einkauf, Rezepte) werden serverseitig geprüft; Rollenwechsel und Co-Admins nur durch den Admin.
- **Gesundheitsdaten Erwachsener sieht der Admin nicht automatisch.** Jede Person wählt selbst: keine Freigabe, nur Planungsangaben (Ausschlüsse, Portionsfaktor) oder volles Profil. Kinderprofile sehen nur Admin und Co-Admins.
- Übertragung per TLS, Speicherung bei Google verschlüsselt. Export (JSON), Löschen des Kontos samt Daten, Verlassen und Löschen der Familie sowie Widerruf der Einwilligungen unter **Profil → Konto & Datenschutz**.

## Tests

| Befehl | Prüft |
| --- | --- |
| `npm test` | Fachlogik: Altersberechnung, Ziele (Mehrfachauswahl, Hauptziel, Planung), Maßeinheiten (Brüche, Nährwerte, Import, Einkauf), Bedarf (inkl. Muskelaufbau 1,6–2,2 g/kg), Gewichts- und Zieländerung, Unverträglichkeitsfilter, Rollen, Kinder, Portionen, Familienplan, Einkauf, Events, Brotdosen, Sport, Rezeptentfernung, Design-Modi, Farbschema vor dem Login (Gerätespeicher, Übernahme bei Registrierung, Profilschema, Neuauswahl), Wenig Fleisch (Budget, Proteinalternativen, Familienvarianten), Link-Import (JSON-LD, Pinterest, Instagram, Bereinigung, gesperrter Zugriff), Kategorien mit Kriterien, Rezeptarten, Alternativen mit Mengen- und Schrittanpassung, fehlende Nährwerte ≠ 0 |
| `npm run test:emulator` | Mit Firebase-Emulator (Java nötig): Registrierung, Bestätigung, Login, Passwort-Reset, Persistenz und Sync Handy ↔ iPad, Farbschema-Übernahme nach Login, Einladungen, Rollen, Freigaben, Einkaufs-Sync, Austritt, Konto löschen, Zugriffsschutz |
| `npx expo export --platform web && node e2e/flow.e2e.js` | End-to-End im Browser (Playwright): Willkommen mit Claim und Farbkreisen, Auswahlrädchen, Wenig Fleisch, Geburtsdatum → Alter, Ziele mit Hauptziel, neue Einheiten, Onboarding, Generator, Woche, Import (Instagram gesperrt → Text, Website-Link mit Fotos, Kategorien, Status, Alternativen-Rädchen, Variante), Nährwertfokus, Einkauf, Design-Wechsel, Neustart, Familie, iPad-Layout |

| `npm run test:e2e-textimport` | Rezept aus Text: neue Menüoption, Zwischenablage, ChatGPT-Markdown mit Emojis und Tabellen, Fließtext, Salat ohne Portionsabfrage, nur fehlende Angaben, dynamische Zusammenfassung, Kennzeichnung laut Text prüfen, Nährwert-Abgleich ohne ungeprüfte Übernahme, Speichern (Beschreibung, Aufbewahrung, Hinweise), iPad und Harbor Blue |
| `npm run test:e2e-review` | Entwurf prüfen und Bearbeiten: Zutaten vs. Schritte, Verschieben in beide Richtungen mit Rückgängig, dynamische offene Angaben, „Nach Gefühl“, Rezeptarten und Genussmomente, Ernährungs-Chips, eingeklappte Nährwerte, Scrollposition, Speichern, iPad und Harbor Blue |
| `npm run test:e2e-photoscan` | Rezept aus Foto oder Screenshot: fotografierter Zettel als Screenshot der Fotomediathek (Rezeptbereich erkannt, Uhrzeit/Datum/Vorschaubilder ignoriert, Bildausschnitt anpassen, neu auslesen ohne Dubletten), Auswahl „Manuell eingeben“ / „Text aus Foto oder Screenshot auslesen“, Ladehinweis, zweispaltige Kochbuchseite (leicht schief), Handschrift, zwei überlappende Social-Media-Screenshots, Foto mit Text, Fließtext, Bild ohne Text; kein Zeichensalat, keine Dubletten, Lesebild nur auf Wunsch als Rezeptfoto, manuelle Eingaben bleiben erhalten, iPad und Harbor Blue |
| `npm run test:vision-worker` | Bilderkennungs- und Textanalyse-Server (ohne echten Schlüssel): Anmelde-Token, Herkunft, Bild- und Textgrenzen, Anfrage an das Modell (Bild bzw. Text, Anweisung, Schema), abgelehnte/unvollständige Antworten |
| `npm run test:e2e-auth` | End-to-End gegen die Emulatoren: KI-Bilderkennung angemeldet (nur der ausgeschnittene Zettel wird gesendet, Ergebnis wird zum Entwurf, Ausfall ⇒ Texterkennung auf dem Gerät), Farbschema auf dem Login-Bildschirm, Registrierung übernimmt es, zweites Gerät lädt das Profilschema, Neuauswahl beim Login gewinnt, Sync zwischen Geräten, Einwilligung beim ersten Login angelegter Konten |

Hinweis: Die Referenzwerte für Kinder (Energie, Protein, Portionsgrößen nach Altersgruppen) sind Orientierungswerte und sollten fachlich (Kinderärztin/-arzt bzw. Ernährungsfachkraft) validiert werden. Für Kinder gibt es bewusst keine Erwachsenenformeln, kein Kaloriendefizit und keine Diäten.

## Einkaufsliste: kompakt, mit Rezeptzuordnung und Frischeplanung

![Einkaufsliste kompakt](docs/screenshots/20b-einkauf-kompakt.png)

- **Kompakte Kacheln:** Haken, Symbol, Name und Gesamtmenge; darunter klein in Navy die Rezeptzuordnung mit Kalender-Symbol („Für Mo. · Nudelsalat (3)“ – bei Stück nur die Zahl, sonst mit Einheit). Rezeptnamen öffnen das Rezept. Bedarf exakt, Vorrat, Kaufen, gerundete Packungen, Herkunft und Packungsgröße stehen in der aufgeklappten Ansicht.
- **Frischeplanung** (`src/domain/freshness.ts`): Fisch, Hackfleisch, Fleisch/Geflügel, Aufschnitt, frische Milchprodukte, empfindliches und haltbareres Obst & Gemüse, Tiefkühl- und Vorratsware. Aus dem tatsächlichen Kochtag (Meal Prep: Kochtag der Charge) entsteht ein Kaufhinweis mit Uhr-Symbol im warmen Ton, z. B. „Am Mi. frisch kaufen“, „Am Do. oder Fr. kaufen“ oder „Frisch kaufen: Mi. (300 g), Fr. (600 g)“. Haltbares und Tiefkühlware bekommen keinen Hinweis. Bei Histaminintoleranz gelten kürzere Zeiten; die Hinweise empfehlen frische oder tiefgekühlte Ware, rasches Kühlen und Auftauen im Kühlschrank – Einfrieren baut vorhandenes Histamin nicht ab, keine Garantie. Alle Zeiten sind Richtwerte; Verbrauchsdatum und Kühlung des Produkts gehen vor.
- **Ansicht umschalten:** „Nach Kategorie“ oder „Nach Einkaufstag“ („Montag – Wocheneinkauf“, „Mittwoch – Frischeinkauf“). Aufgeteilte Einkäufe werden einzeln abgehakt, ohne doppelte Artikel oder Mengen.
- **Eigene Artikel** („+ Artikel hinzufügen“): Name, optional Menge, Einheit, Kategorie (automatisch erkannt, z. B. Toilettenpapier → Haushalt, Zahnpasta → Drogerie & Hygiene) und Wunsch-Einkaufstag, mit Vorschlägen beim Tippen. Gleiche Artikel werden zusammengeführt, eigene Mengen kommen zum Rezeptbedarf hinzu und bleiben intern unterscheidbar. Eigene Artikel bleiben bei Planänderungen und in Folgewochen stehen, bis sie abgehakt sind, und werden persönlich bzw. in der Familienliste synchronisiert (je Artikel ein Feld – gleichzeitiges Bearbeiten überschreibt nichts).
- **Neue Kategorien:** Vorratsprodukte, Haushalt, Drogerie & Hygiene, Tierbedarf (bestehende bleiben).
- **Drucken/PDF:** kompakt mit Haken, Gesamtmenge, Rezeptzuordnung, Kaufhinweis und eigenen Artikeln – ohne Vorrats- und Packungsdetails.

### Intelligente Zutatenauswahl: „Was brauchst du noch?“

![Einkaufsauswahl](docs/screenshots/60-einkaufsauswahl.png)

Beim Einplanen eines Rezepts (Rezept wählen, Vorschlag, Familienwoche) öffnet sich ein kompaktes Bottom Sheet mit Rezeptfoto, Name und Portionen. Die Zutaten sind für die geplante Menge berechnet und in zwei Bereiche geteilt:

- **Das brauchst du:** reguläre Zutaten, vorausgewählt. Was du schon hast, wählst du einfach ab.
- **Das hast du vielleicht zu Hause:** Küchenbasics wie Salz, Pfeffer, Gewürze, Öl, Essig, Senf, Brühe und Leitungswasser. Sie sind nicht ausgewählt und kommen nur auf die Liste, wenn du sie antippst.

Die ganze Zeile ist antippbar. Jeder Bereich lässt sich einklappen und hat „Alle auswählen“ bzw. „Auswahl aufheben“. Der Button bleibt unten sichtbar und zählt mit („4 Zutaten zur Einkaufsliste“). Erst die Bestätigung plant das Rezept ein; Schließen bricht ab.

- **Vorrat:** Was nachweislich im Vorrat liegt, wird nicht gekauft (Haus-Symbol, z. B. „2 Stück im Vorrat“). Bei teilweisem Vorrat ist nur die fehlende Menge vorausgewählt („300 g Hackfleisch · 200 g im Vorrat“). Andere Rezepte der Woche teilen sich denselben Vorrat. Die Annahme „vermutlich zu Hause“ erzeugt nie einen Vorratsbestand.
- **Wasser:** Leitungswasser wird nie eingekauft. Mineral- oder Flaschenwasser ist ein normaler Artikel.
- **Meine Küchenbasics** (Einkauf → Vorrat, aufklappbar): Hier legst du fest, was du normalerweise zu Hause hast, z. B. Mehl, Haferflocken, Paniermehl, Reis, oder eigene Einträge wie „Sojasauce“. Voreinstellungen wie Senf lassen sich abwählen. Gespeichert wird im Profil, also im Nutzerkonto. Eine einmalige Abwahl beim Einplanen macht nichts dauerhaft zum Küchenbasic.
- **Gespeichert** wird je eingeplantem Rezept (Meal Prep: je Charge), wie der Wochenplan synchronisiert, auch in Prepmeup Family. Gespeichert werden nur Zutaten, keine Mengen. Ändern sich Portionen oder Rezeptmenge, passen sich die Einkaufsmengen an; Abgewähltes kommt nicht ungefragt zurück. Spätere Änderungen an den Küchenbasics verändern bestätigte Auswahlen nicht.
- **Nachträglich:** Drei-Punkte-Menü einer Mahlzeit → „Einkaufsauswahl bearbeiten“, z. B. wenn das Olivenöl leer ist.
- **Automatische Wochenplanung:** Nach „Plan übernehmen“ erscheint eine gemeinsame Auswahl für die ganze Woche, ebenfalls in beiden Bereichen und mit einer einzigen Bestätigung.
- **Einkaufsliste, Bring!-Export, Druck:** Nur ausgewählte und noch benötigte Zutaten. Gleiche Zutaten aus mehreren Rezepten werden zusammengeführt und nur die ausgewählten Mengen addiert; Rezeptzuordnung und Einkaufstage bleiben. Unter „Planungshinweise“ stehen „Vermutlich zu Hause“ und „Diesmal zu Hause (abgewählt)“.
- Rezepte und Nährwerte behalten immer alle Zutaten.

Tests: `src/domain/__tests__/shopChoice.test.ts`, `e2e/shopchoice.e2e.js` (`npm run test:e2e-shopchoice`).

### Rezept einplanen oder direkt einkaufen – aus der Rezeptansicht

![Himbeerkuchen einplanen](docs/screenshots/72-himbeerkuchen-auswahl.png)

In der Icon-Leiste der Rezeptansicht (also auch aus Rezeptsammlung, Favoriten, Genussmomenten und Startseite) gibt es zwei Wege:

- **Kalender-Icon → einplanen:** Du wählst einen der nächsten 14 Tage (auch in der Folgewoche), die Mahlzeit und die Menge: Portionen, beim Kuchen Stücke, bei Salat, Dip oder Platte die Rezeptmenge. Mit Familie wählst du außerdem „Mein Plan“ oder „Familienplan“. „Weiter zur Einkaufsauswahl“ öffnet automatisch „Was brauchst du noch?“. Ein Button, „Einplanen & Einkaufsliste aktualisieren“, plant ein und schreibt die Auswahl auf die Einkaufsliste. Meal Prep bleibt über „Stattdessen als Meal Prep planen“ erreichbar.
- **Einkaufswagen-Icon → direkt einkaufen**, ohne Wochenplan, z. B. für Kuchen, Dips oder Mädelsabend: Es erscheint dieselbe Auswahl mit Mengenwahl. Das Rezept steht danach klein unter „Ohne Wochenplan“ auf der Liste. Antippen ändert die Auswahl, ✕ entfernt sie. Sobald alle Zutaten abgehakt sind, gilt es als erledigt. Gespeichert und synchronisiert wird es wie eigene Artikel, auch in der Familienliste.
- **Gleiche Auswahl überall:** beim Einplanen aus Wochenplan, Vorschlag, Familienwoche und Rezeptansicht, gemeinsam nach „Plan übernehmen“ und direkt im Ereignis- oder Feier-Blatt. Dort ersetzt die Auswahl die bisherige feste Event-Liste und gilt für alle Rezepte des Ereignisses.

**Einkaufstag statt Zubereitungstag** (`mainShopDay`, `planTrips`, `weekShoppingSources`):

- **Meine Einkaufstage** wählst du in der Einkaufsliste unter Sortierung „Einkaufstag“ (gespeichert im Profil, synchronisiert). Die Familienliste nutzt den Einkaufstag des Familienplans.
- Beispiel: Heute ist Freitag, der Kuchen ist für Sonntag geplant, Einkaufstag ist Samstag. Die Zutaten stehen sofort auf der Liste, beim Einkauf am Samstag, mit „Für So. · Himbeerkuchen“. Sie lassen sich auch schon am Freitag abhaken.
- Haltbares kommt in den ersten Einkauf ab heute. Empfindliches wie Himbeeren, Fleisch oder Fisch kommt in den letzten Einkaufstag im Frischefenster vor der Zubereitung. Passt keiner, steht „frisch am Tag kaufen“ dabei. Einkäufe liegen nie in der Vergangenheit. Ohne Einkaufstage steht alles sofort (heute) auf der Liste. Die Zeiten sind vorsichtige Richtwerte ohne Haltbarkeitsgarantie.
- **Folgewoche:** Rezepte der kommenden Woche vor deren erstem Einkaufstag stehen schon auf der aktuellen Liste, z. B. „Für nächsten Mo. · Frühstücksmuffins“. Gleiche Zutaten werden zusammengeführt („Eier 6 Stück – Für So. · Himbeerkuchen (3), Für nächsten Mo. · Frühstücksmuffins (3)“). In der Folgewoche stehen sie nicht noch einmal.
- **Schon eingekauft:** Abgehakte Zutaten für Rezepte der Folgewoche werden dort vermerkt (`_carried:`). Nach dem Wochenwechsel tauchen sie nicht erneut auf. Nicht Gekauftes bleibt auf der Liste.
- **Ändern, verschieben, löschen:** Die Liste wird immer aus Plan, Auswahl, Vorrat und eigenen Artikeln berechnet. Gelöschte oder verschobene Rezepte und geänderte Mengen wirken sofort, ohne Dubletten. Eigene Artikel und die gespeicherte Auswahl bleiben erhalten.
- Zucker und Backpulver gehören jetzt standardmäßig zu den Küchenbasics (abwählbar unter „Meine Küchenbasics“). Mehl nur, wenn du es dort auswählst.

Tests: `src/domain/__tests__/recipePlanShop.test.ts`, `e2e/recipeplan.e2e.js` (`npm run test:e2e-recipeplan`). Der Browser-Test spielt den Himbeerkuchen-Ablauf mit fester Uhr durch (Freitag, 1. Januar 2027).

### Einkaufsliste (Aufbau)

1. „Einkaufsliste“ mit Drei-Punkte-Menü (Liste teilen, An Bring! übertragen, Drucken, Als PDF exportieren)
2. Kalenderwoche `‹ 21.12. – 27.12.2026 ›` zum direkten Wechseln
3. Schlichte Tabs „Einkaufsliste · Vorrat“ mit Akzentlinie (Candy Pink bzw. Ocean Blue)
4. Schmaler Fortschritt „8 Artikel offen – 4 von 12 erledigt“; Antippen zeigt, was aus dem Vorrat gedeckt ist
5. „+ Artikel hinzufügen“: nur der Name ist Pflicht, Kategorie automatisch (Taschentücher → Haushalt & Hygiene); „Details“ für Menge, Einheit, Kategorie und Einkaufstag
6. „ⓘ Planungshinweise“ (nur wenn es welche gibt: Wochenentwurf, Meal-Prep-Einkauf in der Vorwoche, Familienliste, Basics, Reste) und Sortierung Kategorie/Einkaufstag (wird gemerkt)
7. Eine Karte je Kategorie mit dezenten Trennlinien; je Artikel Haken, Menge, Rezeptzuordnung mit Wochentag, Kaufempfehlung, Details per Pfeil
8. Abgehakte Artikel wandern in „Erledigt (n)“ (eingeklappt, durchgestrichen, wieder öffnbar); Teil-Einkäufe bleiben einzeln abhakbar

Allgemeine Hinweise zu Gluten/Zöliakie stehen im Profil; konkrete Hinweise je Zutat bleiben direkt am Artikel.

### Einkauf vor dem Meal Prep

![Meal Prep: Einkauf am Vortag](docs/screenshots/22b-mealprep-samstag.png)

- Für die Einkaufsplanung zählt der **Zubereitungstag**, nicht der Verzehrtag: Zutaten für ein Meal Prep stehen automatisch im Einkauf am **Vortag** (Meal Prep So. → Einkauf Sa., Mi. → Di., Fr. → Do.).
- Die Rezeptzuordnung nennt weiter die Verzehrtage („Für Mo. · Zucchinipasta (1)“); dazu erscheint einmal je Artikel „Meal Prep: So. · Einkauf: Sa.“.
- „Nach Einkaufstag“: z. B. „Samstag – Wocheneinkauf · Für das Meal Prep am Sonntag“. Über „Einkaufstag ändern“ lässt sich der Tag je Meal Prep manuell wählen (persönlich bzw. in der Familie synchronisiert).
- **Wochenübergreifend:** Fällt der Einkauf in die Vorwoche (Einkauf Sa., Meal Prep So. vor Wochenbeginn), stehen die Zutaten in der Liste der Vorwoche; die laufende Woche zeigt einen kurzen Hinweis mit „Zur Vorwoche“. So fehlt nichts und nichts steht doppelt.
- **Frische und Lagerung:** Frischer Fisch und Hackfleisch fürs Meal Prep werden am Kochtag selbst empfohlen (oder tiefgekühlt am Vortag); Portionen, die länger als 2 Tage (histaminarm: 1 Tag) nach dem Kochtag gegessen werden, bekommen den Hinweis „nach dem Abkühlen einfrieren“. Bei Histaminintoleranz: Fisch- und Fleischgerichte möglichst nicht auf Vorrat kochen.
- Gilt auch für Teilen, Druckansicht und PDF (gegliedert nach Einkaufstag).

### Rezept aus Foto oder Screenshot

| Auswahl | Kochbuchseite erkannt | Handschrift | iPad, Harbor Blue |
| --- | --- | --- | --- |
| ![Auswahl](docs/screenshots/80-neues-rezept-optionen.png) | ![Kochbuch](docs/screenshots/82-kochbuch-erkannt.png) | ![Handschrift](docs/screenshots/84-handschrift-erkannt.png) | ![iPad](docs/screenshots/87-foto-rezept-ipad-harbor.png) |

„+“ → „Neues Rezept anlegen“ bietet zwei Wege: **Manuell eingeben** (wie bisher) und **Text aus Foto oder Screenshot auslesen**. Bilder kommen aus der Mediathek (mehrere auf einmal) oder von der Kamera. Geeignet sind Kochbücher, Zeitschriften, Rezeptkarten, handschriftliche Notizen, Screenshots aus Instagram, Pinterest, Notiz- und Rezept-Apps. Mehrere Bilder eines Rezepts werden gemeinsam ausgewertet. Während der Erkennung erscheint dezent „Wir bereiten dein Rezept für dich auf …“.

Danach steht ein Entwurf im gewohnten Editor: Titel, Zutaten mit Menge und Einheit, Schritte, Portionen bzw. Stückzahl, Zubereitungszeit, Backzeit, Temperatur und Hinweise zum Anrichten. Unsicher gelesene Angaben sind markiert, Zeilen ohne klare Zuordnung erscheinen unter „Zuordnung prüfen“ (als Zutat, Schritt oder Hinweis übernehmen oder verwerfen). Es wird nichts erfunden. „Originaltext anzeigen“ zeigt den erkannten Rohtext.

- Bereits eingegebene Angaben werden nie überschrieben, nur leere Felder gefüllt und neue Zutaten/Schritte ergänzt. Weitere Bilder lassen sich jederzeit nachreichen („Text aus Foto oder Screenshot ergänzen“), auch bei Entwürfen und bestehenden Rezepten.
- Das gelesene Bild wird **nicht** automatisch Rezeptfoto, nur über „Bild als Rezeptfoto verwenden“.
- Liefert ein Bild keinen brauchbaren Text, erscheint ein gezielter Hinweis (z. B. „Kein Rezepttext erkannt. Tipp: Seite gerade, hell und formatfüllend fotografieren …“) statt Zeichensalat.

**Eine gemeinsame Pipeline.** Bring!-Screenshots, Screenshot-Import, „Neues Rezept aus Foto“ und das Ergänzen von Entwürfen nutzen dieselbe Erkennung (`src/ui/ocr.ts`) und dieselbe Aufbereitung (`src/domain/ocrText.ts`, `src/domain/umlauts.ts`, `src/domain/recipeScan.ts`). Verbesserungen wirken überall.

**Ursache des früheren Zeichensalats und was sich geändert hat:**

| Ursache | Maßnahme |
| --- | --- |
| Zweispaltige Seiten (Zutaten links, Zubereitung rechts) wurden zeilenweise quer über beide Spalten gelesen („2 Äpfel 1. Den Backofen …“), Wörter wurden zerrissen („U Zuck“) | Layoutanalyse aus den Wortpositionen: Spaltensatz erkennen, jede Spalte einzeln nachlesen, Überschrift und Fußzeile bleiben ganz |
| Schiefe oder gedrehte Aufnahmen, schwacher Kontrast, kleine Schrift | automatisches Geradeziehen, Hochskalieren auf Lesegröße, lokale Binarisierung; bei schwachem Ergebnis weitere Versuche (sanftere Schwelle, Graustufen, 90°/270°), das beste Ergebnis gewinnt |
| Fotos, Muster und Ornamente wurden als Buchstaben gelesen | Konfidenz je Wort und Zeile, Bildreste werden verworfen; bekannte Zutaten bleiben auch bei unsicherer Lesung erhalten |
| Umlaute und ähnliche Buchstaben („Gemusebrühe“, „bemüse“, „(insen“, „11 Gemüsebrühe“) | Korrektur nur zu bekannten Küchenwörtern; „1 l“ vor Flüssigkeiten |
| Bedienelemente und App-Reste (Statusleiste, „Folgen“, „Gefällt … Mal“, Hashtags, „‹ Notizen“) | werden entfernt; überlappende Screenshots werden ohne Dubletten zusammengeführt |
| Zusammengeschriebene Mengen („1Ei“, „250gMehl“, „2Knoblauchzehen“) | werden zu „1 Stück Ei“, „250 g Mehl“, „2 Zehen Knoblauch“; „Salz nach Gefühl“ ⇒ Einheit „Nach Gefühl“ |

**Fotografierte und handschriftliche Rezepte.**

| Rezeptbereich erkannt | Bildausschnitt anpassen | Handschrift mit KI gelesen |
| --- | --- | --- |
| ![Rezeptbereich](docs/screenshots/89-rezeptbereich-erkannt.png) | ![Ausschnitt](docs/screenshots/90-bildausschnitt-anpassen.png) | ![KI](docs/screenshots/91-ki-handschrift-entwurf.png) |

*Ursache der schlechten Erkennung bei Fotos* (geprüft mit einem echten Foto eines handschriftlichen Crêpes-Zettels auf Karton, als Screenshot aus der iPhone-Fotomediathek):

1. Das ganze Bild wurde gelesen – Statusleiste, Datum, Knöpfe, Vorschaubilder, Karton, Schatten und ein zweites Blatt. Aus diesen Strukturen entstanden Buchstabenfolgen.
2. Tesseract ist für Druckschrift trainiert. Selbst auf dem sauber ausgeschnittenen, entzerrten Zettel liest es diese Handschrift nicht („250 | S lek/ …“). Das lässt sich nicht durch Nachkorrektur des Textes beheben.

*Was jetzt passiert:*

1. **Rezeptbereich erkennen** (`src/domain/docDetect.ts`, auf dem Gerät): Papierflächen vom Hintergrund trennen, die Fläche mit Schrift wählen (ein leeres Blatt hat keine), vier Ecken bestimmen, perspektivisch entzerren. Screenshots von Apps und Websites (pixelgenau gleichmäßige Flächen) werden nicht zugeschnitten.
2. **„Rezeptbereich erkannt“** mit kleiner Vorschau. Bei Bedarf **„Bildausschnitt anpassen“**: vier Ecken ziehen wie beim Dokumentenscan, dann **„Rezept auslesen“**. Das neue Ergebnis ersetzt das alte; eigene Eingaben bleiben.
3. **Lesen:** Angemeldet und eingerichtet liest eine **multimodale KI (Claude)** den ausgeschnittenen Bereich direkt aus dem Bild – auch Handschrift – und gliedert ihn (Titel, Zutaten mit Menge und Einheit, Schritte, Zeiten, Hinweise). Unsicher gelesene Angaben werden an der jeweiligen Zutat markiert, nichts wird erfunden. Sonst liest Tesseract auf dem Gerät (gut für Druck und Screenshots).
4. **Entwurf prüfen** im gewohnten Editor.

Dieselbe Erkennung nutzen „Neues Rezept aus Foto“, das Ergänzen von Entwürfen und Rezepten, der Screenshot- und der Bring!-Import (`src/ui/recognize.ts`). Auch die iPhone-/Android-App liest Fotos damit direkt (angemeldet), statt nur Live-Text einzufügen.

*Technikwahl:* Geprüft wurden Google Cloud Vision, Azure AI Vision Read und multimodale KI-Modelle. Cloud Vision und Azure Read liefern nur Text; die Gliederung (welche Zeile Zutat, welche Schritt, „geschmolzen u. unterrühren“ unter „50 g Butter“) müsste danach aus dem Text erraten werden. Ein multimodales Modell sieht das Bild selbst, versteht den Rezeptzusammenhang und liefert direkt die Struktur (festes JSON-Schema). Prepmeup nutzt deshalb Claude, angebunden über einen kleinen Server (Cloudflare Worker, `tools/vision-worker`) – passend zum bestehenden Import-Proxy, ohne Firebase-Bezahltarif.

*Datenschutz:* Der API-Schlüssel liegt nur als Secret im Worker. Der Worker antwortet nur angemeldeten Prepmeup-Nutzern (Firebase-Anmeldung wird geprüft) und nur der eigenen App-Adresse. Es wird nur der ausgeschnittene Rezeptbereich gesendet – im Beispiel also nicht die Vorschaubilder anderer Fotos. Bilder werden nicht gespeichert. Anthropic verwendet API-Daten nicht zum Training; für das voreingestellte Modell gilt eine Aufbewahrung von bis zu 30 Tagen.

*Kosten:* Cloudflare Worker: kostenloser Tarif reicht. Modell (nach Verbrauch, Anthropic-API): mit `claude-opus-5-6` (Standard, beste Handschrifterkennung) etwa 3–6 Cent pro Foto, mit `claude-haiku-5-5` (Variable `VISION_MODEL`) unter 0,2 Cent. Ohne Einrichtung entstehen keine Kosten; dann liest Tesseract auf dem Gerät.

#### Rezept-Bilderkennung (KI) einrichten

1. API-Schlüssel in der Claude Console anlegen (platform.claude.com → API Keys).
2. Im Repository unter Settings → Secrets and variables → Actions die Secrets `ANTHROPIC_API_KEY`, `CLOUDFLARE_API_TOKEN` (Vorlage „Edit Cloudflare Workers“) und `CLOUDFLARE_ACCOUNT_ID` anlegen. Die Variable `EXPO_PUBLIC_FIREBASE_PROJECT_ID` ist für die Anmeldung schon vorhanden.
3. Unter Actions „Bilderkennung (Cloudflare Worker) veröffentlichen“ starten. Die Zusammenfassung zeigt die Worker-Adresse.
4. Diese Adresse als Repository-Variable `EXPO_PUBLIC_VISION_URL` eintragen und „Web-App auf GitHub Pages veröffentlichen“ neu starten.

Abnahme mit eigenem Foto: angemeldet „Neues Rezept anlegen“ → „Text aus Foto oder Screenshot auslesen“ → Foto wählen. Beim Crêpes-Zettel muss der Entwurf lauten: Crêpes-Teig · 250 g Mehl · 4 Stück Eier · 500 ml Milch · 1 Päckchen Vanillezucker · 50 g Butter · „Butter schmelzen und unterrühren.“ – ohne Portionszahl.

Tests ohne Schlüssel: `npm run test:vision-worker` (Anmeldeprüfung, Grenzen, Anfrage an das Modell, Fehlerfälle) und `npm run test:e2e-auth` (App angemeldet gegen einen Ersatz-Server: gesendet wird nur der entzerrte Zettel, Ergebnis wird zum Entwurf, Ausfall ⇒ Texterkennung auf dem Gerät).

Die Testbilder für `npm run test:e2e-photoscan` werden im Test erzeugt (keine fremden Fotos). Für die Handschrift dient die Schrift Caveat (`e2e/fixtures/caveat-latin.woff2`, SIL Open Font License 1.1).

### Rezept aus Text erstellen (ChatGPT, Notizen & mehr)

| Menü | Text einfügen | Entwurf prüfen | Nährwert-Abgleich | Gespeichert |
| --- | --- | --- | --- | --- |
| ![Menü](docs/screenshots/92-menue-aus-text.png) | ![Text](docs/screenshots/93-text-eingefuegt.png) | ![Entwurf](docs/screenshots/94-text-entwurf-pruefen.png) | ![Abgleich](docs/screenshots/95-text-naehrwerte-abgleich.png) | ![Gespeichert](docs/screenshots/96-text-rezept-gespeichert.png) |

![iPad, Harbor Blue](docs/screenshots/97-text-ipad-harbor.png)

„+“ → **„Aus Text erstellen · ChatGPT, Notizen & mehr“**. Alle bisherigen Wege bleiben im Menü: selbst erstellen, Link, Instagram, Bring!, Screenshots. Die Ansicht „Rezept aus Text erstellen“ enthält ein großes Textfeld, „Aus Zwischenablage einfügen“ und unten fixiert „Rezept erstellen“.

**Eine zentrale Analyse für alle Importwege** (`textToDraft` → `prepareRecipeText` in `src/domain/textImport.ts`). Text-, Foto-, Screenshot- und Bring!-Import nutzen dieselbe Kette:

- **Aufbereitung:** Markdown-Überschriften, Fettdruck, Listen, Checkboxen, Emojis, Trennlinien und Zitate werden entfernt. Markdown-Tabellen (Zutaten mit Menge/Einheit/Zutat/Hinweis, Schritte, Nährwerte) werden in Zeilen umgewandelt. Einleitungs- und Schlusssätze von Chatbots („Hier ist ein leckeres Rezept …“, „Guten Appetit!“, Rückfragen) fallen weg.
- **Abschnitte:** Zutaten, Zubereitung, Nährwerte, Meal Prep, Aufbewahrung/Haltbarkeit, Alternativen/Varianten, Anrichten, Tipps, Anlässe, Ernährung, Beschreibung. Einkaufslisten werden übersprungen. Abschnitte werden auch ohne Doppelpunkt erkannt, „Servieren mit Basilikum.“ bleibt aber ein Schritt.
- **Zutaten:** Menge, Einheit und Name getrennt, Spannen („2–3 EL“) bleiben erhalten. „Nach Gefühl“, „nach Geschmack“ und „etwas …“ brauchen keine Zahl. Doppelte Zutaten aus wiederholten Listen werden entfernt. Geräte, Mahlzeitbegriffe und ganze Sätze werden keine Zutaten.
- **Kopfdaten:** Name, Beschreibung, Portionen, Vorbereitungs-/Koch-/Back-/Gesamtzeit, Temperatur (Backzeit nur mit Ofen), Kategorie, Anlässe.
- **Fließtext** ohne Überschriften: Zutaten werden aus den Sätzen gelesen, die Sätze werden zu Schritten.

**„Entwurf prüfen“ zeigt nur Fehlendes, Widersprüchliches oder Unklares.** Oben steht die Zusammenfassung „Rezept erkannt · N Angaben zu ergänzen“ bzw. „bereit zum Speichern“. Sie aktualisiert sich sofort. Vollständige Zutaten und Schritte sind zugeklappt („6 Zutaten erkannt“). Portionen werden nur abgefragt, wenn sie fehlen, nicht bei Kuchen oder fester Rezeptmenge (Salat). Das Foto ist optional. Speichern geht, sobald Name, Zutaten und Kategorie (und, wo nötig, Portionen) da sind.

**Kategorien und Kennzeichnung:** Kategorien und Genussmomente werden vorgeschlagen, mehrere sind möglich. Angaben wie „glutenfrei“, „laktosefrei“ oder „vegan“ aus dem Text werden gegen die Zutaten geprüft. Zusätze wie „Feta laktosefrei“ oder „glutenfreies Mehl“ zählen. Bei einem Widerspruch oder einer unklaren Zutat (z. B. Backpulver) steht ein offener Punkt „„Glutenfrei“ laut Text – bitte prüfen“. Bestätigt wird mit einem Tipp auf den Chip.

**Nährwerte:** Sie werden immer aus den Zutaten berechnet und sind standardmäßig eingeklappt. Werte aus dem Text erscheinen nur als Abgleich („Text 430 kcal · berechnet mind. 374 kcal“). Fehlen einer Zutat Werte, steht „mind.“, nichts wird geschätzt. Übernommen werden Textwerte nur auf ausdrücklichen Tipp („Textwerte verwenden“, rückgängig mit „Wieder berechnen“).

**Zusatzinformationen** liegen eingeklappt unter „Beschreibung & Hinweise“: Beschreibung, Aufbewahrung und Hinweise (Alternativen, Meal Prep, Tipps), jeder einzeln entfernbar. Die Rezeptansicht zeigt die Beschreibung unter dem Titel.

#### Strukturierte Rezeptanalyse (Gruppen, Stücke, Zeiten, Nährwerte laut Vorlage)

| Entwurf (Tränchentorte) | Nährwerte laut Vorlage | Gespeichertes Rezept |
| --- | --- | --- |
| ![Entwurf](docs/screenshots/98-torte-entwurf.png) | ![Nährwerte](docs/screenshots/99-torte-naehrwerte.png) | ![Rezept](docs/screenshots/100-torte-rezept.png) |

Die Analyse liest den ganzen Text inhaltlich und nicht nur nach Stichwörtern. Eingefügter Text wird nie per Bilderkennung gelesen.

- **Zutatengruppen** („Zutaten für den Knetteig“, „Für die Quarkfüllung“, „Baiser“, „Topping“, „Dressing“, „Bowl:“) werden erkannt und je Zutat gespeichert (`Ingredient.group`). Entwurf, Editor und Rezeptansicht zeigen sie als dezente Zwischenüberschriften. Im Entwurf lassen sich Gruppen umbenennen (Tipp auf den Namen), nach oben und unten verschieben und neu anlegen („Zutatengruppe hinzufügen“). Eine einzelne Zutat wechselt per Tipp die Gruppe. Einkaufsliste und Nährwerte rechnen gleiche Zutaten weiterhin zusammen.
- **Mengen mit Zusatz:** Aus „1 gestrichener TL Backpulver“ wird 1 TL Backpulver mit Zusatz „gestrichen“. Aus „1 Ei (Größe M)“ wird 1 Stück Ei mit „Größe M“. Aus „1 Dose Mandarinen (285 g Abtropfgewicht)“ wird 1 Dose mit dem Zusatz und 285 g je Dose für die Nährwerte. Zusätze gehen nicht verloren und werden keine eigenen Zutaten. „Nach Gefühl“ braucht keine Zahl.
- **Menge und Backform:** Aus „1 Springform (26 cm), 12 Stücke“ wird 1 Kuchen · 12 Stücke mit Springform 26 cm. Es gibt keine Portionsfrage, Nährwerte gelten pro Stück. Auch „Backblech 30 × 40 cm, 20 Stücke“ und „24 Muffins“ werden erkannt.
- **Zeiten und Temperaturen:** Zubereitung, Backzeit (z. B. „60 Minuten plus 10 Minuten für das Baiser“ wird 70 Min. mit beiden Phasen), Ruhe- und Kochzeit. Fehlt die Dauer beim Abkühlen, wird „Auskühlen“ ohne erfundene Zahl übernommen. Alle Temperaturen kommen mit Heizart („180 °C Ober-/Unterhitze · 160 °C Heißluft“).
- **Kategorien:** Mehrere werden übernommen („Kuchen, Dessert“). Glutenfrei, laktosefrei und vegan werden nie automatisch gesetzt.
- **Nährwerte laut Rezeptvorlage:** Gesamt und pro Stück bzw. Portion werden getrennt erkannt, nie doppelt gezählt. Sie werden auf Plausibilität geprüft (gesamt ÷ Stücke = pro Stück; Energie passt zu Eiweiß, Kohlenhydraten und Fett) und gespeichert (`Recipe.sourceNutrition`). Fehlen für eine Zutat Daten, füllen die Vorlagewerte die Lücke, gekennzeichnet als „laut Rezeptvorlage“. Ändern sich die Zutaten, rechnet Prepmeup wieder mit den Zutaten. Die Details stehen unten, standardmäßig eingeklappt.

**Genauere Analyse mit KI (optional):** Ist der Prepmeup-Server eingerichtet (`EXPO_PUBLIC_VISION_URL`, siehe Bilderkennung) und bist du angemeldet, gliedert die KI ungewöhnlich aufgebaute Texte inhaltlich. Das passiert automatisch, wenn auf dem Gerät etwas offen bleibt, und sonst über „Genauer analysieren“. Der Server bekommt nur den eingefügten Text (`{ text }`, höchstens 30 000 Zeichen), mit Anmelde-Token, nur von der Prepmeup-Adresse. Er antwortet in einem festen Schema: Gruppen, Zutaten mit Zusatz, Zeiten, Temperaturen, Nährwertblöcke je Bezug. Die Anweisung lautet: nichts erfinden, Zahlen wörtlich übernehmen. Das Ergebnis läuft durch dieselbe Analyse wie jeder andere Text. Danach folgt eine Gegenprobe mit dem Original: Zutaten oder Mengen, die dort nicht stehen, werden als „nicht im Text gefunden“ markiert. Bei jedem Fehler gilt das Ergebnis vom Gerät. Ohne Anmeldung verlässt kein Text das Gerät.

Tests: `src/domain/__tests__/recipeAnalysis.test.ts` (verbindlicher Regressionstest mit der vollständigen Tränchentorte, dazu Streuselkuchen vom Blech und Bowl mit Dressing), `ingredientGroups.test.ts`, `npm run test:vision-worker` (Textmodus) und `npm run test:e2e-textimport` (Einfügen → Entwurf → Gruppen umbenennen und verschieben → Speichern → nach Neustart prüfen).

Tests: `src/domain/__tests__/textImport.test.ts` mit eigenen Beispieltexten in `src/domain/__fixtures__/text/`: ChatGPT-Markdown, Markdown-Tabellen, Fließtext, Kuchen ohne Portionen, Salat mit Alternativen, wiederholte Listen, Nährwertangaben. Dazu `npm run test:e2e-textimport` (Smartphone und iPad, Candy Pink und Harbor Blue).

### Geführter Kochmodus „Jetzt kochen“

| Start in der Rezeptansicht | Ein Schritt pro Bildschirm | Timer | Fertig |
| --- | --- | --- | --- |
| ![Jetzt kochen](docs/screenshots/101-jetzt-kochen-button.png) | ![Schritt](docs/screenshots/102-kochmodus-schritt1.png) | ![Timer](docs/screenshots/104-kochmodus-timer.png) | ![Abschluss](docs/screenshots/107-abschluss.png) |

| iPad quer (Harbor Blue) | Weiterkochen | Zuordnung korrigieren |
| --- | --- | --- |
| ![iPad](docs/screenshots/109-kochmodus-ipad-harbor.png) | ![Weiterkochen](docs/screenshots/105-weiterkochen.png) | ![Editor](docs/screenshots/108-editor-zuordnung.png) |

„▶ Jetzt kochen“ steht in jeder Rezeptansicht über der Zutatenliste, für alle Rezeptarten und Quellen (eigene Rezepte, Bring!, Foto, Handschrift, Text, Web, erzeugte Rezepte). Die gewählte Menge (Portionen, Stücke oder Rezeptmenge) und die gewählten Alternativen werden übernommen. Der Kochmodus öffnet im Vollbild ohne Tab-Leiste und zeigt immer genau einen Schritt.

- **Ein Schritt pro Bildschirm:** Rezeptname, „Schritt 2 von 6“, dezente Fortschrittsleiste in der gewählten Akzentfarbe, Überschrift („Knetteig zubereiten“, „Kartoffeln vorbereiten“, „Backen“), die vollständige Anweisung in großer Schrift und „Das brauchst du jetzt“. Unten stehen fest „Zurück“ und „Weiter“, oben rechts „Schließen“. Erledigte Schritte sind in der Leiste markiert. Tipp auf ein Segment oder auf „Schritt x von y“ springt direkt zu einem Schritt. Auf dem iPad quer stehen Anleitung und Zutaten nebeneinander.
- **Zutaten je Schritt** (`src/domain/cooking.ts`) erkennt Prepmeup aus dem Text: Wortformen („Eier“ ~ Ei), zusammengesetzte Wörter („Mehl“ → Weizenmehl, „Öl“ → Speiseöl, „Puddingpulver“), Synonyme. Kommen Zutaten mehrfach vor (zweimal „Zucker“ in Knetteig und Quarkfüllung), entscheidet die Gruppe, die der Schritt nennt oder deren Zutaten er verarbeitet. Mengen folgen der gewählten Portionszahl. Eine Teilmenge wird nur gezeigt, wenn sie im Rezept eindeutig steht („100 g Zucker unterrühren“, „die Hälfte der Milch“, Rest = Gesamt − Teilmengen). Sonst steht „Ein Teil der 250 g“ bzw. „Rest von …“, eine Zahl wird nie erfunden. Zutaten ohne Menge erscheinen als „Nach Gefühl“. Wird eine Zutat später nur erwähnt, steht „aus Schritt 1“. Im Rezepteditor lässt sich die Zuordnung je Schritt per Tipp korrigieren (`Recipe.stepIngredients`; sie bleibt beim Verschieben am Schritt). „Wieder automatisch zuordnen“ setzt sie zurück.
- **Timer:** Zeitangaben im Schritt („60 Minuten backen“, „20–25 Minuten köcheln“, „1 Std. gehen lassen“) werden als Timer angeboten. Bei einer Spanne ist die Zeit wählbar, ±1 Min. passt sie an. Starten, Pausieren, Fortsetzen und Zurücksetzen sind möglich, eigene Timer lassen sich hinzufügen. Mehrere Timer laufen parallel und über Schrittwechsel weiter (oben als kleine Chips). Die Restzeit wird aus dem gespeicherten Endzeitpunkt berechnet und stimmt deshalb auch nach App-Wechsel oder Neustart. Am Ende kommen Ton (Web Audio) und Vibration, dazu eine deutliche Markierung.
- **Bildschirm bleibt an** (`src/ui/screenAwake.ts`), nur solange der Kochmodus offen ist. Im Browser bzw. in der Web-App läuft das über die Screen Wake Lock API: Anforderung beim Start, erneut nach jedem App- oder Tab-Wechsel (`visibilitychange`), Freigabe beim Schließen. Unterstützt werden Chrome/Android sowie Safari ab iOS/iPadOS 16.4; als Web-App auf dem Home-Bildschirm zuverlässig ab iOS 18.4. In der iPhone-, iPad- und Android-App läuft es über `expo-keep-awake`. Ohne Unterstützung erscheint ein dezenter Hinweis. Die normale Bildschirmsperre bleibt außerhalb des Kochmodus unverändert.
- **Fortschritt** (Schritt, erledigte Schritte, Timer) bleibt auf dem Gerät gespeichert (`prepmeup-cooking`, 3 Tage). Beim erneuten Öffnen gibt es „Weiterkochen“ oder „Von vorne beginnen“.
- **Fertig:** „Guten Appetit! Dein Rezept ist fertig.“ Mit „Als gegessen eintragen“ wählst du die tatsächlich gegessene Menge und die Mahlzeit fürs Ernährungstagebuch (gekocht heißt nicht alles gegessen). Daneben gibt es „Zum Rezept zurückkehren“.

Tests: `src/domain/__tests__/cooking.test.ts` (Tränchentorte mit drei Gruppen, Portionsumrechnung, Teilmengen und Rest, Alternativen, „nach Gefühl“, manuelle Zuordnung, Timer-Zeitstempel, Fortschritt) und `npm run test:e2e-cooking`. Der E2E-Test deckt Smartphone, iPad quer und hoch sowie Candy Pink und Harbor Blue ab, dazu Wake Lock inklusive App-Wechsel und ohne Unterstützung, Timer mit gesteuerter Uhr, Neustart, Tagebucheintrag und Editor-Korrektur.

### Aus Bring! importieren

| Screenshots | Text prüfen | Rezept | Gespeichert |
| --- | --- | --- | --- |
| ![Screenshots](docs/screenshots/40-bring-screenshots.png) | ![Text](docs/screenshots/41-bring-text.png) | ![Rezept](docs/screenshots/42-bring-rezept.png) | ![Gespeichert](docs/screenshots/43-bring-gespeichert.png) |

Bring! bietet keine öffentliche Schnittstelle, um Rezepte eines Kontos auszulesen. Prepmeup fragt deshalb keine Bring!-Zugangsdaten ab und nutzt keine inoffiziellen Schnittstellen.

**Geführter Import über Screenshots** („+“ → „Bring!-Rezept importieren“ oder „Aus Bring! importieren“). Es gibt kein Linkfeld. Oben zeigt eine dezente Fortschrittsanzeige „Screenshots → Text → Rezept“, der aktive Schritt steht in der Akzentfarbe des gewählten Designs. Die Hauptaktion liegt jeweils in der fixierten Leiste am unteren Rand. Sie verdeckt keine Inhalte, und beim Schrittwechsel öffnet sich die neue Ansicht oben.

1. **Screenshots hinzufügen:** mehrere Bilder auf einmal, nummerierte Vorschau, Entfernen über ×. Hauptaktion: „Text aus Screenshots lesen“. Die Erkennung läuft auf dem Gerät. In der App ohne Texterkennung geht es mit „Weiter zum Text“ weiter (Live Text kopieren und einfügen).
2. **Erkannten Text prüfen:** Der Text lässt sich korrigieren. Hauptaktion: „Text optimieren“.
3. **Rezept überprüfen:** Titel (lange Namen werden umbrochen), Zutaten, Mengen, Einheiten und Zubereitung. Fehlende Angaben lassen sich gezielt ergänzen, Mengenvorschläge und Alternativen bleiben erhalten. Hauptaktion: „Rezept speichern“.
4. **„Dein Rezept wurde gespeichert!“:** Danach öffnet sich das Rezept.

Beim Zurückgehen („‹ Screenshots“, „‹ Text“) bleiben Screenshots und korrigierter Text erhalten. Bereits gelesene Screenshots werden nicht erneut gelesen, nur neu hinzugefügte. Texterkennung, Aufbereitung und Speicherung sind dieselben wie beim übrigen Import. Test: `npm run test:e2e-bring` (Smartphone, iPad, Candy und Harbor).

Daneben gibt es weiterhin:

1. **Teilen-Link** (über „Rezept über Link importieren“): In Bring! Rezept öffnen → Teilen → Link einfügen (oder direkt an Prepmeup teilen). Enthält der Link die Originalseite (Parameter `url`), lädt Prepmeup diese wie jeden Weblink – mit Foto (dauerhaft im Medienspeicher), Zutaten, Mengen, Portionen, Schritten und Zeit. Nährwerte, Badges, Hinweise und Alternativen werden automatisch berechnet.
2. **Eigene Bring!-Rezepte und Vorlagen:** Der Teilen-Link aus der App ist ein Kurzlink (`getbring.onelink.me/…`). Er führt auf Inhalte, die Bring! nur angemeldet in der eigenen App freigibt. Prepmeup erkennt solche Links und führt direkt zum Text-/Screenshot-Import: Zutaten und Schritte in Bring! kopieren oder einen Screenshot wählen.

Fehlende Angaben werden markiert, nie erfunden. Ist ein Rezept schon vorhanden (gleiche Originalseite oder gleicher Titel), weist der Import darauf hin. Mehrere Rezepte werden nacheinander übernommen. Der Export Prepmeup → Bring! bleibt unverändert.

## Rezeptimport, Kategorien, Nährwerte und Alternativen

| Link einfügen | Prüfen | Alternative per Rädchen | Nährwerte |
| --- | --- | --- | --- |
| ![Link](docs/screenshots/08-import-link.png) | ![Prüfen](docs/screenshots/08a-import-pruefen.png) | ![Rädchen](docs/screenshots/08b-import-alternative.png) | ![Nährwerte](docs/screenshots/08c-rezept-naehrwerte.png) |

### Import in drei Schritten

1. **Link einfügen** (Website, Pinterest, Instagram – auch direkt aus der Zwischenablage). Prepmeup erkennt Rezeptname, Fotos, Zutaten mit Mengen und Einheiten, Schritte, Portionen, Zeit und Originalquelle (`src/domain/webImport.ts`):
   - Rezeptseiten: strukturierte Daten nach schema.org/Recipe (JSON-LD), sonst Microdata, sonst Open-Graph-Angaben.
   - Pinterest: Der Pin verweist auf das Originalrezept; diesem Link wird gefolgt.
   - Instagram: Der Text steht nur in der Seitenbeschreibung oder über die Meta-oEmbed-Schnittstelle (`EXPO_PUBLIC_IG_OEMBED_TOKEN`, eigene freigegebene Meta-App nötig). Ohne Zugriff bietet die App sofort das Einfügen von Text oder Screenshot an.
   - Texte werden bereinigt: Hashtags, @-Erwähnungen, Emojis, Links, Werbung, „Link in Bio“ & Co. und persönliche Einleitungen vor der Zutatenliste fallen weg.
2. **Prüfen:** Foto (passendstes vorausgewählt, weitere Bilder zur Auswahl, eigenes Foto möglich), Zutaten, Schritte, Nährwerte, erkannte Kategorien, Profilstatus und der Button „Alternativen“ über der Zutatenliste. Fehlende Mengen oder Portionen werden markiert, nie erfunden. Fehlt eine Menge („+ Menge“) oder stimmt sie nicht, lässt sie sich direkt in der Prüfansicht per Tipp auf die Menge ergänzen oder korrigieren (Zahl und Einheit, bei Eiern o. Ä. „Stück“ vorgeschlagen); falsch erkannte Zeilen lassen sich dort entfernen. Korrekturen über „Zutaten oder Schritte korrigieren“.
3. **Speichern:** Rezeptart bestätigen (vorgeschlagen) und in „Meine Rezepte“ oder der Familiensammlung speichern. Gewählte Alternativen werden direkt übernommen; das Original bleibt im Rezept erhalten.

**Rezeptimport im Browser (optional, empfohlen für Link- und Bring!-Import):** Die iPhone-/Android-App liest Rezeptseiten direkt. Im Browser verbieten die meisten Seiten das Auslesen (CORS) – ohne Proxy zeigt Prepmeup dann „Originalrezept öffnen“ und übernimmt Text oder Screenshot. Für den vollautomatischen Link-Import liegt ein kleiner Proxy bei (`tools/import-proxy/`, Cloudflare Worker, kostenloser Tarif, speichert nichts, antwortet nur der Prepmeup-Adresse):
1. Kostenloses Cloudflare-Konto anlegen; unter *My Profile → API Tokens* ein Token mit der Vorlage „Edit Cloudflare Workers“ erstellen; die *Account ID* steht in der Übersicht rechts.
2. Im Repository unter *Settings → Secrets and variables → Actions* die Secrets `CLOUDFLARE_API_TOKEN` und `CLOUDFLARE_ACCOUNT_ID` anlegen.
3. Unter *Actions* den Workflow „Import-Proxy (Cloudflare Worker) veröffentlichen“ starten – die Zusammenfassung zeigt die Worker-Adresse.
4. Diese Adresse als Repository-*Variable* `EXPO_PUBLIC_IMPORT_PROXY` eintragen und „Web-App auf GitHub Pages veröffentlichen“ neu starten.

Weitere Wege:
- Deep Link: `prepmeup://import?url=<Link>` öffnet den Import und startet die Erkennung; `prepmeup://import?text=…` bereitet geteilten Text auf.
- *„Teilen“ direkt aus Instagram/Pinterest* braucht eine iOS-Share-Extension bzw. einen Android-Share-Intent (z. B. `expo-share-intent`) und einen Development-Build statt Expo Go. Die App wertet geteilte Links und Texte aus, sobald sie als Deep Link ankommen.
- **Mehrere Screenshots pro Rezept** (bis zu 10, z. B. Zutaten und Zubereitung auf getrennten Bildern): auf einmal oder nach und nach wählen, nummeriert, einzeln entfernbar. In der Web-Version liest „Text aus N Screenshots lesen“ den Text in der gewählten Reihenfolge ins Textfeld (Texterkennung Tesseract, liegt mit deutschen Sprachdaten unter `public/ocr/` in der App – nichts geht an fremde Server). Danach prüfen und „Text aufbereiten“. In der iPhone-/iPad-App: Text im Screenshot mit „Live Text“ markieren, kopieren und einfügen. Screenshots werden nicht als Rezeptfoto verwendet.

![Mehrere Screenshots](docs/screenshots/23a-import-mehrere-screenshots.png)

**Screenshots aus Apps (z. B. Bring!-Vorlagen):** Zutat und Menge dürfen in getrennten Zeilen stehen („Brokkoli“ / „250 g“) oder nebeneinander. Bedienelemente („Zurück“, „Zur Liste hinzufügen“, Portionsregler) werden entfernt, „4 Portionen“ wird zur Portionszahl. Vor der Erkennung wird das Bild vergrößert, in Graustufen umgewandelt und im Kontrast verstärkt (Dunkelmodus wird erkannt); typische Lesefehler bei Mengen werden korrigiert (z. B. „%“ → „½“, „250 9“ → „250 g“). Getestet mit nachgestellten Vorlagen-Screenshots (hell und dunkel) und mit echten Bring!-Screenshots einer Vorlage (3 Bilder: Beschreibung mit Fließtext-Zubereitung, Zutaten-Kacheln mit heller Schrift, „Das hast du vermutlich“): Titel, Portionen, alle 10 Zutaten mit Mengen (auch „Gute Prise“ → 1 Prise, „Ein Schuss“ → 1 Schuss) und 5 Zubereitungsschritte; Nährwertangaben, Bedienelemente und Überlappungen beim Scrollen werden entfernt. Die Bildvorbereitung vergleicht jeden Punkt mit seinem Hintergrund (ohne Schriftpunkte) – so wird helle Schrift auf farbigen Kacheln genauso gelesen wie dunkle Schrift auf hellem Grund. Grenzen: Ein Komma in sehr kleiner grauer Schrift kann verloren gehen („1,5 TL“ → „15 TL“) – deshalb erst prüfen, dann „Text aufbereiten“ bzw. „Text optimieren“.

**Automatische Bereinigung vor der Textvorschau (Bring!-Rezepte mit Fließtext-Beschreibung):** Zwischen Texterkennung und Anzeige läuft eine Bereinigung in fünf Stufen. Grundlage ist die Erkennungssicherheit je Wort und Zeile.

1. **Bereinigen:** Zeichensalat aus Rezeptfotos und Illustrationen (unsicher gelesene Zeilen ohne echtes Wort, z. B. „er 77 Sr BEER“) wird entfernt, ebenso Statusleiste, Uhrzeit, Navigation, „Öffne Website“, „Ausgewählte Liste“ mit dem Listennamen, „5 Artikel hinzufügen“ und Symbolreste („W) Zwiebeln“ → „Zwiebeln“). „4 Portionen“ bleibt erhalten, auch wenn die 4 als „A“ gelesen wurde. Unsicher gelesene, aber echte Inhalte bleiben stehen, etwa ein bekanntes Lebensmittel auf einer Kachel oder „Das hast du vermutlich“.
2. **Zusammenführen:** Die Screenshots werden gemeinsam ausgewertet. Die Fließtext-Beschreibung wird in Zutaten und Schritte zerlegt („500g Hackfleisch (Rind) 1Ei1 Zwiebel …“), umbrochene Sätze werden wieder verbunden.
3. **Abgleichen:** Jede Zutat erscheint nur einmal. Beschreibung und Zutaten-Kacheln werden abgeglichen, trotz Einzahl/Mehrzahl, Lesefehlern, Abkürzungen und Zusatzangaben („Hackfleisch / Rindt 500g“ = „500 g Hackfleisch (Rind)“). Mengen werden nie addiert. Fehlt in der Beschreibung eine Menge, kommt sie von der Kachel. Weichen die Mengen voneinander ab, markiert Prepmeup genau diese Zutat („Unterschiedliche Mengen erkannt: 3 Stück oder 4 – bitte prüfen“). Getrennte Mengen innerhalb der Beschreibung (z. B. Mehl für Teig und Füllung) bleiben getrennt. Zutaten unter „Das hast du vermutlich“ werden übernommen. Ob etwas schon im Vorrat ist, entscheidet nur dein Prepmeup-Vorrat bzw. deine Bestätigung.
4. **Korrigieren:** Typische Lesefehler werden korrigiert („Koblauchzehe“ → „1 Zehe Knoblauch“, „1Ei“ → „1 Ei“). Einheiten werden vereinheitlicht („Esslöffel“ → „EL“), nachgestellte Mengen kommen nach vorn („Paniermehl 2–3 EL“ → „2–3 EL Paniermehl“). Gewürze ohne Menge werden zu „nach Gefühl“, und „Paprika“ neben Salz und Pfeffer wird als Gewürz erkannt. Prepmeup erfindet keine Mengen oder Zutaten.
5. **Gliedern:** Titel, Portionen, „Zutaten“ und nummerierte „Zubereitung“. Zeitangaben aus einem Schritt („20 bis 25 Minuten brutzeln“) werden nicht zur Gesamtzeit.

Bereits gegliederte Texte (mit „Zutaten“/„Zubereitung“) bleiben unverändert. Unter dem Textfeld öffnet ein kleiner, eingeklappter Link „Originaltext anzeigen“ den unbearbeiteten Erkennungstext.

**Mengenspannen:** „2–3 EL“ bleibt überall eine Spanne: in Vorschau, Rezeptansicht, Bearbeitung („2–3“ eingeben), Teilen und Druck. Beim Ändern der Portionen wird die Spanne mitskaliert. Für Nährwerte zählt der Mittelwert (als geschätzt gekennzeichnet), für den Einkauf die obere Grenze.

Getestet mit echter Texterkennung zweier Bring!-Screenshots („Frikadellen“: Fließtext-Beschreibung mit Rezeptfoto und Bedienelementen, dann Zutaten-Kacheln mit „Das hast du vermutlich“). Das Ergebnis: Titel, 4 Portionen, 9 Zutaten je einmal, 2–3 EL Paniermehl und 3 getrennte Schritte. Weitere Formate sind ebenfalls abgedeckt: nur Kacheln, abweichende Mengen, Teig/Füllung, bereits gegliederte Texte. Siehe `src/domain/__tests__/bringFrikadellen.test.ts` und `e2e/bring.e2e.js`.

| Vorlage (nachgestellt) | Ergebnis |
|---|---|
| ![Vorlage](docs/screenshots/23d-bring-vorlage-nachgestellt.png) | ![Ergebnis](docs/screenshots/23c-bring-screenshot-zutaten.png) |

### Entwurf prüfen und Rezept bearbeiten (eine gemeinsame Ansicht)

Bring!-, Link-, Screenshot- und Textimport sowie „Rezept selbst erstellen“ und „Bearbeiten“ nutzen dieselben Bausteine (`src/ui/recipeForm.tsx`):

- **Reihenfolge:** Status → Foto und Titel → Portionen/Menge und Zeit → Rezeptart (Chips, inkl. „Genussmomente“ mit Unterkategorien nur bei Auswahl) → Ernährungskennzeichnung (Glutenfrei · Laktosefrei · Vegan als Chips, Widersprüche kurz direkt darunter) → Zutaten → Zubereitung → „Anrichten & Präsentieren“ → „Nährwerte & Berechnung“ (standardmäßig eingeklappt). „Speichern“ und „Abbrechen“ bleiben unten erreichbar.
- **Status oben:** „N Angaben noch zu prüfen“ – immer aus dem aktuellen Stand berechnet (verschobene oder gelöschte Zutaten, „nach Gefühl“, optionale Felder und Original/doppelt-Rezepte ohne Portionen erzeugen keine Hinweise). Antippen zeigt die Liste, ein Eintrag springt zur Stelle und öffnet die Zutat. Alles erledigt ⇒ „Dein Rezept ist bereit.“
- **Zutaten kompakt** in einer Karte: Menge + Einheit · Name · Pfeil bzw. „!“ bei fehlenden Angaben. Antippen öffnet nur diese Zutat (Menge, Einheit, Name, Vorschlag, „Zur Zubereitung verschieben“, „Zutat löschen“); Scrollposition bleibt.
- **Zubereitung** als nummerierte Liste, einzeln bearbeitbar, per Ziehgriff sortierbar, „Zu den Zutaten verschieben“ erkennt Menge, Einheit und Name neu und öffnet die Zutat zur Bestätigung. Verschieben und Löschen ohne Rückfrage, mit „Rückgängig“ in der Fußleiste; der Originaltext bleibt vollständig erhalten. Schritte zählen nie in Nährwerte oder Einkaufsliste.
- **Zeilenerkennung** (`src/domain/lineKind.ts`): Überschriften, Nummerierung, Satzbau, Verben (Infinitiv am Ende, Imperativ), Küchenbegriffe und Nachbarzeilen entscheiden – eine Mengenangabe allein macht noch keine Zutat („2 EL Olivenöl in einer Pfanne erhitzen.“ bleibt Schritt, „1 Zwiebel, fein gewürfelt“ bleibt Zutat). Umbrochene Sätze werden zusammengeführt, Zeitangaben übersprungen, Tipps/Hinweise als sonstige Rezeptinformation gespeichert (`recipe.notes`). Unklare Zeilen erscheinen unter „Zuordnung prüfen“ (Zutat · Zubereitungsschritt · Sonstige Information · Entfernen); nicht zugeordnete Zeilen gehen beim Speichern nicht verloren.
- Tests: `src/domain/__tests__/lineKind.test.ts`, `npm run test:e2e-review` (Bring!-Import, Verschieben in beide Richtungen, Rückgängig, Status, „Nach Gefühl“, Rezeptarten, Ernährungs-Chips, Nährwerte eingeklappt, Speichern, Editor, iPad, Harbor Blue).

### Rezeptübersicht und Filter

| Übersicht | Desserts | Genussmomente | Mädelsabend + Desserts |
| --- | --- | --- | --- |
| ![Übersicht](docs/screenshots/34a-rezepte-uebersicht.png) | ![Desserts](docs/screenshots/34g-rezepte-desserts.png) | ![Genussmomente](docs/screenshots/33a-genussmomente.png) | ![Kombiniert](docs/screenshots/33b-genussmomente-maedelsabend.png) |

- Kopf „Prepmeup · Rezeptsammlung / Deine Rezepte“ mit kompaktem **+**-Menü: Rezept selbst erstellen, über Link, Instagram, Bring! oder Screenshots importieren, Rezepte erzeugen.
- Suche mit **Herz** (Favoriten, mit allem kombinierbar) und **Filter-Icon** mit Anzahl aktiver Filter.
- Kategorien im symmetrischen **3×3-Raster** ohne seitliches Scrollen: Alle, Frühstück, Mittagessen · Abendessen, Snacks, Kuchen · Salate, Dips, **Desserts** (Eisbecher-Icon; kleine Outline-Icons, gewählt Navy/Weiß).
- Darunter die breite Kachel **Genussmomente** („Besondere Anlässe & schöne Food-Ideen“) in der dezenten Akzentfarbe des Designs (Candy Pink bzw. Harbor Blue), ganz anklickbar.
- Filtermenü (Bottom Sheet, Mehrfachauswahl): Ernährung & Verträglichkeiten, Ernährungsziele (Protein, Eisen, Magnesium, Vitamin C, Omega-3, Ballaststoffe), Alltag & Zubereitung (Meal-Prep-geeignet, unter 15/30 Minuten, wenig Fleisch), Besondere Anlässe inkl. eigener, Sortierung (Neueste, Alphabetisch, Kürzeste Zeit, Proteinreichste). Footer „Zurücksetzen“ und „N Rezepte anzeigen“. Aktive Filter erscheinen als Labels mit ×.
- Es zählen nur überprüfbare Angaben: Ein Merkmal oder Nährstoffziel greift nur, wenn es anhand der Zutaten bestätigt ist; unbekannt gilt nie als erfüllt (`src/domain/recipeFilter.ts`).
- Bildkacheln (Smartphone 2 Spalten, iPad 3–4): Foto, Zeit, Herz, Name, kleine Ernährungs-Icons aus den Prepmeup-Badges, Hinweis bei Konflikt mit eigenen Unverträglichkeiten.

### Genussmomente

- Eigene Unterseite über die Kachel „Genussmomente“ (Zurück zu „Deine Rezepte“, kein neuer Hauptreiter): „Für die schönen Momente im Leben.“
- Anlässe als 3×3-Raster: Alle, Weihnachten, Ostern, Mädelsabend, Babyparty, Geburtstag, Brunch, Sommerparty, Weitere. „Weitere“ öffnet Silvester, Valentinstag, Hochzeit, Grillabend, Picknick, Dinnerparty und eigene Anlässe.
- Rezeptart über das **Filter-Icon** (Desserts, Kuchen & Gebäck, Dips, Fingerfood, Snacks, Salate, Snackplatten, Getränke …, Mehrfachauswahl), kombinierbar mit dem Anlass, z. B. „Mädelsabend · Desserts“. Aktive Filter sind sichtbar und zurücksetzbar.
- **Automatisch kategorienübergreifend** (`src/domain/momentFit.ts`): Desserts, Kuchen, Gebäck, Dips, Fingerfood, Snacks, Salate, Snackplatten und schön angerichtete Gerichte erscheinen ohne Markierung. Passende Anlässe werden aus Rezeptart, Name und Merkmalen vorgeschlagen (z. B. Dessert → Mädelsabend, Geburtstag; Salat → Sommerparty). Im Editor sind sie mit ✦ markiert und lassen sich abwählen; ausdrücklich gewählte Anlässe gelten als bestätigt.
- **Babyparty** nur, wenn die Zutaten bekannt sind und keine für Schwangere kritische enthalten ist (Rohmilchkäse, roher Fisch, Rohwurst, rohe Eier, Alkohol). Unklar zählt nie als geeignet. Ist ein Rezept ausdrücklich der Babyparty zugeordnet und enthält eine solche Zutat, erscheint „Für Schwangere prüfen“.
- **Datenmodell:** Rezeptkategorien (`kinds`), Anlässe (`moments.occasions`, abgewählte Vorschläge in `moments.hidden`) und Ernährungskennzeichnungen (`classify.ts`) sind getrennt. Ein Rezept ist nur einmal gespeichert; Kategorien und Genussmomente werden bei jeder Anzeige abgeleitet, also folgen alle Ansichten jeder Änderung. Rezepte, die bisher nur als Genussmoment „Desserts“ (bzw. Dips, Salate, Kuchen) geführt waren, erscheinen automatisch auch in der Kategorie; ältere Rezepte ohne Rezeptart mit eindeutigem Namen (Mousse, Tiramisu, Panna cotta …) ebenso.
- Saisonale Inspiration (z. B. Weihnachten & Silvester im Dezember) erscheint nur, wenn passende Rezepte vorhanden sind.
- Rezeptraster im Magazin-Stil mit dezenter Anlasszeile. Es werden ausschließlich eigene, hinterlegte Rezeptfotos verwendet, sonst der Prepmeup-Platzhalter – keine fremden oder generierten Bilder.
- „Zu einem Event hinzufügen“ im Rezept: übernimmt das Rezept in ein geplantes Event (Rezeptmengen-Rezepte in Originalmenge, sonst nach Gästezahl); die Event-Einkaufsliste füllt sich automatisch.
- Zuordnung beim Anlegen, Bearbeiten und bei allen Importen; Importe schlagen passende Kategorien vor (✦). Ein Rezept bleibt ein einziger Datensatz und erscheint in beiden Ansichten.
- „Anrichten & Präsentieren“ mit Text und Fotos; reine Food-Inspirationen sind gekennzeichnet und werden erst nach Ergänzung für Einkauf und Planung genutzt. Buffet-Mengen zählen nie als persönlich gegessen.

### Mengenmodelle

- Klassische Mahlzeiten: Portionen · Kuchen: 1 Kuchen = 12 Stücke · Salate, Dips & Aufstriche, Snackplatten & Buffet: **Originalmenge oder doppelte Menge** (keine Personenzahl) · Inspirationen: keine Pflichtmengen (`src/domain/quantity.ts`).
- Gespeichert wird immer das Original; verdoppelt wird nur beim Anzeigen und Übernehmen (Einkauf, Wochenplan, Meal Prep, Event) – nie mehrfach.
- Nährwerte ohne angenommene Portion: pro 100 g und für die gesamte Rezeptmenge. Im Wochenplan kann die eigene Verzehrmenge in g eingetragen werden – nur sie zählt für die persönlichen Ziele; ohne Angabe zählt nichts. Der automatische Wochenplan plant solche Rezepte nicht selbst ein.
- Im Bearbeitungsmodus lässt sich das Mengenmodell umstellen (z. B. Salat als Hauptmahlzeit). Bestehende Rezepte behalten ihre Portionen.

### Mengen und Einheiten ergänzen

- **Eine zentrale Einheitenliste** (`UNIT_GROUPS` in `src/domain/units.ts`) für Rezepteditor und alle Importe (Bring!, Link, Screenshot, Text): g, kg, ml, l, Stück, EL, TL, Prise, Messerspitze, Tropfen, Schuss, Päckchen, Packung, Becher, Dose, Glas, Handvoll, Bund, Zweig, Blatt, Scheibe, Zehe und **nach Gefühl**.
- **Fehlende Menge** erscheint in der Prüfansicht „Zutaten überprüfen“ direkt als kompakte Karte: Menge, Einheit („Auswählen“) und ein **Intelligenter Vorschlag** (z. B. Knoblauch → 2 Zehen bei 4 Portionen, Olivenöl → EL, Salz → Prise, Petersilie → Bund, Mehl → g, Mandelmilch → ml). Passende Einheiten stehen oben, darunter alle übrigen.
- Vorschläge (`src/domain/amountSuggest.ts`) berücksichtigen Zutat, Portionen und Rezepttext („3 Knoblauchzehen hacken“) und werden **nie automatisch gespeichert** – nur mit „Übernehmen“. Klar erkannte Mengen werden direkt übernommen.
- Im Editor steht bei fehlender Menge eine Zeile „Menge fehlt · Vorschlag: 1 TL · Übernehmen“.
- **Mengen und Zutaten getrennt** (`unglue` in `src/domain/instagram.ts`, für Bring!-Screenshots, Text, Links und Bildtext): fehlende Leerzeichen werden ergänzt – „1Ei“ ⇒ 1 Stück Ei, „200gFeta“ ⇒ 200 g Feta, „2EL Olivenöl“ ⇒ 2 EL Olivenöl, „3ZehenKnoblauch“ ⇒ 3 Zehen Knoblauch, „Feta200g“ ⇒ 200 g Feta. Getrennt wird nur an einer erkannten Einheit, Zutatennamen bleiben unverändert.
- **Menge, Einheit und Name einzeln bearbeitbar**: In der Import-Prüfung öffnet ein Tipp auf Menge oder Name dieselbe Karte – der Name ist ein eigenes Feld, jede Angabe ändert nur sich selbst (neuer Name ⇒ Nährwert-Zuordnung neu). Im Rezepteditor ebenso.
- **„Nach Gefühl“** (früher „nach Geschmack“, ältere Daten werden beim Laden umgestellt und weiter verstanden): kein Zahlenfeld, keine Zahl gespeichert (keine 0 oder 1), kein Hinweis „Menge fehlt“, speicherbar ohne Zahl; Anzeige „Salz – nach Gefühl“ in Rezept, Teilen und Druck. Bei Salz, Pfeffer, Gewürzen, Kräutern, Öl und Würzzutaten wird „Nach Gefühl“ als Option vorgeschlagen – nur nach Bestätigung übernommen. Einkaufsliste ohne erfundene Menge, Verdoppeln bleibt „nach Gefühl“, Alternativen ebenso. Nährwerte: Gewürze/Kräuter gelten als vernachlässigbar (geschätzt), energiereiche Zutaten wie Öl als nicht quantifiziert ⇒ Summe „ca.“ mit Hinweis „Olivenöl (nach Gefühl)“. Verträglichkeit wird unverändert vollständig geprüft. Tests: `src/domain/__tests__/toTaste.test.ts`, `npm run test:e2e-bring`.
- **Zubereitung tippen ohne Springen:** Mehrzeilige Felder messen ihre Höhe an einer unsichtbaren Kopie, statt sich kurz auf 0 px zusammenzuziehen (das ließ Safari auf iPhone/iPad nach oben springen). Das Blatt hält Abstand zur Tastatur.

### Automatische Ernährungskategorien

`src/domain/classify.ts` – nur aus Zutaten, Mengen und Nährwerten, nie aus dem Rezeptnamen. Jede Kategorie ist *ja*, *nein* oder *nicht eindeutig überprüfbar* (gestrichelter Tag mit „?“), jeweils mit Begründung hinter dem Info-Symbol. Korrektur je Kategorie möglich (mit ✎ markiert).

| Kategorie | Kriterium |
| --- | --- |
| Proteinreich | ≥ 20 % der Energie aus Protein |
| Ballaststoffreich | ≥ 3 g je 100 kcal |
| Zuckerarm | ≤ 5 g Zucker je 100 g Gericht |
| Eisenreich | ≥ 4,2 mg je Portion (30 % des Referenzwerts) |
| Glutenfrei / Laktosefrei | alle Zutaten erkannt und passend (Hafer nur mit Kennzeichnung „glutenfrei“) |
| Vegetarisch / Vegan / Fleischlos | alle Zutaten erkannt und passend |
| Histaminarm* | *nur „potenziell“: keine als histaminreich bekannte und keine unklare Zutat; keine Garantie |

### Rezeptart

Beim Speichern wählt man nur noch die Rezeptart (Mehrfachauswahl): Frühstück, Mittagessen, Abendessen, Snack, Kuchen, Dessert, Gebäck, Getränke, Beilagen, Fingerfood, Brotdose/Lunchbox. Die App schlägt passende Arten vor; daraus ergeben sich die Mahlzeiten im Wochenplan (Beilagen werden nicht allein eingeplant). In der Rezeptliste lässt sich nach Rezeptart filtern.

### Nährwerte mit Fokus

Oben im Rezept bleibt die kompakte Übersicht: **Protein** pro Portion (mit Ring „% Tagesziel“), Gemüse und Obst.

**Vollständige Nährwerte** (`src/domain/nutrientTable.ts`, `src/ui/NutrientFold.tsx`): ganz unten, standardmäßig eingeklappt („Nährwerte“, rechts Kalorien als Kurzinfo). Aufgeklappt steht eine schlichte Liste mit feinen Trennlinien: Kalorien, Protein, Kohlenhydrate, Fett, davon gesättigte Fettsäuren, Zucker, Ballaststoffe, Gemüse, Obst, Eisen, Magnesium, Calcium, Zink, Vitamin C, Vitamin D, Vitamin B12, Omega-3-Fettsäuren.

| Harbor Blue | Candy Pink |
| --- | --- |
| ![Nährwerte](docs/screenshots/16b-weitere-naehrwerte.png) | ![Nährwerte Candy](docs/screenshots/16c-naehrwerte-candy.png) |

- **Darstellung:** kompakte Auswahl *Pro Portion* (Kuchen: *Pro Stück*) · *Gesamt* (Kuchen: *Ganzer Kuchen*) · *Pro 100 g* – letzteres nur, wenn das Gesamtgewicht aller Zutaten bekannt ist. Standard: pro Portion bzw. pro Stück; Rezepte mit fester Rezeptmenge (Salat, Dip, Platte) zeigen standardmäßig das gesamte Rezept.
- **Berechnung:** alles aus denselben Zutatenwerten wie die Übersicht oben (Protein in der Liste = Protein oben). Die Liste rechnet mit dem Rezept, wie es angezeigt wird, und aktualisiert sich sofort bei geänderter Portionszahl oder Originalmenge/doppelter Menge, nach dem Bearbeiten von Zutatenmengen, beim Hinzufügen oder Entfernen von Zutaten und beim Wählen einer Zutatenalternative.
- **„ca.“** steht vor geschätzten oder unvollständigen Werten (z. B. Mengen in EL/Stück, Zutaten ohne Daten). Nicht verfügbare Werte erscheinen als „–“, nie als 0. Fehlen Daten, nennt eine kleine Zeile die betroffenen Zutaten. Mikronährstoffe sind Richtwerte nach BLS/USDA (`src/domain/micros.ts`).

### Zutatenalternativen per Auswahlrädchen

`src/domain/alternatives.ts`: Passt eine Zutat nicht zum Profil (Gluten, Laktose, Allergien, Ernährungsform, Histamin, gesperrte Zutaten), zeigt das Rädchen Original und alle passenden Alternativen; die passendste ist vorausgewählt, „Übernehmen“ bestätigt. Beispiele: Weizenmehl → glutenfreie Mehlmischung / Reismehl / Buchweizenmehl; Milch → laktosefrei / Mandel / Soja; Sahne → laktosefrei / pflanzliche Kochcreme; Haferflocken → glutenfrei / Hirseflocken. Jede Alternative wird gegen *alle* gespeicherten Regeln geprüft. Nicht 1:1 Tauschbares wird umgerechnet (1 Ei → 10 g Leinsamen + 30 ml Wasser mit Vorbereitungsschritt, Butter → 80 % Öl, Hack → 40 % rote Linsen); die Schritte nennen die neue Zutat samt Hinweis.

Danach aktualisieren sich Zutaten, Mengen, Schritte, Nährwerte, Kategorien und Status. **Als meine Variante speichern** legt eine verknüpfte Variante an (das Original bleibt) und ersetzt das Rezept in laufenden und künftigen Wochenplänen – damit stimmt auch die Einkaufsliste. Bei Familienrezepten wählt man unter **Für Personen anpassen** je Person eine eigene Alternative.

### Status

Vier kurze Stufen: **Passt zu deinem Profil · Anpassung verfügbar · Verträglichkeit prüfen · Nicht geeignet**. Details hinter dem Info-Symbol. Hinweise zu Allergien (Kreuzkontakt), Zöliakie, Histamin und nicht eindeutig überprüfbaren Zutaten bleiben immer sichtbar.

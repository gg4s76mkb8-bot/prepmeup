# Prepmeup

> **Less planning. More living.** · Deine Ernährung. Deine Familie. Dein Leben.

Prepmeup ist eine App für Meal Prep, Rezepte und Wochenplanung für iPhone, iPad und Android (eine Codebasis: Expo SDK 58, React Native, TypeScript). Die Ernährungslogik folgt verbindlich dem Dokument „Prepmeup – Ernährungsbriefing“ und den Erweiterungsbriefings (Teil 1 und 2): sichere Konten mit Synchronisierung zwischen Handy und iPad, Onboarding in Schritten, zwei Design-Modi, Prepmeup Family, Smart Recipe Adaptation, Events, Brotdosen, Sport, zentraler Kalender und Prep-Assistent.

Die App enthält **keine Demo- oder Beispielrezepte**. Rezepte entstehen durch Anlegen, Import oder den Rezept-Generator (gespeichert wird erst nach Bestätigung).

| Willkommen | Farbschema vor dem Start | Login in Harbor Blue |
| --- | --- | --- |
| ![Willkommen](docs/screenshots/00-willkommen.png) | ![Farbschema](docs/screenshots/00b-willkommen-harbor.png) | ![Login](docs/screenshots/00c-login-harbor.png) |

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
- **Typografie:** Plus Jakarta Sans (`@expo-google-fonts/plus-jakarta-sans`).
- **Vorschaubilder:** Rezeptkarten zeigen kleine Bilder (`src/ui/FoodThumb.tsx`). Ist ein eigenes Foto vorhanden, wird es angezeigt. Sonst entsteht automatisch eine Teller-Illustration aus den Farben der Zutaten.

### Farbschema schon vor dem Login

Willkommens-, Login-, Registrierungs- und Bestätigungsbildschirm zeigen oben rechts zwei runde Farbfelder (**Candy Pink** · **Ocean Blue**); die aktive Auswahl trägt einen kleinen Haken. Es gibt keinen zusätzlichen Pflichtschritt; der Claim bleibt in beiden Varianten.

- **Sofort:** Die ganze Oberfläche wechselt beim Tippen (Tokens in `theme.ts`, Neuaufbau über `App.tsx`).
- **Unabhängig vom Geschlecht:** Standard ist Candy Pink, die Wahl ist rein persönlich.
- **Vor dem Login:** Die Auswahl liegt im Gerätespeicher (`src/store/device.ts`, Schlüssel `prepmeup-device`), nicht im Konto.
- **Nach dem Login** (`resolveLoginTheme`, aufgerufen in `session.attach`):
  - Neuregistrierung: Die Auswahl wird automatisch ins Profil übernommen.
  - Bestehendes Konto: Das zuletzt im Profil gespeicherte Schema wird geladen.
  - Wurde auf dem Login-Bildschirm bewusst neu gewählt, gilt diese Wahl und wird ins Profil geschrieben.
- **Danach** ist das Profil maßgeblich: änderbar unter **Profil → Design**, über `users/{uid}/state/profile` geräteübergreifend synchronisiert. Das Gerät merkt sich das zuletzt genutzte Schema für den nächsten Login-Bildschirm.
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

- Eigene Auswahl im Onboarding und unter **Profil → Profil bearbeiten**, kombinierbar mit „Proteinreich“, „Zuckerarm“ usw.; auch für Kinderprofile.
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
| Instagram-Link und Caption-Parser | `src/domain/instagram.ts` |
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
| `npm test` | Fachlogik: Altersberechnung, Ziele (Mehrfachauswahl, Hauptziel, Planung), Maßeinheiten (Brüche, Nährwerte, Import, Einkauf), Bedarf (inkl. Muskelaufbau 1,6–2,2 g/kg), Gewichts- und Zieländerung, Unverträglichkeitsfilter, Rollen, Kinder, Portionen, Familienplan, Einkauf, Events, Brotdosen, Sport, Rezeptentfernung, Design-Modi, Farbschema vor dem Login (Gerätespeicher, Übernahme bei Registrierung, Profilschema, Neuauswahl), Wenig Fleisch (Budget, Proteinalternativen, Familienvarianten) |
| `npm run test:emulator` | Mit Firebase-Emulator (Java nötig): Registrierung, Bestätigung, Login, Passwort-Reset, Persistenz und Sync Handy ↔ iPad, Farbschema-Übernahme nach Login, Einladungen, Rollen, Freigaben, Einkaufs-Sync, Austritt, Konto löschen, Zugriffsschutz |
| `npx expo export --platform web && node e2e/flow.e2e.js` | End-to-End im Browser (Playwright): Willkommen mit Claim und Farbkreisen, Auswahlrädchen, Wenig Fleisch, Geburtsdatum → Alter, Ziele mit Hauptziel, neue Einheiten, Onboarding, Generator, Woche, Import, Einkauf, Design-Wechsel, Neustart, Familie, iPad-Layout |

| `npm run test:e2e-auth` | End-to-End gegen die Emulatoren: Farbschema auf dem Login-Bildschirm, Registrierung übernimmt es, zweites Gerät lädt das Profilschema, Neuauswahl beim Login gewinnt, Sync zwischen Geräten, Einwilligung beim ersten Login angelegter Konten |

Hinweis: Die Referenzwerte für Kinder (Energie, Protein, Portionsgrößen nach Altersgruppen) sind Orientierungswerte und sollten fachlich (Kinderärztin/-arzt bzw. Ernährungsfachkraft) validiert werden. Für Kinder gibt es bewusst keine Erwachsenenformeln, kein Kaloriendefizit und keine Diäten.

## Rezept-Import (Instagram, Text, Screenshot)

- Importierte Rezepte durchlaufen dieselben Regeln wie eigene. Eine Vorab-Prüfung erscheint schon im Import, die Live-Prüfung im Editor. Austauschzutaten werden sofort neu validiert.
- Ein Screenshot kann als Rezeptbild übernommen werden. Die App liest keinen Text aus Bildern, deshalb werden Zutaten mit Mengen eingetippt.

- Funktioniert immer: Link einfügen (auch direkt aus der Zwischenablage), dann Caption oder Transkript einfügen. Daraus entsteht ein bearbeitbarer Entwurf. Fehlende oder unklare Mengen werden markiert und nie erfunden. Ein reiner Link lässt sich als Rezeptidee speichern.
- Deep Link: `prepmeup://import?url=<Instagram-Link>` öffnet den Import mit dem Link.
- **Braucht eine externe Einrichtung:**
  - *Plattformzugriff:* Instagram gibt Captions nur über die Meta-oEmbed-API heraus, und dafür braucht es eine von Meta freigegebene App. Wer ein Token in `EXPO_PUBLIC_IG_OEMBED_TOKEN` hinterlegt, bekommt den Text automatisch vorausgefüllt. Ohne Token wird nichts abgerufen.
  - *„Teilen“ direkt aus Instagram:* Dafür braucht es eine iOS-Share-Extension bzw. einen Android-Share-Intent, also eine native Einrichtung (z. B. das Paket `expo-share-intent`) und einen Development-Build statt Expo Go. Die App wertet geteilten Text bereits aus, sobald er als `prepmeup://import?text=…` ankommt.

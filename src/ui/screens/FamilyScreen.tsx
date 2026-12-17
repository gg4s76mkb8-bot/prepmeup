/** Prepmeup Family: Mitglieder, Rollen, Einladungen, Kinderprofile, Freigaben, Aufgaben und Brotdosen. */
import { Ionicons } from '@expo/vector-icons';
import * as Linking from 'expo-linking';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { DAY_LONG, DAY_SHORT, uid } from '../../domain/dates';
import { DEFAULT_PERMS, Member, RELATION_LABEL, Relation, ROLE_LABEL, SHARE_LABEL, validEmail } from '../../domain/family';
import { FamilyTask } from '../../domain/familyPlan';
import { FOOD_BY_ID } from '../../domain/foods';
import { CANDIDATES, LUNCH_PART_LABEL, LUNCHBOX_NOTE, LunchboxPlan, LunchPart, planLunchboxes } from '../../domain/kids';
import { CHILD_NOTE } from '../../domain/needs';
import { ageFrom, DIET_PREFS, INTOLERANCES, RESTRICTION_CLASS_LABEL } from '../../domain/person';
import { DietPref, IntoleranceKey, Profile, Sex } from '../../domain/types';
import { fmtNum } from '../../domain/units';
import { useFamily } from '../../store/family';
import { currentWeekStart, defaultProfile, useStore } from '../../store/store';
import { createFamilyFlow, deleteFamilyFlow, inviteFlow, inviteMailto, leaveFamilyFlow, useSession } from '../../sync/session';
import { Button, Card, Chip, Empty, Field, Notice, Row, SectionTitle, Segmented, Sheet } from '../components';
import { parseGermanDate } from './Onboarding';
import { useFamilyCtx } from '../people';
import { C, F, FONT, R, S } from '../theme';
import { confirmAction, SheetState, useUi } from '../uiStore';
import { lunchboxConstraintsOf } from '../weekData';

const APP_URL = 'https://gg4s76mkb8-bot.github.io/prepmeup/';
const toGerman = (iso?: string) => (iso ? iso.split('-').reverse().join('.') : '');

function Toggle({ label, on, onPress, disabled }: { label: string; on: boolean; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="checkbox" aria-checked={on} aria-disabled={disabled} disabled={disabled} onPress={onPress} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', minHeight: 44, opacity: disabled ? 0.5 : 1 }}>
      <Ionicons name={on ? 'checkbox' : 'square-outline'} size={24} color={C.navy} />
      <Text style={[F.small, { color: C.navy, flex: 1 }]}>{label}</Text>
    </Pressable>
  );
}

function CreateFamily() {
  const profile = useStore((s) => s.profile);
  const mode = useSession((s) => s.mode);
  const ui = useUi();
  const [name, setName] = useState(profile.name ? `Familie ${profile.name}` : 'Meine Familie');
  const [busy, setBusy] = useState(false);
  return (
    <ScrollView contentContainerStyle={{ padding: S.lg, gap: S.lg, maxWidth: 760, width: '100%', alignSelf: 'center' }} testID="family-intro">
      <Text style={F.title} accessibilityRole="header">
        Prepmeup Family
      </Text>
      <Text style={F.body}>Gemeinsam planen, einkaufen und kochen – mit gemeinsamen Basisgerichten und individuellen Portionen, Austauschzutaten und Ergänzungen für jede Person.</Text>
      <Card>
        {['Gemeinsamer Wochenplan & Kalender', 'Einkaufsliste, die live synchronisiert wird', 'Aufgaben: wer kocht, wer kauft ein', 'Kinderprofile ohne eigenes Login – altersgerecht, ohne Diäten', 'Jede/r entscheidet selbst, welche Daten geteilt werden'].map((t) => (
          <Row key={t} style={{ flexWrap: 'nowrap' }}>
            <Ionicons name="checkmark-circle" size={20} color={C.navy} />
            <Text style={[F.body, { flex: 1 }]}>{t}</Text>
          </Row>
        ))}
      </Card>
      {mode === 'local' && <Notice text="Ohne Konto bleibt die Familie auf diesem Gerät (z. B. für Kinderprofile). Einladungen anderer Erwachsener und die Synchronisierung brauchen ein Konto." />}
      <Field testID="family-name" label="Name der Familie" value={name} onChangeText={setName} />
      <Button
        testID="family-create"
        kind="accent"
        icon="people-outline"
        label={busy ? 'Wird angelegt …' : 'Familie erstellen'}
        disabled={busy || !name.trim()}
        onPress={async () => {
          setBusy(true);
          try {
            await createFamilyFlow(name);
            ui.setTab('familie');
            useUi.setState((s) => ({ stacks: { ...s.stacks, heute: [], profil: [] } }));
            ui.showToast('Familie erstellt');
          } catch (e) {
            ui.showToast(e instanceof Error ? e.message : 'Fehler');
          } finally {
            setBusy(false);
          }
        }}
      />
    </ScrollView>
  );
}

export function FamilyScreen() {
  const fam = useFamilyCtx();
  const ui = useUi();
  const invites = useFamily((s) => s.invites);
  const revokeInvite = useFamily((s) => s.revokeInvite);
  const tasks = useFamily((s) => s.tasks);
  const upsertTask = useFamily((s) => s.upsertTask);
  const deleteTask = useFamily((s) => s.deleteTask);
  const completeTask = useFamily((s) => s.completeTask);
  const lunch = useFamily((s) => s.lunchboxes);
  const setMeta = useFamily((s) => s.setMeta);
  const mode = useSession((s) => s.mode);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDay, setTaskDay] = useState<number | undefined>();
  const [taskWho, setTaskWho] = useState<string | undefined>();
  const [editName, setEditName] = useState<string>();
  if (!fam.family) return <CreateFamily />;
  const f = fam.family;
  const adults = f.members.filter((m) => m.role !== 'child');
  const kids = f.members.filter((m) => m.role === 'child');
  const openInvites = Object.values(invites).filter((i) => i.status === 'open');
  const myName = fam.names[fam.myId];

  return (
    <ScrollView contentContainerStyle={{ padding: S.lg, gap: S.lg, maxWidth: 980, width: '100%', alignSelf: 'center', paddingBottom: 60 }} testID="family-screen">
      <View style={{ gap: 4 }}>
        <Text style={F.eyebrow}>Prepmeup Family</Text>
        {editName !== undefined ? (
          <Row style={{ flexWrap: 'nowrap' }}>
            <Field label="Name der Familie" value={editName} onChangeText={setEditName} style={{ flex: 1 }} />
            <Button
              small
              label="OK"
              onPress={() => {
                if (editName.trim()) setMeta({ name: editName.trim() });
                setEditName(undefined);
              }}
            />
          </Row>
        ) : (
          <Pressable disabled={!fam.organizer} onPress={() => setEditName(f.name)} accessibilityRole={fam.organizer ? 'button' : 'text'}>
            <Text style={F.title} accessibilityRole="header">
              {f.name}
            </Text>
          </Pressable>
        )}
        <Text style={F.small}>
          Deine Rolle: {fam.me ? ROLE_LABEL[fam.me.role] : '–'} · Deine Freigabe: {fam.me ? SHARE_LABEL[fam.me.share] : '–'}
        </Text>
      </View>

      <Card testID="family-members">
        <SectionTitle
          title="Mitglieder"
          right={
            fam.can('manageMembers') ? (
              <Row>
                <Button small kind="soft" icon="mail-outline" label="Einladen" onPress={() => ui.open({ type: 'invite' })} testID="family-invite" />
                <Button small kind="accent" icon="add" label="Kind" onPress={() => ui.open({ type: 'child' })} testID="family-add-child" />
              </Row>
            ) : undefined
          }
        />
        {[...adults, ...kids].map((m) => (
          <Pressable key={m.id} accessibilityRole="button" onPress={() => (m.role === 'child' ? fam.can('manageChild') && ui.open({ type: 'child', memberId: m.id }) : ui.open({ type: 'member', memberId: m.id }))} testID={`member-${m.role}`}>
            <Row style={{ flexWrap: 'nowrap', paddingVertical: 6 }}>
              <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: m.id === fam.myId ? C.pink : C.coast, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontFamily: FONT[800], color: C.ink }}>{m.name.slice(0, 1).toUpperCase()}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[F.body, { fontFamily: FONT[700] }]}>
                  {m.name}
                  {m.id === fam.myId ? ' (ich)' : ''}
                </Text>
                <Text style={F.tiny}>
                  {ROLE_LABEL[m.role]}
                  {m.relation !== 'self' && m.role !== 'child' ? ` · ${RELATION_LABEL[m.relation]}` : ''}
                  {m.status === 'invited' ? ' · eingeladen' : ''}
                  {m.role === 'child' && m.childProfile ? ` · ${m.childProfile.age} Jahre` : ''}
                  {m.role !== 'child' && m.status === 'active' ? ` · ${m.share === 'none' ? 'keine Freigabe' : m.share === 'planning' ? 'Planungsdaten freigegeben' : 'Profil freigegeben'}` : ''}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={C.navy} />
            </Row>
          </Pressable>
        ))}
        {openInvites.length > 0 && (
          <View style={{ gap: 6 }}>
            <Text style={F.h3}>Offene Einladungen</Text>
            {openInvites.map((inv) => (
              <Row key={inv.id} style={{ flexWrap: 'nowrap' }}>
                <Text style={[F.small, { flex: 1 }]}>
                  {inv.email} · {ROLE_LABEL[inv.role]}
                </Text>
                <Button small kind="soft" label="E-Mail" onPress={() => void Linking.openURL(inviteMailto(inv, APP_URL, myName))} />
                {fam.can('invite') && <Button small kind="ghost" label="Zurückziehen" onPress={() => revokeInvite(inv.id)} />}
              </Row>
            ))}
          </View>
        )}
        <Text style={F.tiny}>Administratoren sehen Gesundheitsdaten anderer Erwachsener nicht automatisch – nur, was jede Person selbst freigibt.</Text>
      </Card>

      <Card testID="family-task-card">
        <SectionTitle title="Aufgaben" sub="Kochen, Einkaufen, Vorbereiten – mit Zuständigkeit und Erledigt-Status." />
        {Object.values(tasks).length === 0 && <Text style={F.small}>Noch keine Aufgaben. Koch- und Einkaufsaufgaben entstehen auch automatisch aus dem Familienplan.</Text>}
        {Object.values(tasks)
          .sort((a, b) => (a.day ?? 9) - (b.day ?? 9))
          .map((t) => (
            <Row key={t.id} style={{ flexWrap: 'nowrap' }}>
              <Pressable accessibilityRole="checkbox" aria-checked={t.done} onPress={() => completeTask(t.id, fam.myId)} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', minHeight: 44, flex: 1 }}>
                <Ionicons name={t.done ? 'checkbox' : 'square-outline'} size={24} color={C.navy} />
                <View style={{ flex: 1 }}>
                  <Text style={[F.body, { textDecorationLine: t.done ? 'line-through' : 'none' }]}>{t.title}</Text>
                  <Text style={F.tiny}>
                    {t.day !== undefined ? DAY_LONG[t.day] : 'ohne Tag'} · {t.assignee ? fam.names[t.assignee] : 'niemand zuständig'}
                    {t.done && t.doneBy ? ` · erledigt von ${fam.names[t.doneBy] ?? ''}` : ''}
                  </Text>
                </View>
              </Pressable>
              {fam.can('editTasks') && <Button small kind="ghost" label="Löschen" onPress={() => deleteTask(t.id)} />}
            </Row>
          ))}
        {fam.can('editTasks') && (
          <View style={{ gap: S.sm, padding: S.sm, borderRadius: R.md, backgroundColor: C.sand }}>
            <Field testID="task-title" label="Neue Aufgabe" value={taskTitle} onChangeText={setTaskTitle} placeholder="z. B. Gemüse schnippeln" />
            <Row>
              {DAY_SHORT.map((d, i) => (
                <Chip key={d} label={d} selected={taskDay === i} onPress={() => setTaskDay(taskDay === i ? undefined : i)} />
              ))}
            </Row>
            <Row>
              {adults.filter((m) => m.status === 'active').map((m) => (
                <Chip key={m.id} label={m.name} selected={taskWho === m.id} onPress={() => setTaskWho(taskWho === m.id ? undefined : m.id)} />
              ))}
            </Row>
            <Button
              small
              testID="task-add"
              label="Aufgabe hinzufügen"
              icon="add"
              disabled={!taskTitle.trim()}
              onPress={() => {
                const t: FamilyTask = { id: uid('t'), title: taskTitle.trim(), kind: 'other', day: taskDay, assignee: taskWho, done: false };
                upsertTask(t);
                setTaskTitle('');
              }}
            />
          </View>
        )}
      </Card>

      {kids.length > 0 && (
        <Card testID="family-lunchboxes">
          <SectionTitle title="Brotdosen & Kita-Frühstück" sub="Altersgerecht, abwechslungsreich, wenig Zucker – mit Vorgaben der Einrichtung." />
          {kids.map((k) => (
            <Row key={k.id} style={{ flexWrap: 'nowrap' }}>
              <Text style={[F.body, { flex: 1 }]}>
                {k.name}
                {lunch[k.id] ? ` · ${lunch[k.id].days.map((d) => DAY_SHORT[d]).join(', ')}${lunch[k.id].recurring ? ' · wöchentlich' : ''}` : ' · noch kein Plan'}
              </Text>
              <Button small kind="soft" label="Planen" onPress={() => ui.open({ type: 'lunchbox', memberId: k.id })} disabled={!fam.can('manageChild')} />
            </Row>
          ))}
        </Card>
      )}

      <Card>
        <SectionTitle title="Einstellungen" />
        <Button kind="soft" icon="shield-checkmark-outline" label="Meine Freigabe & Datenschutz" onPress={() => ui.push({ name: 'privacy' })} />
        {mode === 'local' && <Notice text="Lokaler Modus: Die Familie liegt nur auf diesem Gerät." />}
        <Button
          kind="ghost"
          icon="exit-outline"
          label="Familie verlassen"
          onPress={async () => {
            if (!(await confirmAction('Familie verlassen?', 'Deine persönlichen Daten bleiben erhalten.', 'Verlassen'))) return;
            try {
              await leaveFamilyFlow();
            } catch (e) {
              ui.showToast(e instanceof Error ? e.message : 'Fehler');
            }
          }}
        />
        {fam.can('deleteFamily') && (
          <Button
            kind="danger"
            icon="trash-outline"
            label="Familie löschen"
            onPress={async () => {
              if (await confirmAction('Familie löschen?', 'Alle Familiendaten inklusive Kinderprofilen, Familienplänen, Aufgaben und der gemeinsamen Einkaufsliste werden gelöscht. Persönliche Daten aller Mitglieder bleiben erhalten.', 'Löschen')) await deleteFamilyFlow();
            }}
          />
        )}
      </Card>
    </ScrollView>
  );
}

export function InviteSheet() {
  const ui = useUi();
  const fam = useFamilyCtx();
  const mode = useSession((s) => s.mode);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'adult' | 'coadmin'>('adult');
  const [relation, setRelation] = useState<Relation>('partner');
  return (
    <Sheet
      visible
      title="Erwachsene einladen"
      onClose={ui.close}
      testID="invite-sheet"
      footer={
        <Button
          testID="invite-send"
          label="Einladen"
          icon="mail-outline"
          style={{ flex: 1 }}
          disabled={!validEmail(email)}
          onPress={async () => {
            const inv = await inviteFlow(email, role, relation);
            ui.close();
            ui.showToast('Einladung angelegt');
            if (mode !== 'local') void Linking.openURL(inviteMailto(inv, APP_URL, fam.names[fam.myId])).catch(() => undefined);
          }}
        />
      }
    >
      <Text style={F.small}>Die eingeladene Person registriert sich mit dieser E-Mail-Adresse und bestätigt sie. Danach sieht sie die Einladung und tritt mit eigenem Login bei. Wir öffnen deine Mail-App mit einem vorbereiteten Text.</Text>
      {mode === 'local' && <Notice tone="warn" text="Im lokalen Modus wird die Einladung vorgemerkt und beim Einrichten eines Kontos verschickt." />}
      <Field testID="invite-email" label="E-Mail-Adresse" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
      <Text style={F.h3}>Beziehung</Text>
      <Row>
        {(['partner', 'spouse', 'household'] as Relation[]).map((r) => (
          <Chip key={r} label={RELATION_LABEL[r]} selected={relation === r} onPress={() => setRelation(r)} />
        ))}
      </Row>
      <Text style={F.h3}>Rolle</Text>
      <Segmented
        label="Rolle"
        value={role}
        onChange={setRole}
        options={[
          { value: 'adult', label: 'Erwachsenes Mitglied' },
          ...(fam.me?.role === 'admin' ? [{ value: 'coadmin' as const, label: 'Co-Administrator' }] : []),
        ]}
      />
      <Text style={F.tiny}>Co-Administratoren können Mitglieder einladen und Kinderprofile verwalten. Gesundheitsdaten anderer Erwachsener sehen sie trotzdem nur mit deren Freigabe.</Text>
    </Sheet>
  );
}

export function MemberSheet({ s }: { s: Extract<SheetState, { type: 'member' }> }) {
  const ui = useUi();
  const fam = useFamilyCtx();
  const setRole = useFamily((st) => st.setRole);
  const setPerms = useFamily((st) => st.setPerms);
  const removeMember = useFamily((st) => st.removeMember);
  const m = fam.family?.members.find((x) => x.id === s.memberId);
  if (!m) return null;
  const self = m.id === fam.myId;
  const canManage = fam.can('manageMembers') && !self && m.role !== 'admin';
  return (
    <Sheet visible title={m.name} onClose={ui.close} testID="member-sheet">
      <Text style={F.small}>
        {ROLE_LABEL[m.role]} · {RELATION_LABEL[m.relation]}
        {m.email ? ` · ${m.email}` : ''}
        {m.status === 'invited' ? ' · Einladung offen' : ''}
      </Text>
      <Card style={{ gap: 6 }}>
        <Text style={F.h3}>Freigabe</Text>
        <Text style={F.small}>{SHARE_LABEL[m.share]}</Text>
        {m.planning && m.share !== 'none' && (
          <Text style={F.tiny}>
            Portionsfaktor ×{fmtNum(m.planning.portion, 2)}
            {m.planning.protein ? ` · Protein ${m.planning.protein} g/Tag` : ''}
            {m.planning.rules.allergies?.length ? ' · Allergien hinterlegt' : ''}
          </Text>
        )}
        {self && <Button small kind="soft" label="Meine Freigabe ändern" onPress={() => (ui.close(), ui.push({ name: 'privacy' }))} />}
      </Card>
      {fam.can('setRole', m) && (
        <View style={{ gap: S.sm }}>
          <Text style={F.h3}>Rolle</Text>
          <Segmented
            label="Rolle"
            value={m.role as 'adult' | 'coadmin'}
            onChange={(r) => setRole(m.id, r)}
            options={[
              { value: 'adult', label: 'Erwachsenes Mitglied' },
              { value: 'coadmin', label: 'Co-Administrator' },
            ]}
          />
        </View>
      )}
      {canManage && m.status === 'active' && (
        <View style={{ gap: 4 }}>
          <Text style={F.h3}>Rechte</Text>
          <Toggle label="Wochenpläne bearbeiten" on={m.perms.plan} onPress={() => setPerms(m.id, { plan: !m.perms.plan })} />
          <Toggle label="Einkaufsliste bearbeiten (abhaken dürfen alle)" on={m.perms.shopping} onPress={() => setPerms(m.id, { shopping: !m.perms.shopping })} />
          <Toggle label="Gemeinsame Rezepte bearbeiten" on={m.perms.recipes} onPress={() => setPerms(m.id, { recipes: !m.perms.recipes })} />
        </View>
      )}
      {fam.can('removeMember', m) && !self && (
        <Button
          kind="danger"
          icon="person-remove-outline"
          label="Aus der Familie entfernen"
          onPress={async () => {
            if (!(await confirmAction(`${m.name} entfernen?`, 'Die Person verliert den Zugriff auf Familienpläne und die gemeinsame Einkaufsliste. Ihre persönlichen Daten bleiben erhalten.', 'Entfernen'))) return;
            removeMember(m.id);
            ui.close();
          }}
        />
      )}
    </Sheet>
  );
}

const ALL_KID_FOODS = Object.entries(CANDIDATES).flatMap(([part, ids]) => ids.map((id) => ({ id, part: part as LunchPart })));

export function ChildSheet({ s }: { s: Extract<SheetState, { type: 'child' }> }) {
  const ui = useUi();
  const fam = useFamilyCtx();
  const addChild = useFamily((st) => st.addChild);
  const upsertMember = useFamily((st) => st.upsertMember);
  const setChildProfile = useFamily((st) => st.setChildProfile);
  const removeMember = useFamily((st) => st.removeMember);
  const childProfiles = useFamily((st) => st.childProfiles);
  const existing = s.memberId ? fam.family?.members.find((m) => m.id === s.memberId) : undefined;
  const base: Profile = (s.memberId && childProfiles[s.memberId]) || { ...defaultProfile, age: 6, weightKg: 21, heightCm: 118, onboarded: true, prefs: [], intolerances: [] };
  const [name, setName] = useState(existing?.name ?? '');
  const [birth, setBirth] = useState(toGerman(base.birthDate));
  const [age, setAge] = useState(base.birthDate ? '' : String(base.age));
  const [weight, setWeight] = useState(String(base.weightKg).replace('.', ','));
  const [height, setHeight] = useState(base.heightCm ? String(base.heightCm) : '');
  const [sex, setSex] = useState<Sex>(base.sex);
  const [ints, setInts] = useState<IntoleranceKey[]>(base.intolerances ?? []);
  const [prefs, setPrefs] = useState<DietPref[]>(base.prefs ?? []);
  const [likes, setLikes] = useState<string[]>(existing?.likes ?? []);
  const [dislikes, setDislikes] = useState<string[]>(existing?.dislikes ?? []);
  const [inst, setInst] = useState(existing?.institution ?? { kind: 'kita' as const, nutFree: true, cooling: false, days: [0, 1, 2, 3, 4], rules: '' });
  const n = (v: string) => Number(v.replace(',', '.')) || undefined;
  const birthDate = birth.trim() ? parseGermanDate(birth) : undefined;
  const ageNum = ageFrom(birthDate, Math.round(n(age) ?? base.age));
  const valid = name.trim() && (birthDate || n(age) !== undefined) && ageNum < 18 && n(weight);
  const allowedPrefs: DietPref[] = ['mixed', 'vegetarian', 'vegan', 'pescetarian', 'plantDairy', 'lowSugar', 'highFiber', 'ironRich'];

  const save = () => {
    const profile: Profile = {
      ...base,
      name: name.trim(),
      birthDate,
      age: ageNum,
      sex,
      weightKg: n(weight)!,
      heightCm: n(height),
      intolerances: ints,
      prefs,
      likes,
      dislikes,
      rules: { ...base.rules, histamine: ints.includes('histamine') ? 'strict' : 'off' },
      onboarded: true,
    };
    if (existing) {
      upsertMember({ ...existing, name: name.trim(), likes, dislikes, institution: inst });
      setChildProfile(existing.id, profile);
    } else {
      addChild(name, profile, { likes, dislikes, institution: inst });
    }
    ui.close();
    ui.showToast(existing ? 'Kinderprofil gespeichert' : 'Kind hinzugefügt');
  };

  return (
    <Sheet
      visible
      title={existing ? `${existing.name} bearbeiten` : 'Kind hinzufügen'}
      onClose={ui.close}
      testID="child-sheet"
      footer={
        <>
          {existing && (
            <Button
              kind="ghost"
              icon="trash-outline"
              label="Entfernen"
              onPress={async () => {
                if (await confirmAction(`${existing.name} entfernen?`, 'Das Kinderprofil, Brotdosen und Zuordnungen werden gelöscht.', 'Entfernen')) {
                  removeMember(existing.id);
                  ui.close();
                }
              }}
            />
          )}
          <Button testID="child-save" label="Speichern" icon="checkmark" style={{ flex: 1 }} disabled={!valid} onPress={save} />
        </>
      }
    >
      <Notice text={`Kinder haben kein eigenes Login. ${CHILD_NOTE}`} />
      <Field testID="child-name" label="Name" value={name} onChangeText={setName} />
      <Row style={{ alignItems: 'flex-start' }}>
        <Field label="Geburtsdatum" placeholder="TT.MM.JJJJ" value={birth} onChangeText={setBirth} style={{ flex: 1, minWidth: 140 }} />
        <Field testID="child-age" label="oder Alter" value={age} onChangeText={setAge} keyboardType="number-pad" editable={!birth.trim()} style={{ flex: 1, minWidth: 90 }} />
      </Row>
      <Row style={{ alignItems: 'flex-start' }}>
        <Field testID="child-weight" label="Gewicht (kg)" value={weight} onChangeText={setWeight} keyboardType="decimal-pad" style={{ flex: 1, minWidth: 110 }} />
        <Field label="Größe (cm)" value={height} onChangeText={setHeight} keyboardType="number-pad" style={{ flex: 1, minWidth: 110 }} />
      </Row>
      <Segmented
        label="Geschlecht"
        value={sex}
        onChange={setSex}
        options={[
          { value: 'female', label: 'Mädchen' },
          { value: 'male', label: 'Junge' },
          { value: 'unspecified', label: 'keine Angabe' },
        ]}
      />
      {ageNum >= 18 && <Notice tone="warn" text="Ab 18 Jahren bitte als erwachsenes Mitglied mit eigenem Login einladen." />}
      <Text style={F.h3}>Unverträglichkeiten & Allergien</Text>
      <Row>
        {INTOLERANCES.filter((i) => i.id !== 'none').map((i) => (
          <Chip key={i.id} label={`${i.label} (${RESTRICTION_CLASS_LABEL[i.cls]})`} selected={ints.includes(i.id)} onPress={() => setInts(ints.includes(i.id) ? ints.filter((x) => x !== i.id) : [...ints, i.id])} />
        ))}
      </Row>
      <Text style={F.h3}>Ernährungsform</Text>
      <Row>
        {DIET_PREFS.filter((d) => allowedPrefs.includes(d.id)).map((d) => (
          <Chip key={d.id} label={d.label} selected={prefs.includes(d.id)} onPress={() => setPrefs(prefs.includes(d.id) ? prefs.filter((x) => x !== d.id) : [...prefs, d.id])} />
        ))}
      </Row>
      {prefs.includes('vegan') && <Notice tone="warn" text="Vegane Ernährung bei Kindern bitte ärztlich bzw. ernährungsfachlich begleiten lassen (u. a. Vitamin B12, Jod, Eisen, Calcium)." />}
      <Text style={F.h3}>Mag gern / mag nicht</Text>
      <Text style={F.tiny}>Einmal tippen: mag gern · zweimal: mag nicht · dreimal: neutral</Text>
      <Row>
        {ALL_KID_FOODS.map(({ id }) => {
          const f = FOOD_BY_ID[id];
          if (!f) return null;
          const l = likes.includes(id);
          const d = dislikes.includes(id);
          return (
            <Chip
              key={id}
              label={`${l ? '♥ ' : d ? '✕ ' : ''}${f.name}`}
              selected={l || d}
              onPress={() => {
                if (!l && !d) setLikes([...likes, id]);
                else if (l) {
                  setLikes(likes.filter((x) => x !== id));
                  setDislikes([...dislikes, id]);
                } else setDislikes(dislikes.filter((x) => x !== id));
              }}
            />
          );
        })}
      </Row>
      <Card style={{ gap: S.sm }}>
        <Text style={F.h3}>Einrichtung</Text>
        <Segmented
          label="Einrichtung"
          value={inst.kind}
          onChange={(kind) => setInst({ ...inst, kind })}
          options={[
            { value: 'kita', label: 'Kita' },
            { value: 'school', label: 'Schule' },
          ]}
        />
        <Toggle label="Nussfreie Einrichtung" on={inst.nutFree} onPress={() => setInst({ ...inst, nutFree: !inst.nutFree })} />
        <Toggle label="Kühlmöglichkeit vorhanden" on={inst.cooling} onPress={() => setInst({ ...inst, cooling: !inst.cooling })} />
        <Row>
          {DAY_SHORT.slice(0, 5).map((d, i) => (
            <Chip key={d} label={d} selected={inst.days.includes(i)} onPress={() => setInst({ ...inst, days: inst.days.includes(i) ? inst.days.filter((x) => x !== i) : [...inst.days, i].sort() })} />
          ))}
        </Row>
        <Field label="Vorgaben der Einrichtung" value={inst.rules ?? ''} onChangeText={(rules) => setInst({ ...inst, rules })} placeholder="z. B. keine Süßigkeiten, Brotdose ohne Verpackungsmüll" />
      </Card>
    </Sheet>
  );
}

export function LunchboxSheet({ s }: { s: Extract<SheetState, { type: 'lunchbox' }> }) {
  const ui = useUi();
  const fam = useFamilyCtx();
  const lunch = useFamily((st) => st.lunchboxes[s.memberId]);
  const setLunchbox = useFamily((st) => st.setLunchbox);
  const m = fam.family?.members.find((x) => x.id === s.memberId);
  const week = currentWeekStart();
  const [seed, setSeed] = useState(0);
  const [plan, setPlan] = useState<LunchboxPlan>(() => lunch ?? { memberId: s.memberId, days: m?.institution?.days ?? [0, 1, 2, 3, 4], recurring: true, weeks: {}, packAt: 'evening' });
  const c = useMemo(() => (m ? lunchboxConstraintsOf(m) : undefined), [m]);
  const days = useMemo(() => (c ? (plan.weeks[week] && seed === 0 ? plan.weeks[week] : planLunchboxes(plan.days, c, `${week}|${seed}`)) : []), [c, plan, week, seed]);
  if (!m || !c) return null;
  return (
    <Sheet
      visible
      title={`Brotdosen für ${m.name}`}
      onClose={ui.close}
      testID="lunchbox-sheet"
      footer={
        <Button
          testID="lunchbox-save"
          label="Übernehmen"
          icon="checkmark"
          style={{ flex: 1 }}
          onPress={() => {
            setLunchbox({ ...plan, weeks: { ...plan.weeks, [week]: days } });
            ui.close();
            ui.showToast('Brotdosen geplant');
          }}
        />
      }
    >
      <Notice text={LUNCHBOX_NOTE} />
      <Text style={F.small}>
        {m.childProfile ? `${m.childProfile.age} Jahre` : ''} · {c.nutFree ? 'nussfrei' : 'Nüsse erlaubt'} · {c.cooling ? 'mit Kühlung' : 'ohne Kühlung'}
        {c.institutionRules ? ` · ${c.institutionRules}` : ''}
      </Text>
      <Row>
        {DAY_SHORT.slice(0, 5).map((d, i) => (
          <Chip key={d} label={d} selected={plan.days.includes(i)} onPress={() => setPlan({ ...plan, days: plan.days.includes(i) ? plan.days.filter((x) => x !== i) : [...plan.days, i].sort() })} />
        ))}
      </Row>
      <Toggle label="Jede Woche wiederholen (wiederkehrender Plan)" on={plan.recurring} onPress={() => setPlan({ ...plan, recurring: !plan.recurring })} />
      <Segmented
        label="Packen"
        value={plan.packAt}
        onChange={(packAt) => setPlan({ ...plan, packAt })}
        options={[
          { value: 'evening', label: 'am Vorabend packen' },
          { value: 'morning', label: 'morgens packen' },
        ]}
      />
      {days.map((d) => (
        <Card key={d.day} style={{ gap: 4 }} testID="lunchbox-day">
          <Text style={F.h3}>{DAY_LONG[d.day]}</Text>
          {d.items.map((i) => (
            <Text key={i.part} style={F.small}>
              {LUNCH_PART_LABEL[i.part]}: {i.name} ({i.grams} g){i.notes.length ? ` – ${i.notes.join('; ')}` : ''}
            </Text>
          ))}
          {d.notes.map((n) => (
            <Text key={n} style={F.tiny}>
              {n}
            </Text>
          ))}
        </Card>
      ))}
      <Button kind="soft" icon="refresh-outline" label="Neue Vorschläge" onPress={() => setSeed(seed + 1)} />
    </Sheet>
  );
}

export { DEFAULT_PERMS };
export type { Member };

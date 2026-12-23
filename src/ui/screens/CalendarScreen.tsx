/** Zentraler Kalender (Mahlzeiten, Familie, Varianten, Schule/Kita, Sport, Ereignisse, Vorbereitung, Einkauf) und Vorbereitungsassistent. */
import React, { useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { buildCalendar, CAL_LABEL, CAL_VIEWS, CalView, filterCalendar, prepAssistant } from '../../domain/calendar';
import { addDays, DAY_LONG, fmtDate, weekStartOf } from '../../domain/dates';
import { useStore } from '../../store/store';
import { Button, Card, Chip, IconButton, Notice, Row, SectionTitle } from '../components';
import { useFamilyCtx } from '../people';
import { C, F, FONT, S } from '../theme';
import { useUi } from '../uiStore';
import { useWeekData } from '../weekData';
import { CalIcon } from '../CalIcon';
import { weekRangeLabel } from '../../domain/weekOverview';

function WeekNav({ week, setWeek }: { week: string; setWeek: (w: string) => void }) {
  return (
    <Row style={{ justifyContent: 'space-between' }}>
      <IconButton icon="chevron-back" label="Vorherige Woche" onPress={() => setWeek(weekStartOf(addDays(week, -7)))} bg={C.coast} />
      <Text style={[F.h3, F.num]} testID="calendar-week">{weekRangeLabel(week)}</Text>
      <IconButton icon="chevron-forward" label="Nächste Woche" onPress={() => setWeek(weekStartOf(addDays(week, 7)))} bg={C.coast} />
    </Row>
  );
}

export function CalendarScreen() {
  const ui = useUi();
  const [week, setWeek] = useState(ui.week);
  const [view, setView] = useState<CalView>('all');
  const fam = useFamilyCtx();
  const data = useWeekData(week);
  const items = useMemo(() => filterCalendar(buildCalendar(data.calendarInput), view, fam.myId), [data, view, fam.myId]);
  const views: { id: CalView; label: string }[] = [
    ...CAL_VIEWS.filter((v) => fam.active || (v.id !== 'family' && v.id !== 'school')),
    ...(fam.family?.members ?? []).filter((m) => m.id !== fam.myId && m.status === 'active').map((m) => ({ id: `member:${m.id}` as CalView, label: m.name })),
  ];
  return (
    <ScrollView contentContainerStyle={{ padding: S.lg, gap: S.md, maxWidth: 980, width: '100%', alignSelf: 'center', paddingBottom: 60 }} testID="calendar-screen">
      <Text style={F.title} accessibilityRole="header">
        Kalender
      </Text>
      <WeekNav week={week} setWeek={setWeek} />
      <Row>
        {views.map((v) => (
          <Chip key={v.id} testID={`calview-${v.id}`} label={v.label} selected={view === v.id} onPress={() => setView(v.id)} />
        ))}
      </Row>
      {[0, 1, 2, 3, 4, 5, 6].map((d) => {
        const its = items.filter((i) => i.day === d);
        return (
          <Card key={d} style={{ gap: S.sm, paddingVertical: S.md }} testID={`cal-day-${d}`}>
            <Text style={F.h3}>
              {DAY_LONG[d]} · {fmtDate(addDays(week, d))}
            </Text>
            {its.length === 0 && <Text style={F.tiny}>–</Text>}
            {its.map((i) => (
              <Row key={i.id} gap={S.md} style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }} testID={`cal-item-${i.kind}`}>
                <View style={{ width: 22, paddingTop: 1, alignItems: 'center' }}>
                  <CalIcon kind={i.kind} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[F.body, { fontFamily: FONT[700], textDecorationLine: i.done ? 'line-through' : 'none' }]}>
                    {i.time ? `${i.time} · ` : ''}
                    {i.title}
                  </Text>
                  <Text style={F.tiny}>
                    {CAL_LABEL[i.kind]}
                    {i.subtitle ? ` · ${i.subtitle}` : ''}
                  </Text>
                </View>
              </Row>
            ))}
          </Card>
        );
      })}
      <Row>
        <Button kind="soft" icon="gift-outline" label="Ereignis hinzufügen" onPress={() => ui.open({ type: 'event', scope: fam.active ? 'family' : 'me' })} />
        <Button kind="soft" icon="barbell-outline" label="Training hinzufügen" onPress={() => ui.open({ type: 'sport' })} />
      </Row>
    </ScrollView>
  );
}

export function PrepScreen() {
  const ui = useUi();
  const [week, setWeek] = useState(ui.week);
  const fam = useFamilyCtx();
  const profile = useStore((s) => s.profile);
  const data = useWeekData(week);
  const histamine = profile.rules.histamine !== 'off' || (profile.intolerances ?? []).includes('histamine') || Object.values(fam.diners).some((d) => d.rules?.histamine && d.rules.histamine !== 'off');
  const adults = fam.family ? fam.family.members.filter((m) => m.role !== 'child' && m.status === 'active').map((m) => m.id) : [fam.myId];
  const pa = useMemo(() => prepAssistant({ ...data.calendarInput, histamine, adults }), [data, histamine, adults.join()]);
  const byDay = [-1, 0, 1, 2, 3, 4, 5, 6].map((d) => ({ d, steps: pa.steps.filter((s) => (d < 0 ? s.day < 0 : s.day === d)) })).filter((x) => x.steps.length);
  return (
    <ScrollView contentContainerStyle={{ padding: S.lg, gap: S.md, maxWidth: 980, width: '100%', alignSelf: 'center', paddingBottom: 60 }} testID="prep-screen">
      <Text style={F.title} accessibilityRole="header">
        Vorbereitungsassistent
      </Text>
      <WeekNav week={week} setWeek={setWeek} />
      {pa.histamine && <Notice tone="warn" icon="alert-circle-outline" text="Histaminarm: keine pauschale mehrtägige Kühlschranklagerung. Frisch zubereiten oder direkt nach dem Abkühlen portionsweise einfrieren und bei Bedarf auftauen." />}
      {byDay.length === 0 && <Notice text="Für diese Woche gibt es noch nichts vorzubereiten. Plane Mahlzeiten, Meal-Prep-Chargen, Ereignisse oder Brotdosen." />}
      {byDay.map(({ d, steps }) => (
        <Card key={d} style={{ gap: S.sm }}>
          <Text style={F.h3}>{d < 0 ? 'Sonntag (Vorwoche)' : DAY_LONG[d]}</Text>
          {steps.map((s) => (
            <View key={s.id} style={{ gap: 2 }}>
              <Text style={[F.body, { fontFamily: FONT[700] }]}>{s.title}</Text>
              <Text style={F.small}>{s.detail}</Text>
              {s.assignee ? <Text style={F.tiny}>zuständig: {fam.names[s.assignee] ?? s.assignee}</Text> : null}
            </View>
          ))}
        </Card>
      ))}
      {(pa.safety.length > 0 || pa.notes.length > 0) && (
        <Card>
          <SectionTitle title="Lagerung & Sicherheit" />
          {[...pa.safety, ...pa.notes].map((n) => (
            <Text key={n} style={F.small}>
              • {n}
            </Text>
          ))}
        </Card>
      )}
    </ScrollView>
  );
}

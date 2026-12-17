/**
 * Familienfunktionen auf Datenbankebene: anlegen, einladen, beitreten, verlassen, löschen.
 * Die Rechte werden zusätzlich durch firestore.rules erzwungen.
 */
import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  Firestore,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { DEFAULT_PERMS, Invite, Member, normalizeEmail } from '../domain/family';
import type { FamilyMeta } from '../store/family';
import { encodeMember } from './bindings';
import { stableJson } from './engine';

export const FAMILY_COLLECTIONS = ['members', 'profiles', 'weeks', 'checked', 'tasks', 'recipes', 'events', 'lunchboxes', 'pantry'] as const;

const memberDoc = (m: Member) => ({
  v: stableJson(encodeMember(m)),
  u: Date.now(),
  by: m.uid ?? null,
  uid: m.uid ?? null,
  role: m.role,
  status: m.status,
  email: m.email ?? null,
  perms: { plan: !!m.perms.plan, shopping: !!m.perms.shopping, recipes: !!m.perms.recipes },
});

export const metaDoc = (m: FamilyMeta) => ({
  name: m.name,
  ownerUid: m.ownerUid,
  adminUids: m.adminUids,
  memberUids: m.memberUids,
  createdAt: m.createdAt,
  updatedAt: m.updatedAt,
});

/** Familie anlegen: zuerst das Familiendokument, dann der eigene Mitgliedseintrag (Admin). */
export async function createFamilyRemote(db: Firestore, meta: FamilyMeta, admin: Member): Promise<void> {
  await setDoc(doc(db, 'families', meta.id), metaDoc(meta));
  await setDoc(doc(db, 'families', meta.id, 'members', admin.id), memberDoc(admin));
}

export async function findMyFamily(db: Firestore, uid: string): Promise<FamilyMeta | undefined> {
  const snap = await getDocs(query(collection(db, 'families'), where('memberUids', 'array-contains', uid), limit(1)));
  const d = snap.docs[0];
  if (!d) return undefined;
  return { id: d.id, ...(d.data() as Omit<FamilyMeta, 'id'>) };
}

export async function myOpenInvites(db: Firestore, email: string): Promise<Invite[]> {
  const snap = await getDocs(query(collection(db, 'invites'), where('email', '==', normalizeEmail(email)), where('status', '==', 'open')));
  return snap.docs.map((d) => ({ ...(d.data() as Invite), id: d.id }));
}

export async function writeInvite(db: Firestore, inv: Invite): Promise<void> {
  await setDoc(doc(db, 'invites', inv.id), {
    v: stableJson(inv),
    u: Date.now(),
    by: inv.invitedBy,
    familyId: inv.familyId,
    familyName: inv.familyName,
    email: normalizeEmail(inv.email),
    role: inv.role,
    relation: inv.relation,
    status: inv.status,
    invitedBy: inv.invitedBy,
  });
}

/**
 * Einladung annehmen – in einem atomaren Schreibvorgang:
 * eigener Mitgliedseintrag, Aufnahme in memberUids (ggf. adminUids), Einladung als angenommen markieren,
 * Platzhalter löschen. Die Regeln prüfen, dass eine offene Einladung für die bestätigte E-Mail existiert.
 */
export async function acceptInvite(db: Firestore, user: { uid: string; email: string; name: string }, inv: Invite): Promise<Member> {
  const email = normalizeEmail(user.email);
  const member: Member = {
    id: user.uid,
    uid: user.uid,
    name: user.name || email.split('@')[0],
    role: inv.role,
    relation: inv.relation,
    email,
    status: 'active',
    share: 'planning',
    perms: { ...DEFAULT_PERMS[inv.role] },
    joinedAt: Date.now(),
  };
  const b = writeBatch(db);
  b.set(doc(db, 'families', inv.familyId, 'members', user.uid), memberDoc(member));
  b.update(doc(db, 'families', inv.familyId), {
    memberUids: arrayUnion(user.uid),
    ...(inv.role === 'coadmin' ? { adminUids: arrayUnion(user.uid) } : {}),
  });
  b.update(doc(db, 'invites', inv.id), { status: 'accepted' });
  await b.commit();
  // Platzhalter „eingeladen“ entfernen (darf die eingeladene Person selbst)
  await deleteDoc(doc(db, 'families', inv.familyId, 'members', `inv_${email}`)).catch(() => undefined);
  return member;
}

export const declineInvite = (db: Firestore, inv: Invite) => updateDoc(doc(db, 'invites', inv.id), { status: 'declined' });

/**
 * Familie verlassen. Der Admin muss die Rolle vorher übertragen (nextAdmin = Co-Admin);
 * eigene freigegebene Profildaten werden gelöscht.
 */
export async function leaveFamilyRemote(db: Firestore, fid: string, uid: string, nextAdmin?: Member): Promise<void> {
  const famRef = doc(db, 'families', fid);
  const fam = await getDoc(famRef);
  if (!fam.exists()) return;
  const data = fam.data() as Omit<FamilyMeta, 'id'>;
  if (data.ownerUid === uid) {
    if (!nextAdmin?.uid) throw Object.assign(new Error('Übertrage zuerst die Administration.'), { code: 'prepmeup/needs-admin' });
    await updateDoc(doc(db, 'families', fid, 'members', nextAdmin.id), { role: 'admin', v: stableJson(encodeMember({ ...nextAdmin, role: 'admin' })) });
    const mine = await getDoc(doc(db, 'families', fid, 'members', uid));
    if (mine.exists()) {
      const m = JSON.parse(mine.data().v as string) as Member;
      await updateDoc(mine.ref, { role: 'adult', v: stableJson(encodeMember({ ...m, role: 'adult' })) });
    }
    await updateDoc(famRef, { ownerUid: nextAdmin.uid, adminUids: arrayUnion(nextAdmin.uid), updatedAt: Date.now() });
  }
  await deleteDoc(doc(db, 'families', fid, 'profiles', uid)).catch(() => undefined);
  await deleteDoc(doc(db, 'families', fid, 'members', uid));
  await updateDoc(famRef, { memberUids: arrayRemove(uid), adminUids: arrayRemove(uid) });
}

/** Familie vollständig löschen (nur Admin): alle Familiendaten, Kinderprofile und Einladungen. */
export async function deleteFamilyRemote(db: Firestore, fid: string): Promise<void> {
  for (const c of FAMILY_COLLECTIONS) {
    if (c === 'members') continue;
    const queries =
      c === 'profiles'
        ? [query(collection(db, 'families', fid, c), where('kind', '==', 'child')), query(collection(db, 'families', fid, c), where('share', '==', 'full'))]
        : [collection(db, 'families', fid, c)];
    for (const q of queries) {
      const snap = await getDocs(q);
      await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
    }
  }
  const inv = await getDocs(query(collection(db, 'invites'), where('familyId', '==', fid)));
  await Promise.all(inv.docs.map((d) => deleteDoc(d.ref)));
  const members = await getDocs(collection(db, 'families', fid, 'members'));
  await Promise.all(members.docs.map((d) => deleteDoc(d.ref)));
  await deleteDoc(doc(db, 'families', fid));
}

/** Familien-Metadaten aktualisieren (Name, Admins, Mitglieder – nur Organisatoren). */
export const pushMeta = (db: Firestore, meta: FamilyMeta) => setDoc(doc(db, 'families', meta.id), metaDoc(meta), { merge: true });

/**
 * Phase 0 Security TDD Specification Tests for CareerOS Firestore Rules.
 * Verifies that all "Dirty Dozen" attack payloads fail with PERMISSION_DENIED
 * when executed against the Firebase Emulator Suite (`@firebase/rules-unit-testing`).
 */
import fs from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';

let testEnv: RulesTestEnvironment;

export async function runDirtyDozenSuite() {
  testEnv = await initializeTestEnvironment({
    projectId: 'funky-land-n41j7',
    firestore: {
      rules: fs.readFileSync('firestore.rules', 'utf8'),
    },
  });

  const userA = testEnv.authenticatedContext('userA', {
    email: 'usera@example.com',
    email_verified: true,
  });
  const userAUnverified = testEnv.authenticatedContext('userA', {
    email: 'usera@example.com',
    email_verified: false,
  });
  const userB = testEnv.authenticatedContext('userB', {
    email: 'userb@example.com',
    email_verified: true,
  });

  // Seed valid parent user & archived meeting via security-rules-disabled admin context
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'users', 'userA'), {
      uid: 'userA',
      displayName: 'User A',
      email: 'usera@example.com',
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    });
    await setDoc(doc(db, 'users', 'userA', 'notes', 'note1'), {
      ownerId: 'userA',
      title: 'Prep note',
      content: 'Review system design',
      category: 'Interview',
      pinned: false,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    });
    await setDoc(doc(db, 'users', 'userA', 'meetings', 'archivedMeet'), {
      ownerId: 'userA',
      title: 'Past Sync',
      spaceName: 'spaces/abc',
      meetingUri: 'https://meet.google.com/abc-defg-hij',
      meetingCode: 'abc-defg-hij',
      accessType: 'TRUSTED',
      status: 'archived',
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    });
  });

  // 1. Unverified Email Write -> PERMISSION_DENIED
  await assertFails(
    setDoc(doc(userAUnverified.firestore(), 'users', 'userA'), {
      uid: 'userA',
      displayName: 'User A',
      email: 'usera@example.com',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // 2. Cross-Tenant Read -> PERMISSION_DENIED
  await assertFails(getDoc(doc(userB.firestore(), 'users', 'userA', 'notes', 'note1')));

  // 3. Cross-Tenant List -> PERMISSION_DENIED
  await assertFails(getDocs(collection(userB.firestore(), 'users', 'userA', 'savedContacts')));

  // 4. Root Collection Enumeration -> PERMISSION_DENIED
  await assertFails(getDocs(collection(userA.firestore(), 'users')));

  // 5. Orphaned Subcollection Write (userC has no /users/userC parent doc) -> PERMISSION_DENIED
  const userC = testEnv.authenticatedContext('userC', {
    email: 'userc@example.com',
    email_verified: true,
  });
  await assertFails(
    setDoc(doc(userC.firestore(), 'users', 'userC', 'notes', 'orphan1'), {
      ownerId: 'userC',
      title: 'Orphan',
      content: 'Missing parent user doc',
      category: 'General',
      pinned: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // 6. Identity Spoofing on Create -> PERMISSION_DENIED
  await assertFails(
    setDoc(doc(userA.firestore(), 'users', 'userA', 'notes', 'spoof1'), {
      ownerId: 'userB',
      title: 'Spoofed',
      content: 'Attempting to assign another owner',
      category: 'General',
      pinned: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // 7. Shadow / Ghost Field Injection -> PERMISSION_DENIED
  await assertFails(
    setDoc(doc(userA.firestore(), 'users', 'userA'), {
      uid: 'userA',
      displayName: 'User A',
      email: 'usera@example.com',
      isAdmin: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // 8. Client Timestamp Forgery -> PERMISSION_DENIED
  await assertFails(
    setDoc(doc(userA.firestore(), 'users', 'userA', 'notes', 'forgedTime'), {
      ownerId: 'userA',
      title: 'Time Forged',
      content: 'Past timestamp',
      category: 'General',
      pinned: false,
      createdAt: Timestamp.fromMillis(1000),
      updatedAt: serverTimestamp(),
    })
  );

  // 9. Immutable Owner Tampering on Update -> PERMISSION_DENIED
  await assertFails(
    updateDoc(doc(userA.firestore(), 'users', 'userA', 'notes', 'note1'), {
      ownerId: 'userB',
      updatedAt: serverTimestamp(),
    })
  );

  // 10. ID Poisoning (1KB Document ID) -> PERMISSION_DENIED
  await assertFails(
    setDoc(doc(userA.firestore(), 'users', 'userA', 'notes', 'a'.repeat(1024)), {
      ownerId: 'userA',
      title: 'Long ID',
      content: 'Poisoned ID',
      category: 'General',
      pinned: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // 11. Value Poisoning / Oversized String & Unbounded Array -> PERMISSION_DENIED
  await assertFails(
    updateDoc(doc(userA.firestore(), 'users', 'userA', 'notes', 'note1'), {
      content: 'x'.repeat(10000),
      tags: Array.from({ length: 15 }, (_, i) => `tag-${i}`),
      updatedAt: serverTimestamp(),
    })
  );

  // 12. Terminal State Violation -> PERMISSION_DENIED
  await assertFails(
    updateDoc(doc(userA.firestore(), 'users', 'userA', 'meetings', 'archivedMeet'), {
      status: 'active',
      updatedAt: serverTimestamp(),
    })
  );

  // Sanity check valid owner list succeeds
  await assertSucceeds(getDocs(collection(userA.firestore(), 'users', 'userA', 'notes')));

  await testEnv.cleanup();
}

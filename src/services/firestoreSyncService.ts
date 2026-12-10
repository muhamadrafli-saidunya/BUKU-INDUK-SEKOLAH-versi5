import { doc, setDoc, writeBatch } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { Student, SchoolProfile, ActivityLog } from '../types';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function stripLargeDataUri(val?: string): string | undefined {
  if (!val) return val;
  if (val.startsWith('data:') && val.length > 100000) {
    return '';
  }
  return val;
}

function sanitizeForFirestore<T>(obj: T): T {
  return JSON.parse(
    JSON.stringify(obj, (_key, value) => (value === undefined ? null : value))
  ) as T;
}

export async function syncAppDataToFirestore(params: {
  students: Student[];
  schoolProfile: SchoolProfile;
  activityLogs: ActivityLog[];
}): Promise<{ synced: boolean; reason?: string; count?: number }> {
  if (!auth.currentUser) {
    return { synced: false, reason: 'not_authenticated' };
  }

  const { students, schoolProfile, activityLogs } = params;

  // 1. Sync School Profile
  const schoolProfilePath = 'schoolProfile/main';
  try {
    const cleanProfile = sanitizeForFirestore({
      ...schoolProfile,
      kepalaSekolah: schoolProfile.namaKepalaSekolah || '',
      logoUrl: stripLargeDataUri(schoolProfile.logoUrl),
      logoKiriUrl: stripLargeDataUri(schoolProfile.logoKiriUrl),
      logoKananUrl: stripLargeDataUri(schoolProfile.logoKananUrl),
      stempelUrl: stripLargeDataUri(schoolProfile.stempelUrl),
      updatedAt: new Date().toISOString(),
    });
    await setDoc(doc(db, 'schoolProfile', 'main'), cleanProfile, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, schoolProfilePath);
  }

  // 2. Sync Students in safe Firestore batches (<= 400 per batch)
  const chunkSize = 400;
  for (let i = 0; i < students.length; i += chunkSize) {
    const chunk = students.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    chunk.forEach((student) => {
      if (!student.id) return;
      const cleanStudent = sanitizeForFirestore({
        ...student,
        nis: student.noInduk || '',
        kelas: student.kelasSekarang || '',
        statusSiswa: student.status || 'Aktif',
        fotoUrl: stripLargeDataUri(student.fotoUrl),
        mutasi: student.mutasi
          ? {
              ...student.mutasi,
              fotoIjazah: stripLargeDataUri(student.mutasi.fotoIjazah),
            }
          : null,
        sttb: student.sttb
          ? {
              ...student.sttb,
              fotoIjazah: stripLargeDataUri(student.sttb.fotoIjazah),
            }
          : null,
      });
      batch.set(doc(db, 'students', student.id), cleanStudent, { merge: true });
    });

    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'students');
    }
  }

  // 3. Sync recent Activity Logs
  const recentLogs = activityLogs.slice(0, 50);
  if (recentLogs.length > 0) {
    const logBatch = writeBatch(db);
    recentLogs.forEach((log) => {
      if (!log.id) return;
      logBatch.set(doc(db, 'activityLogs', log.id), sanitizeForFirestore(log), {
        merge: true,
      });
    });
    try {
      await logBatch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'activityLogs');
    }
  }

  return { synced: true, count: students.length };
}

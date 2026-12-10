import { Student, AdminUser } from '../types';

const DB_NAME = 'buku_induk_storage_v1';
const DB_STORE_NAME = 'keyval';
const DB_VERSION = 1;

let dbPromise: Promise<IDBDatabase | null> | null = null;

/**
 * Open or get singleton IndexedDB instance safely
 */
export function getIDBDatabase(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !window.indexedDB) {
    return Promise.resolve(null);
  }

  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(DB_STORE_NAME)) {
          db.createObjectStore(DB_STORE_NAME);
        }
      };

      request.onsuccess = () => {
        resolve(request.result);
      };

      request.onerror = (e) => {
        console.warn('[storageHelper] IndexedDB open error:', e);
        resolve(null);
      };

      request.onblocked = () => {
        console.warn('[storageHelper] IndexedDB open blocked');
        resolve(null);
      };
    } catch (err) {
      console.warn('[storageHelper] IndexedDB not available:', err);
      resolve(null);
    }
  });

  return dbPromise;
}

/**
 * Put value into IndexedDB asynchronously
 */
export async function idbSet<T = any>(key: string, value: T): Promise<boolean> {
  try {
    const db = await getIDBDatabase();
    if (!db) return false;

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(DB_STORE_NAME, 'readwrite');
        const store = tx.objectStore(DB_STORE_NAME);
        const req = store.put(value, key);

        req.onsuccess = () => resolve(true);
        req.onerror = () => resolve(false);
      } catch (err) {
        console.warn(`[storageHelper] idbSet failed for ${key}:`, err);
        resolve(false);
      }
    });
  } catch {
    return false;
  }
}

/**
 * Get value from IndexedDB asynchronously
 */
export async function idbGet<T = any>(key: string): Promise<T | null> {
  try {
    const db = await getIDBDatabase();
    if (!db) return null;

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(DB_STORE_NAME, 'readonly');
        const store = tx.objectStore(DB_STORE_NAME);
        const req = store.get(key);

        req.onsuccess = () => {
          resolve(req.result !== undefined ? (req.result as T) : null);
        };
        req.onerror = () => resolve(null);
      } catch (err) {
        console.warn(`[storageHelper] idbGet failed for ${key}:`, err);
        resolve(null);
      }
    });
  } catch {
    return null;
  }
}

/**
 * Delete key from IndexedDB
 */
export async function idbDelete(key: string): Promise<boolean> {
  try {
    const db = await getIDBDatabase();
    if (!db) return false;

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(DB_STORE_NAME, 'readwrite');
        const store = tx.objectStore(DB_STORE_NAME);
        const req = store.delete(key);
        req.onsuccess = () => resolve(true);
        req.onerror = () => resolve(false);
      } catch {
        resolve(false);
      }
    });
  } catch {
    return false;
  }
}

/**
 * Remove stale or volatile localStorage entries when space is tight
 */
export function cleanupVolatileStorage(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (
        k && 
        (
          k.startsWith('buku_induk_draft_') || 
          k.startsWith('buku_induk_temp_') ||
          k.includes('draft') ||
          k.includes('temp') ||
          k.includes('backup_cache') ||
          k.includes('foto_preview')
        )
      ) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => {
      try {
        localStorage.removeItem(k);
      } catch {}
    });

    // Trim activity logs in localStorage if they exceed 30KB
    const rawLogs = localStorage.getItem('buku_induk_logs_v1');
    if (rawLogs && rawLogs.length > 30000) {
      try {
        const parsed = JSON.parse(rawLogs);
        if (Array.isArray(parsed)) {
          localStorage.setItem('buku_induk_logs_v1', JSON.stringify(parsed.slice(0, 15)));
        }
      } catch {}
    }
  } catch (err) {
    console.warn('[storageHelper] cleanupVolatileStorage error:', err);
  }
}

/**
 * Proactively repair and free localStorage quota without losing student/PTK records or locked IndexedDB photos:
 * 1. Cleans volatile draft/temp keys.
 * 2. Compacts existing 'buku_induk_students_v1' and 'buku_induk_admin_users_v1' in localStorage ONLY
 *    (NEVER overwrites IndexedDB, because IndexedDB + dedicated photo keys hold the locked full-res photos!).
 * 3. Compacts activity logs.
 */
export function repairStorageQuota(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    cleanupVolatileStorage();

    // 1. Compact student cache in localStorage ONLY (never touch IndexedDB here!)
    const savedStudents = localStorage.getItem('buku_induk_students_v1');
    if (savedStudents) {
      try {
        const parsed = JSON.parse(savedStudents);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const ultraLean = createLeanStudentsForLocalStorage(parsed, true);
          localStorage.setItem('buku_induk_students_v1', JSON.stringify(ultraLean));
        }
      } catch (err) {
        console.warn('[storageHelper] Error compressing student cache during quota repair:', err);
      }
    }

    // 2. Compact teacher cache in localStorage ONLY (never touch IndexedDB here!)
    const savedTeachers = localStorage.getItem('buku_induk_admin_users_v1');
    if (savedTeachers) {
      try {
        const parsedT = JSON.parse(savedTeachers);
        if (Array.isArray(parsedT) && parsedT.length > 0) {
          const ultraLeanT = createLeanTeachersForLocalStorage(parsedT, true);
          localStorage.setItem('buku_induk_admin_users_v1', JSON.stringify(ultraLeanT));
        }
      } catch (err) {
        console.warn('[storageHelper] Error compressing teacher cache during quota repair:', err);
      }
    }

    // 3. Compact current user cache in localStorage if it contains heavy base64 photo
    const savedCurrentUser = localStorage.getItem('buku_induk_current_user_v1');
    if (savedCurrentUser && savedCurrentUser.length > 10000) {
      try {
        const parsedUser = JSON.parse(savedCurrentUser);
        if (parsedUser && parsedUser.fotoUrl && parsedUser.fotoUrl.startsWith('data:')) {
          const leanUser = { ...parsedUser, fotoUrl: '' };
          localStorage.setItem('buku_induk_current_user_v1', JSON.stringify(leanUser));
        }
      } catch {}
    }

    // 4. Compact activity logs in localStorage
    const savedLogs = localStorage.getItem('buku_induk_logs_v1');
    if (savedLogs) {
      try {
        const parsedLogs = JSON.parse(savedLogs);
        if (Array.isArray(parsedLogs) && parsedLogs.length > 10) {
          localStorage.setItem('buku_induk_logs_v1', JSON.stringify(parsedLogs.slice(0, 10)));
        }
      } catch {}
    }
  } catch (err) {
    console.warn('[storageHelper] repairStorageQuota encountered error:', err);
  }
}

/**
 * Safely get from localStorage with fallback
 */
export function safeLocalStorageGet<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined' || !window.localStorage) return fallback;
  try {
    const saved = localStorage.getItem(key);
    if (!saved) return fallback;
    return JSON.parse(saved) as T;
  } catch {
    return fallback;
  }
}

/**
 * Safely set localStorage with quota fallback, auto-cleanup, and zero crashes.
 * Never throws an uncaught QuotaExceededError!
 */
export function safeLocalStorageSet(key: string, value: string): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (err: any) {
    const isQuota =
      err?.name === 'QuotaExceededError' ||
      err?.code === 22 ||
      err?.code === 1014 ||
      (typeof err?.message === 'string' && err.message.toLowerCase().includes('quota'));

    if (isQuota) {
      console.warn(`[storageHelper] Quota exceeded when saving "${key}". Cleaning volatile items & retrying...`);
      cleanupVolatileStorage();

      try {
        localStorage.setItem(key, value);
        return true;
      } catch (retryErr) {
        console.warn(`[storageHelper] localStorage still exceeded quota after cleanup for "${key}". Engaging deep repair.`);
        try {
          repairStorageQuota();
          localStorage.setItem(key, value);
          return true;
        } catch (deepErr) {
          console.warn(`[storageHelper] Unable to save "${key}" into localStorage even after deep repair. Stored in memory/IndexedDB only.`);
          return false;
        }
      }
    }
    console.warn(`[storageHelper] localStorage.setItem failed for "${key}":`, err);
    return false;
  }
}

/**
 * Safely remove from localStorage
 */
export function safeLocalStorageRemove(key: string): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    localStorage.removeItem(key);
  } catch {}
}

// Track explicitly removed photos so intentional deletion is respected while accidental blanking is blocked
const removedStudentPhotoIds = new Set<string>();
const removedTeacherPhotoIds = new Set<string>();

/**
 * Save single student photo directly to dedicated locked IndexedDB store
 */
export async function saveStudentPhotoToIdb(studentId: string, photoDataUrl: string): Promise<void> {
  if (!studentId || !photoDataUrl) return;
  removedStudentPhotoIds.delete(studentId);
  try {
    await idbSet(`student_photo_${studentId}`, photoDataUrl);
  } catch (err) {
    console.warn('[storageHelper] Failed to save student photo to IDB:', err);
  }
}

/**
 * Get single student photo directly from dedicated locked IndexedDB store
 */
export async function getStudentPhotoFromIdb(studentId: string): Promise<string | null> {
  if (!studentId) return null;
  try {
    return await idbGet<string>(`student_photo_${studentId}`);
  } catch {
    return null;
  }
}

/**
 * Explicitly remove locked student photo from IndexedDB when user deletes the photo
 */
export async function removeStudentPhotoFromIdb(studentId: string): Promise<void> {
  if (!studentId) return;
  removedStudentPhotoIds.add(studentId);
  try {
    await idbDelete(`student_photo_${studentId}`);
    const existing = await idbGet<Student[]>('students');
    if (existing && Array.isArray(existing)) {
      const updated = existing.map(s => (s.id === studentId ? { ...s, fotoUrl: '' } : s));
      await idbSet('students', updated);
    }
  } catch (err) {
    console.warn('[storageHelper] Failed to remove student photo from IDB:', err);
  }
}

/**
 * Strip heavy base64 images from student records ONLY when localStorage quota is tight,
 * while IndexedDB + dedicated photo keys retain 100% full-resolution scans and pasfoto.
 */
export function createLeanStudentsForLocalStorage(students: Student[], ultraMode = false): Student[] {
  return students.map((s) => {
    let lean = { ...s };

    // Keep compact pasfoto (<= 150KB) unless ultraMode is needed due to quota limits
    if (lean.fotoUrl && lean.fotoUrl.startsWith('data:')) {
      if (ultraMode || lean.fotoUrl.length > 150000) {
        lean = {
          ...lean,
          fotoUrl: '',
        };
      }
    }

    // Strip large base64 mutasi scans
    if (lean.mutasi?.fotoIjazah && lean.mutasi.fotoIjazah.startsWith('data:')) {
      if (ultraMode || lean.mutasi.fotoIjazah.length > 30000) {
        lean = {
          ...lean,
          mutasi: {
            ...lean.mutasi,
            fotoIjazah: '[IDB_STORED]',
          },
        };
      }
    }

    // Strip large base64 sttb / ijazah scans
    if (lean.sttb?.fotoIjazah && lean.sttb.fotoIjazah.startsWith('data:')) {
      if (ultraMode || lean.sttb.fotoIjazah.length > 30000) {
        lean = {
          ...lean,
          sttb: {
            ...lean.sttb,
            fotoIjazah: '[IDB_STORED]',
          },
        };
      }
    }

    return lean;
  });
}

/**
 * Save students resiliently:
 * 1. Locks every uploaded student photo into dedicated IndexedDB keys (`student_photo_${id}`).
 * 2. Merges with existing IndexedDB photos so empty/unhydrated state NEVER wipes locked photos.
 * 3. Synchronously caches in localStorage (trying full fidelity first, falling back to lean ONLY if quota exceeded).
 */
export async function persistStudentsResiliently(
  storageKey: string,
  students: Student[]
): Promise<void> {
  // 1. Lock every uploaded base64 photo in dedicated IndexedDB vault
  const photoSavePromises: Promise<void>[] = [];
  students.forEach((s) => {
    if (s.id && s.fotoUrl && s.fotoUrl.startsWith('data:')) {
      removedStudentPhotoIds.delete(s.id);
      photoSavePromises.push(idbSet(`student_photo_${s.id}`, s.fotoUrl).then(() => undefined).catch(() => undefined));
    }
  });

  // 2. IndexedDB persistence (unlimited storage, full fidelity, with photo lock protection)
  const idbPromise = idbGet<Student[]>('students').then((existingIdbStudents) => {
    let toSave = students;
    if (existingIdbStudents && Array.isArray(existingIdbStudents)) {
      const existingMap = new Map(existingIdbStudents.map(e => [e.id, e]));
      toSave = students.map(s => {
        const prev = existingMap.get(s.id);
        if (!prev) return s;

        let merged = s;
        // Never overwrite a locked photo with empty string unless explicitly removed
        if (!s.fotoUrl && !removedStudentPhotoIds.has(s.id) && prev.fotoUrl && prev.fotoUrl.startsWith('data:')) {
          merged = { ...merged, fotoUrl: prev.fotoUrl };
        }
        // Preserve full-resolution scans if incoming only has placeholder
        if (s.mutasi?.fotoIjazah === '[IDB_STORED]' && prev.mutasi?.fotoIjazah && prev.mutasi.fotoIjazah !== '[IDB_STORED]') {
          merged = { ...merged, mutasi: { ...s.mutasi, fotoIjazah: prev.mutasi.fotoIjazah } };
        }
        if (s.sttb?.fotoIjazah === '[IDB_STORED]' && prev.sttb?.fotoIjazah && prev.sttb.fotoIjazah !== '[IDB_STORED]') {
          merged = { ...merged, sttb: { ...s.sttb, fotoIjazah: prev.sttb.fotoIjazah } };
        }
        return merged;
      });
    }
    return idbSet('students', toSave);
  }).catch((err) => {
    console.warn('[storageHelper] Failed to persist students to IndexedDB:', err);
    return idbSet('students', students).catch(() => false);
  });

  // 3. LocalStorage persistence (try full JSON first for instant zero-flash load on refresh!)
  try {
    const json = JSON.stringify(students);
    const success = safeLocalStorageSet(storageKey, json);
    if (!success) {
      const lean = createLeanStudentsForLocalStorage(students, false);
      const leanSuccess = safeLocalStorageSet(storageKey, JSON.stringify(lean));
      if (!leanSuccess) {
        const ultraLean = createLeanStudentsForLocalStorage(students, true);
        safeLocalStorageSet(storageKey, JSON.stringify(ultraLean));
      }
    }
  } catch (err) {
    console.warn('[storageHelper] Failed to serialize students for localStorage:', err);
    try {
      const ultraLean = createLeanStudentsForLocalStorage(students, true);
      safeLocalStorageSet(storageKey, JSON.stringify(ultraLean));
    } catch {}
  }

  await Promise.all([...photoSavePromises, idbPromise]);
}

/**
 * Save single teacher photo directly to dedicated locked IndexedDB store
 */
export async function saveTeacherPhotoToIdb(teacherId: string, photoDataUrl: string): Promise<void> {
  if (!teacherId || !photoDataUrl) return;
  removedTeacherPhotoIds.delete(teacherId);
  try {
    await idbSet(`gtk_photo_${teacherId}`, photoDataUrl);
  } catch (err) {
    console.warn('[storageHelper] Failed to save teacher photo to IDB:', err);
  }
}

/**
 * Get single teacher photo directly from dedicated locked IndexedDB store
 */
export async function getTeacherPhotoFromIdb(teacherId: string): Promise<string | null> {
  if (!teacherId) return null;
  try {
    return await idbGet<string>(`gtk_photo_${teacherId}`);
  } catch {
    return null;
  }
}

/**
 * Explicitly remove locked teacher photo from IndexedDB when user deletes the photo
 */
export async function removeTeacherPhotoFromIdb(teacherId: string): Promise<void> {
  if (!teacherId) return;
  removedTeacherPhotoIds.add(teacherId);
  try {
    await idbDelete(`gtk_photo_${teacherId}`);
    const existing = await idbGet<AdminUser[]>('admin_users');
    if (existing && Array.isArray(existing)) {
      const updated = existing.map(t => (t.id === teacherId ? { ...t, fotoUrl: '' } : t));
      await idbSet('admin_users', updated);
    }
  } catch (err) {
    console.warn('[storageHelper] Failed to remove teacher photo from IDB:', err);
  }
}

/**
 * Strip heavy base64 profile pictures from teacher/staff records ONLY as extreme fallback for localStorage quota,
 * while IndexedDB retains 100% full-resolution photos without quota limits.
 */
export function createLeanTeachersForLocalStorage(teachers: AdminUser[], ultraMode = false): AdminUser[] {
  return teachers.map((t) => {
    let lean = { ...t };
    if (lean.fotoUrl && lean.fotoUrl.startsWith('data:')) {
      if (ultraMode || lean.fotoUrl.length > 200000) {
        lean = {
          ...lean,
          fotoUrl: '',
        };
      }
    }
    return lean;
  });
}

/**
 * Save teachers & staff resiliently:
 * 1. Persists individual photos in dedicated IndexedDB keys (`gtk_photo_${id}`) so they can NEVER be lost or overwritten.
 * 2. Asynchronously saves full list into IndexedDB ('admin_users') with photo lock protection.
 * 3. Synchronously saves into localStorage for instant boot (keeping photos unless quota is strictly exceeded).
 */
export async function persistTeachersResiliently(
  storageKey: string,
  teachers: AdminUser[]
): Promise<void> {
  // 1. Dedicated photo backup in IndexedDB for each teacher with a photo
  const photoSavePromises: Promise<void>[] = [];
  teachers.forEach((t) => {
    if (t.id && t.fotoUrl && t.fotoUrl.startsWith('data:')) {
      removedTeacherPhotoIds.delete(t.id);
      photoSavePromises.push(idbSet(`gtk_photo_${t.id}`, t.fotoUrl).then(() => undefined).catch(() => undefined));
    }
  });

  // 2. IndexedDB persistence (unlimited storage, full fidelity)
  // Merge with existing IDB photos if incoming teacher has empty photo (unless explicitly removed)
  const idbPromise = idbGet<AdminUser[]>('admin_users').then((existingIdbTeachers) => {
    let toSave = teachers;
    if (existingIdbTeachers && Array.isArray(existingIdbTeachers)) {
      const existingMap = new Map(existingIdbTeachers.map(e => [e.id, e]));
      toSave = teachers.map(t => {
        if (!t.fotoUrl && !removedTeacherPhotoIds.has(t.id) && existingMap.has(t.id)) {
          const prev = existingMap.get(t.id);
          if (prev?.fotoUrl && prev.fotoUrl.startsWith('data:')) {
            return { ...t, fotoUrl: prev.fotoUrl };
          }
        }
        return t;
      });
    }
    return idbSet('admin_users', toSave);
  }).catch((err) => {
    console.warn('[storageHelper] Failed to persist teachers to IndexedDB:', err);
    return idbSet('admin_users', teachers).catch(() => false);
  });

  // 3. LocalStorage persistence
  try {
    const fullJson = JSON.stringify(teachers);
    const success = safeLocalStorageSet(storageKey, fullJson);
    if (!success) {
      console.warn('[storageHelper] LocalStorage full for teachers, attempting lean compression...');
      const lean = createLeanTeachersForLocalStorage(teachers, false);
      const leanSuccess = safeLocalStorageSet(storageKey, JSON.stringify(lean));
      if (!leanSuccess) {
        const ultraLean = createLeanTeachersForLocalStorage(teachers, true);
        safeLocalStorageSet(storageKey, JSON.stringify(ultraLean));
      }
    }
  } catch (err) {
    console.warn('[storageHelper] Failed to serialize teachers for localStorage:', err);
    try {
      const ultraLean = createLeanTeachersForLocalStorage(teachers, true);
      safeLocalStorageSet(storageKey, JSON.stringify(ultraLean));
    } catch {}
  }

  await Promise.all([...photoSavePromises, idbPromise]);
}


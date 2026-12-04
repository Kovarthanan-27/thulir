import { openDB, type IDBPDatabase } from 'idb';
import type { ClassBundle, ClassRoom } from '@shared/types';

export interface OutboxItem {
  id?: number;
  type: 'createSession' | 'saveResponse' | 'finishSession';
  classId: string;
  payload: Record<string, unknown>;
  createdAt: number;
}

interface ThulirDbSchema {
  classBundles: {
    key: string;
    value: ClassBundle;
  };
  classLists: {
    key: string;
    value: { key: string; classes: ClassRoom[]; updatedAt: number };
  };
  syncOutbox: {
    key: number;
    value: OutboxItem;
  };
  demoStore: {
    key: string;
    value: { key: string; classes: ClassBundle[]; updatedAt: number };
  };
}

let dbPromise: Promise<IDBPDatabase<ThulirDbSchema>> | null = null;

function getDb() {
  if (!dbPromise) {
    dbPromise = openDB<ThulirDbSchema>('thulir-offline-v1', 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('classBundles')) {
          db.createObjectStore('classBundles', { keyPath: 'classroom.id' });
        }
        if (!db.objectStoreNames.contains('classLists')) {
          db.createObjectStore('classLists', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('syncOutbox')) {
          db.createObjectStore('syncOutbox', { keyPath: 'id', autoIncrement: true });
        }
        if (!db.objectStoreNames.contains('demoStore')) {
          db.createObjectStore('demoStore', { keyPath: 'key' });
        }
      },
    });
  }
  return dbPromise;
}

export async function cacheClassList(teacherId: string, classes: ClassRoom[]): Promise<void> {
  const db = await getDb();
  await db.put('classLists', { key: teacherId, classes, updatedAt: Date.now() });
}

export async function getCachedClassList(teacherId: string): Promise<ClassRoom[] | null> {
  const db = await getDb();
  const row = await db.get('classLists', teacherId);
  return row ? row.classes : null;
}

export async function cacheClassBundle(bundle: ClassBundle): Promise<void> {
  const db = await getDb();
  await db.put('classBundles', bundle);
}

export async function getCachedClassBundle(classId: string): Promise<ClassBundle | null> {
  const db = await getDb();
  return (await db.get('classBundles', classId)) ?? null;
}

export async function removeCachedClassBundle(classId: string): Promise<void> {
  const db = await getDb();
  await db.delete('classBundles', classId);
}

export async function enqueueOutbox(item: Omit<OutboxItem, 'id'>): Promise<void> {
  const db = await getDb();
  await db.add('syncOutbox', item);
}

export async function listOutbox(): Promise<OutboxItem[]> {
  const db = await getDb();
  return db.getAll('syncOutbox');
}

export async function clearOutboxIds(ids: number[]): Promise<void> {
  if (!ids.length) return;
  const db = await getDb();
  const tx = db.transaction('syncOutbox', 'readwrite');
  for (const id of ids) {
    await tx.store.delete(id);
  }
  await tx.done;
}

export async function getOutboxCount(): Promise<number> {
  const db = await getDb();
  return db.count('syncOutbox');
}

export async function loadDemoBundles(): Promise<ClassBundle[] | null> {
  const db = await getDb();
  const row = await db.get('demoStore', 'main');
  return row ? row.classes : null;
}

export async function saveDemoBundles(classes: ClassBundle[]): Promise<void> {
  const db = await getDb();
  await db.put('demoStore', { key: 'main', classes, updatedAt: Date.now() });
}

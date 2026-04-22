import { UserState } from "./types";

const store = new Map<number, UserState>();

const uniqueUsers = new Set<number>();

export function getUser(userId: number): UserState | undefined {
  return store.get(userId);
}

export function setUser(userId: number, group: string, date: Date): void {
  store.set(userId, { group, currentDate: new Date(date) });

  uniqueUsers.add(userId);
}

export function updateDate(userId: number, date: Date): void {
  const state = store.get(userId);

  if (state) {
    state.currentDate = new Date(date);
  }
}

export function deleteUser(userId: number): void {
  store.delete(userId);
}

export function getStats(): { total: number } {
  return { total: uniqueUsers.size };
}

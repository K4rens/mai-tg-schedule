import { UserState } from "./types.ts";

// Map: userId → состояние
const store = new Map<number, UserState>();

/** Возвращает состояние пользователя или undefined */
export function getUser(userId: number): UserState | undefined {
  return store.get(userId);
}

/** Сохраняет группу и дату для пользователя */
export function setUser(userId: number, group: string, date: Date): void {
  store.set(userId, { group, currentDate: new Date(date) });
}

/** Обновляет только текущую дату навигации */
export function updateDate(userId: number, date: Date): void {
  const state = store.get(userId);
  if (state) {
    state.currentDate = new Date(date);
  }
}

/** Удаляет состояние пользователя */
export function deleteUser(userId: number): void {
  store.delete(userId);
}

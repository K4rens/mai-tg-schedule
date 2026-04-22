import { UserState } from "./types";

const store = new Map<number, UserState>();
const uniqueUsers = new Set<number>();

// Новая статистика: userId -> { username, firstName, count }
interface UserStats {
  username: string;
  firstName: string;
  count: number;
}
const userStats = new Map<number, UserStats>();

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

// --- Новая статистика взаимодействий ---

/**
 * Увеличивает счётчик действий пользователя.
 * @param userId - Telegram ID
 * @param username - @username или undefined
 * @param firstName - имя пользователя
 */
export function incrementUserStats(
  userId: number,
  username?: string,
  firstName?: string,
): void {
  const existing = userStats.get(userId);
  const safeUsername = username && username.trim() !== "" ? username : "";
  const safeFirstName =
    firstName && firstName.trim() !== "" ? firstName : "Пользователь";

  if (existing) {
    existing.count += 1;
    // Обновляем username/имя на случай, если они изменились
    if (safeUsername) existing.username = safeUsername;
    if (safeFirstName) existing.firstName = safeFirstName;
  } else {
    userStats.set(userId, {
      username: safeUsername,
      firstName: safeFirstName,
      count: 1,
    });
  }
}

/**
 * Возвращает массив записей статистики, отсортированный по убыванию count.
 */
export function getStatsList(): Array<{
  userId: number;
  username: string;
  firstName: string;
  count: number;
}> {
  const list = Array.from(userStats.entries()).map(([userId, stats]) => ({
    userId,
    username: stats.username,
    firstName: stats.firstName,
    count: stats.count,
  }));
  list.sort((a, b) => b.count - a.count);
  return list;
}

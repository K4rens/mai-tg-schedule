import { UserState } from "./types";

// Расширяем стандартный стейт для хранения ника и счетчика
interface ExtendedState extends UserState {
  username: string;
  interactions: number;
}

const store = new Map<number, ExtendedState>();

/**
 * Регистрирует любое действие: команду, текст или кнопку.
 * Если пользователя нет — создает запись, если есть — увеличивает счетчик.
 */
export function trackInteraction(userId: number, username?: string): void {
  const state = store.get(userId);
  const name = username ? `@${username}` : `ID: ${userId}`;

  if (state) {
    state.interactions += 1;
    state.currentDate = new Date();
    if (username) state.username = name;
  } else {
    store.set(userId, {
      username: name,
      currentDate: new Date(),
      interactions: 1,
      group: "", // Пока группа не введена
    });
  }
}

export function getUser(userId: number): ExtendedState | undefined {
  return store.get(userId);
}

/**
 * Сохраняет группу, сохраняя при этом накопленный счетчик кликов
 */
export function setUser(
  userId: number,
  group: string,
  date: Date,
  username?: string,
): void {
  const state = store.get(userId);
  const name = username ? `@${username}` : state?.username || `ID: ${userId}`;
  const currentInteractions = state ? state.interactions + 1 : 1;

  store.set(userId, {
    group,
    currentDate: new Date(date),
    username: name,
    interactions: currentInteractions,
  });
}

export function updateDate(userId: number, date: Date): void {
  const state = store.get(userId);
  if (state) {
    state.currentDate = new Date(date);
    state.interactions += 1;
  }
}

export function getAdminStats() {
  const users: { name: string; count: number }[] = [];
  store.forEach((state) => {
    users.push({ name: state.username, count: state.interactions });
  });
  // Сортировка: самые активные в начале списка
  return users.sort((a, b) => b.count - a.count);
}

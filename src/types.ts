/** Одна пара в расписании */
export interface Lesson {
  subject: string; // Название предмета
  teacher: string; // Преподаватель
  time: string; // Время пары, напр. "09:00–10:30"
  type: string; // Тип: ЛК / ПЗ / ЛР
  room: string; // Аудитория
}

/** Состояние одного пользователя в памяти */
export interface UserState {
  group: string; // Код группы, напр. "М3О-318Бк-21"
  currentDate: Date; // Текущая дата навигации
}

// ======================================================
// api.ts — получение расписания с сайта МАИ
// ======================================================

import axios from "axios";
import * as cheerio from "cheerio";
import { Lesson } from "./types.ts";

// Базовый URL расписания МАИ
// Реальный запрос выглядит так:
//   https://mai.ru/education/studies/schedule/index.php?group=М3О-318Бк-21&week=2024-09-02
// Параметр week — понедельник нужной недели в формате YYYY-MM-DD
const BASE_URL = "https://mai.ru/education/studies/schedule/index.php";

// -------------------------------------------------------
// Главная экспортируемая функция
// -------------------------------------------------------

/**
 * Возвращает расписание для группы на конкретный день.
 * @param group  Код группы, напр. "М3О-318Бк-21"
 * @param date   Дата, на которую нужно расписание
 */
export async function getSchedule(
  group: string,
  date: Date,
): Promise<Lesson[]> {
  const useMock = process.env.USE_MOCK === "true";

  if (useMock) {
    return getMockSchedule(group, date);
  }

  return fetchScheduleFromSite(group, date);
}

// -------------------------------------------------------
// Реальный парсинг сайта МАИ
// -------------------------------------------------------

async function fetchScheduleFromSite(
  group: string,
  date: Date,
): Promise<Lesson[]> {
  // Вычисляем понедельник недели для запроса
  const monday = getMondayOfWeek(date);
  const weekParam = formatDateForApi(monday);

  // === ТОЧКА ВСТАВКИ РЕАЛЬНОГО ПАРСИНГА ===
  // Если сайт начнёт требовать cookies или другой механизм — добавь их здесь
  const response = await axios.get(BASE_URL, {
    params: {
      group: group,
      week: weekParam,
    },
    headers: {
      // Имитируем браузер, чтобы сайт не отклонял запросы
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
        "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      "Accept-Language": "ru-RU,ru;q=0.9",
    },
    timeout: 10_000,
  });

  // Проверяем, найдена ли группа (сайт возвращает 200 даже при ошибке)
  if (
    response.data.includes("Группа не найдена") ||
    response.data.includes("not found")
  ) {
    throw new Error("GROUP_NOT_FOUND");
  }

  return parseScheduleHtml(response.data, date);
}

/**
 * Парсит HTML-страницу расписания МАИ и возвращает пары на нужный день.
 *
 * === КАК РАБОТАЕТ СТРАНИЦА ===
 * Сайт mai.ru отдаёт недельное расписание в виде таблицы.
 * Каждый день — отдельный блок <div class="sc-container"> или похожий.
 * Внутри блока — строки с парами.
 *
 * === ВАЖНО ===
 * Структура HTML на mai.ru периодически меняется.
 * Если парсинг перестал работать — открой страницу в браузере,
 * посмотри DevTools и обнови селекторы ниже.
 */
function parseScheduleHtml(html: string, targetDate: Date): Lesson[] {
  const $ = cheerio.load(html);
  const lessons: Lesson[] = [];

  // Форматируем дату для поиска нужного дня в HTML
  // Сайт МАИ использует формат "Понедельник, 2 сентября"
  const dayNames = [
    "Воскресенье",
    "Понедельник",
    "Вторник",
    "Среда",
    "Четверг",
    "Пятница",
    "Суббота",
  ];
  const targetDayName = dayNames[targetDate.getDay()];

  // === ТОЧКА НАСТРОЙКИ СЕЛЕКТОРОВ ===
  // Найди блок нужного дня. Проверь селектор в DevTools!
  let targetDayBlock: cheerio.Cheerio<cheerio.Element> | null = null;

  // Перебираем блоки дней — ищем тот, чей заголовок совпадает с нужным днём
  $(".sc-table-col").each((_, el) => {
    const headerText = $(el).find(".sc-day-header, .sc-title").text();
    if (headerText.includes(targetDayName)) {
      targetDayBlock = $(el) as unknown as cheerio.Cheerio<cheerio.Element>;
    }
  });

  if (!targetDayBlock) {
    // День не найден в расписании — выходной или данных нет
    return [];
  }

  // === ТОЧКА НАСТРОЙКИ: парсинг пар ===
  // Каждая пара — строка внутри блока дня
  (targetDayBlock as cheerio.Cheerio<cheerio.Element>)
    .find(".sc-table-row, .sc-lesson")
    .each((_, row) => {
      const $row = $(row);

      // === АДАПТИРУЙ ЭТИ СЕЛЕКТОРЫ под реальный HTML МАИ ===
      const time = $row.find(".sc-item-time").text().trim();
      const subject = $row.find(".sc-item-title").text().trim();
      const teacher = $row.find(".sc-item-teacher").text().trim();
      const type = $row.find(".sc-item-type").text().trim(); // ЛК / ПЗ / ЛР
      const room = $row.find(".sc-item-place").text().trim();

      // Пропускаем пустые строки
      if (!subject) return;

      lessons.push({ subject, teacher, time, type, room });
    });

  return lessons;
}

// -------------------------------------------------------
// Mock-данные для разработки без доступа к сайту
// -------------------------------------------------------

/**
 * Возвращает тестовые данные.
 * Замените реальным парсером когда будете готовы.
 */
function getMockSchedule(group: string, date: Date): Lesson[] {
  // Выходные — пар нет
  const day = date.getDay();
  if (day === 0 || day === 6) return [];

  // Несуществующие группы
  const validPrefixes = ["М", "Б", "А", "С"];
  if (!validPrefixes.some((p) => group.startsWith(p))) {
    throw new Error("GROUP_NOT_FOUND");
  }

  // Тестовое расписание
  const mockLessons: Lesson[] = [
    {
      subject: "Математический анализ",
      teacher: "Иванов И.И.",
      time: "09:00–10:30",
      type: "ЛК",
      room: "А-101",
    },
    {
      subject: "Физика",
      teacher: "Петрова А.С.",
      time: "10:45–12:15",
      type: "ПЗ",
      room: "Б-204",
    },
    {
      subject: "Теормех",
      teacher: "Сидоров В.В.",
      time: "13:00–14:30",
      type: "ЛР",
      room: "В-312",
    },
  ];

  // В пятницу — одна пара для разнообразия
  if (day === 5) return mockLessons.slice(0, 1);

  return mockLessons;
}

// -------------------------------------------------------
// Вспомогательные утилиты
// -------------------------------------------------------

/** Возвращает дату понедельника для недели, содержащей date */
function getMondayOfWeek(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  // getDay(): 0=вс, 1=пн ... 6=сб
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

/** Форматирует дату в YYYY-MM-DD для параметра week */
function formatDateForApi(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

import axios from 'axios';
import * as cheerio from 'cheerio';
import { Lesson } from './types';
import nodeFetch from "node-fetch";

const BASE_URL = 'https://mai.ru/education/studies/schedule/index.php';

export async function getSchedule(group: string, date: Date): Promise<Lesson[]> {
  const useMock = process.env.USE_MOCK === 'true';
  if (useMock) return getMockSchedule(group, date);
  return fetchScheduleFromSite(group, date);
}


async function fetchScheduleFromSite(
  group: string,
  date: Date,
): Promise<Lesson[]> {
  const encoded = encodeURIComponent(group);
  const url = `https://mai.ru/education/studies/schedule/index.php?group=${encoded}&week=`;

  console.log("Запрос:", url);

  const response = await nodeFetch(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "ru-RU,ru;q=0.9",
      Referer: "https://mai.ru/education/studies/schedule/groups.php",
      Cookie: `schedule-st-group=${encoded}; schedule-group-cache=2.3; PHPSESSID=9SMGHIeClBYgcRdPWuMKVtkJfVwY9GIc; cookie_message=1`,
    },
    redirect: "manual", // не следуем редиректам автоматически
  });

  console.log("Status:", response.status);
  console.log("Location:", response.headers.get("location"));

  // Если редирект — следуем вручную с сохранением cookie
  if (response.status === 302 || response.status === 301) {
    const location = response.headers.get("location") || "";
    const redirectUrl = location.startsWith("http")
      ? location
      : `https://mai.ru${location}`;

    console.log("Следуем редиректу:", redirectUrl);
    
    const response2 = await nodeFetch(redirectUrl, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36",
        Accept:
          "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "ru-RU,ru;q=0.9",
        Referer: "https://mai.ru/education/studies/schedule/groups.php",
        Cookie: `schedule-st-group=${encoded}; schedule-group-cache=2.3; PHPSESSID=9SMGHIeClBYgcRdPWuMKVtkJfVwY9GIc; cookie_message=1`,
      },
    });

    const html = await response2.text();
    console.log("step-item:", html.includes("step-item"));
    console.log("Title:", html.match(/<title>(.*?)<\/title>/)?.[1]);

    if (!html.includes("step-item")) throw new Error("GROUP_NOT_FOUND");
    return parseScheduleHtml(html, date);
  }

  const html = await response.text();
  console.log("step-item:", html.includes("step-item"));

  if (!html.includes("step-item")) throw new Error("GROUP_NOT_FOUND");
  return parseScheduleHtml(html, date);
}

function parseScheduleHtml(html: string, targetDate: Date): Lesson[] {
  const $ = cheerio.load(html);
  const lessons: Lesson[] = [];

  // Сопоставление русских сокращений дней с getDay()
  const DAY_MAP: Record<string, number> = {
    'Пн': 1, 'Вт': 2, 'Ср': 3, 'Чт': 4, 'Пт': 5, 'Сб': 6, 'Вс': 0,
  };

  const targetDay = targetDate.getDay();
  const targetDateNum = targetDate.getDate();
  const targetMonth = targetDate.getMonth() + 1;

  // Структура: <li class="step-item"> — один день
  // Внутри: <span class="step-title"> — заголовок дня: "Сб,&nbsp;18&nbsp;апреля"
  // Пары: <div class="mb-4"> внутри <div class="step-content">

  const MONTH_MAP: Record<string, number> = {
    'января': 1, 'февраля': 2, 'марта': 3, 'апреля': 4,
    'мая': 5, 'июня': 6, 'июля': 7, 'августа': 8,
    'сентября': 9, 'октября': 10, 'ноября': 11, 'декабря': 12,
  };

  $(".step-item").each((_, item) => {
    const titleText = $(item)
      .find(".step-title")
      .text()
      .replace(/\u00A0/g, " ")
      .trim();
    console.log("Найден день:", titleText);
  });
  $('.step-item').each((_, item) => {
    const $item = $(item);
    const titleText = $item.find('.step-title').text().replace(/\u00A0/g, ' ').trim();
    // Формат: "Сб, 18 апреля"
    const match = titleText.match(/^(\S+),\s+(\d+)\s+(\S+)/);
    if (!match) return;

    const [, dayAbbr, dayNumStr, monthStr] = match;
    const dayNum = parseInt(dayNumStr, 10);
    const monthNum = MONTH_MAP[monthStr.toLowerCase()];
    const dayOfWeek = DAY_MAP[dayAbbr];

    // Проверяем что это нужный день
    if (dayNum !== targetDateNum || monthNum !== targetMonth) return;
    if (dayOfWeek !== undefined && dayOfWeek !== targetDay) return;

    // Парсим пары внутри этого блока
    $item.find('.step-content > .mb-4').each((_, lessonEl) => {
      const $lesson = $(lessonEl);

      // Название предмета: <p class="mb-2 fw-semi-bold text-dark">
      const subjectRaw = $lesson.find('p.mb-2').text().trim();
      // Убираем бейдж типа (ЛК/ПЗ/ЛР) из текста предмета
      const subject = subjectRaw.replace(/\s*(ЛК|ПЗ|ЛР)\s*$/, '').trim();

      // Тип занятия из badge data-bs-original-title
      const type = $lesson.find('.badge[data-bs-original-title]').attr('data-bs-original-title')
        || $lesson.find('.badge').text().trim()
        || '';

      // Список items: время, преподаватель, аудитория
      const listItems: string[] = [];
      $lesson.find('.list-inline-item').each((_, li) => {
        const text = $(li).text().trim();
        if (text) listItems.push(text);
      });

      // Первый item — время (содержит "–")
      const time = listItems.find(t => t.includes('–') || t.includes('-')) || '';

      // Преподаватель — ссылка внутри list-inline-item
      const teacher = $lesson.find('.list-inline-item a').first().text().trim() || '';

      // Аудитория — item с иконкой fa-map-marker-alt
      let room = '';
      $lesson.find('.list-inline-item').each((_, li) => {
        const $li = $(li);
        if ($li.find('.fa-map-marker-alt').length > 0) {
          room = $li.text().trim();
        }
      });

      if (!subject) return;

      // Сокращаем тип
      const typeShort: Record<string, string> = {
        'Лекция': 'ЛК',
        'Практическое занятие': 'ПЗ',
        'Лабораторная работа': 'ЛР',
      };

      lessons.push({
        subject,
        teacher,
        time,
        type: typeShort[type] || type,
        room,
      });
    });
  });

  return lessons;
}

function getMockSchedule(group: string, date: Date): Lesson[] {
  const day = date.getDay();
  if (day === 0 || day === 6) return [];

  const validPrefixes = ['М', 'Б', 'А', 'С'];
  if (!validPrefixes.some((p) => group.startsWith(p))) {
    throw new Error('GROUP_NOT_FOUND');
  }

  const mockLessons: Lesson[] = [
    { subject: 'Математический анализ', teacher: 'Иванов И.И.', time: '09:00–10:30', type: 'ЛК', room: 'А-101' },
    { subject: 'Физика', teacher: 'Петрова А.С.', time: '10:45–12:15', type: 'ПЗ', room: 'Б-204' },
    { subject: 'Теормех', teacher: 'Сидоров В.В.', time: '13:00–14:30', type: 'ЛР', room: 'В-312' },
  ];

  if (day === 5) return mockLessons.slice(0, 1);
  return mockLessons;
}
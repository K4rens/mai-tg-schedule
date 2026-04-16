# 📚 MAI Schedule Bot

Telegram-бот для просмотра расписания занятий МАИ.

## Стек

- **Node.js** + **TypeScript**
- **Telegraf** — библиотека для Telegram-ботов
- **Axios** — HTTP-запросы к сайту МАИ
- **Cheerio** — парсинг HTML-страниц
- **dotenv** — переменные окружения

---

## Установка и запуск

### 1. Установите зависимости

```bash
npm install
```

### 2. Создайте файл `.env`

```bash
cp .env.example .env
```

Откройте `.env` и впишите токен вашего бота (получить у [@BotFather](https://t.me/BotFather)):

```
BOT_TOKEN=1234567890:ABCdef...
USE_MOCK=true
```

### 3. Запуск в режиме разработки (mock-данные)

```bash
npm run dev
```

### 4. Сборка и запуск продакшн-версии

```bash
npm run build
npm start
```

---

## Архитектура

```
src/
├── bot.ts        # Логика Telegram-бота (команды, кнопки, обработка сообщений)
├── api.ts        # Получение расписания (парсинг или mock)
├── formatter.ts  # Форматирование текста для Telegram
├── storage.ts    # Хранение состояния пользователей (in-memory)
└── types.ts      # Общие TypeScript-типы
```

---

## Переключение с mock на реальный парсинг

1. В файле `.env` установите `USE_MOCK=false`
2. Проверьте, что селекторы в `src/api.ts` (функция `parseScheduleHtml`) 
   соответствуют актуальной структуре HTML на [mai.ru](https://mai.ru/education/studies/schedule/index.php)
3. Откройте DevTools на странице расписания и найдите нужные CSS-классы

---

## Команды бота

| Команда | Описание |
|---------|----------|
| `/start` | Начать работу / сменить группу |
| `/today` | Расписание на сегодня |
| `/week`  | Расписание на текущую неделю |
| `/help`  | Справка |

---

## URL расписания МАИ

```
https://mai.ru/education/studies/schedule/index.php?group=М3О-318Бк-21&week=2025-09-01
```

- `group` — код группы
- `week` — дата понедельника нужной недели (YYYY-MM-DD)
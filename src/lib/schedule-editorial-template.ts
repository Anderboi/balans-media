import type { PublicationMethod } from "./publication-methods.ts";
import type { ScheduleSlot } from "./schedule-template.ts";

function editorialSlot(
  slot: Omit<ScheduleSlot, "platforms" | "targets">,
  ...targets: [platformKey: string, method: PublicationMethod][]
): ScheduleSlot {
  return {
    ...slot,
    platforms: targets.map(([platformKey]) => platformKey),
    targets: targets.map(([platformKey, method]) => ({ platformKey, method })),
  };
}

export const editorialSchedule: ScheduleSlot[] = [
  editorialSlot({
    id: "mon-video", day: 0, time: "19:00", format: "video",
    title: "Интерьер в деталях",
    description: "Эстетический ролик · 10–15 секунд",
    brief: "Эстетический ролик на 10–15 секунд: 3–5 кадров реализованного интерьера. В центре внимания пространство, свет или фактура. Минимум текста.",
  }, ["instagram", "reels"], ["vk", "clips"], ["tiktok", "video"]),
  editorialSlot({
    id: "mon-detail-stories", day: 0, time: "19:30", format: "carousel",
    title: "Деталь дня",
    description: "Один кадр из ролика и короткая подпись",
    brief: "Один кадр из ролика и короткая подпись о том, что стоит заметить.",
  }, ["instagram", "stories"]),
  editorialSlot({
    id: "tue-weekly-article", day: 1, time: "10:00", format: "article",
    title: "Статья недели",
    description: "Один вопрос об интерьере с примерами и выводом",
    brief: "Один вопрос об интерьере: почему он важен, какие есть варианты, что ты выбираешь в разных ситуациях. С примерами и выводом.",
  }, ["dzen", "article"]),
  editorialSlot({
    id: "tue-architect-note", day: 1, time: "12:00", format: "post",
    title: "Заметка архитектора",
    description: "Один тезис из статьи и комментарий из практики",
    brief: "Один тезис из статьи и твой комментарий или пример из практики. Пост понятен и без перехода по ссылке.",
  }, ["telegram", "post"]),
  editorialSlot({
    id: "tue-thought-threads", day: 1, time: "19:00", format: "post",
    title: "Мысль вслух",
    description: "Личное наблюдение или рабочие грабли",
    brief: "Короткое личное наблюдение или рабочие грабли, о которых хочется поговорить. Не пересказ статьи.",
  }, ["threads", "post"]),
  editorialSlot({
    id: "wed-video", day: 2, time: "19:00", format: "video",
    title: "Одно решение за 20 секунд",
    description: "Два варианта или одно изменение · около 20 секунд",
    brief: "Показать два варианта или одно изменение и объяснить, что это меняет в повседневной жизни.",
  }, ["instagram", "reels"], ["vk", "clips"], ["tiktok", "video"]),
  editorialSlot({
    id: "wed-check-telegram", day: 2, time: "19:30", format: "post",
    title: "Что проверить",
    description: "Фото или схема и 2–3 практичных пункта",
    brief: "Фото или схема и 2–3 практичных пункта, которые человек может применить к своей квартире.",
  }, ["telegram", "post"]),
  editorialSlot({
    id: "thu-weekly-carousel", day: 3, time: "12:00", format: "carousel",
    title: "Памятка по теме недели",
    description: "5–7 слайдов из статьи с чек-листом",
    brief: "5–7 слайдов из статьи: вопрос на обложке, один вывод на слайд, короткий чек-лист в конце.",
  }, ["instagram", "carousel"], ["vk", "carousel"]),
  editorialSlot({
    id: "thu-slide-stories", day: 3, time: "12:30", format: "carousel",
    title: "Один слайд крупным планом",
    description: "Самый наглядный слайд и переход к карусели",
    brief: "Показать самый наглядный слайд и отправить к полной карусели.",
  }, ["instagram", "stories"]),
  editorialSlot({
    id: "thu-two-views-threads", day: 3, time: "19:00", format: "post",
    title: "Два взгляда",
    description: "Спорное наблюдение и вопрос из личного опыта",
    brief: "Спокойное спорное наблюдение и конкретный вопрос, на который можно ответить из своего опыта.",
  }, ["threads", "post"]),
  editorialSlot({
    id: "fri-video", day: 4, time: "19:00", format: "video",
    title: "Почему я выбрал это решение",
    description: "Экспертный ролик · 30–60 секунд",
    brief: "Экспертный ролик на 30–60 секунд: задача, два варианта, аргумент в пользу выбранного. Фото, план или схема под твою озвучку; съёмка на стройке не нужна.",
  }, ["instagram", "reels"], ["vk", "clips"], ["tiktok", "video"]),
  editorialSlot({
    id: "fri-followup-telegram", day: 4, time: "19:30", format: "post",
    title: "Что не вошло в ролик",
    description: "Развёрнутый разбор одного компромисса",
    brief: "Развёрнутый разбор одного компромисса: от чего отказались, что это дало и когда стоило бы выбрать иначе.",
  }, ["telegram", "post"]),
  editorialSlot({
    id: "fri-excerpt-stories", day: 4, time: "20:00", format: "video",
    title: "Фрагмент разбора",
    description: "Отрывок или кадр со схемой и переход к ролику",
    brief: "Короткий отрывок или кадр со схемой и переход к ролику.",
  }, ["instagram", "stories"]),
  editorialSlot({
    id: "sat-observation-threads", day: 5, time: "12:00", format: "post",
    title: "Личное наблюдение",
    description: "Заметка из жизни, работы или поездки",
    brief: "Короткая заметка из жизни, работы или поездки. Можно с самоиронией, если она возникает естественно.",
  }, ["threads", "post"]),
];

// Страница поддержки: ответы на частые вопросы по каждому шагу сервиса.
import { ArrowUpRight, Plus } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { PageHeader } from '../components/PageHeader'

/** Вопрос и ответ; ответ может содержать ссылки на страницы сайта. */
interface Question {
  question: string
  answer: ReactNode
}

/** Группа вопросов по одной теме. */
interface Topic {
  title: string
  questions: Question[]
}

const TOPICS: Topic[] = [
  {
    title: 'Мерки и размер',
    questions: [
      {
        question: 'Как правильно снять мерки?',
        answer: (
          <>
            Нужен портновский сантиметр. Грудь и бёдра измеряйте по самым выступающим точкам, талию
            — по самому узкому месту, рост — без обуви. Если сантиметра нет, нажмите свой обычный
            размер на странице{' '}
            <Link to="/measurements" className="link-underline">
              «Мерки»
            </Link>{' '}
            — обхваты заполнятся типичными значениями, их можно поправить.
          </>
        ),
      },
      {
        question: 'Насколько точно подбирается размер?',
        answer:
          'Размер считается по размерной сетке конкретного магазина и по каждой зоне отдельно: грудь, талия, бёдра, рост. Это справочная рекомендация — перед покупкой сверьтесь с таблицей размеров магазина.',
      },
    ],
  },
  {
    title: 'Цветотип и капсула',
    questions: [
      {
        question: 'Нужно ли фото для цветотипа?',
        answer:
          'Нет. Выберите подтон по цвету вен на запястье и ближайшие оттенки кожи, волос и глаз — этого достаточно, чтобы подобрать палитру.',
      },
      {
        question: 'Капсула не собирается или появилась ошибка',
        answer:
          'Сервер работает на бесплатном хостинге и после простоя «просыпается» несколько секунд — повторите запрос. Бюджет должен быть от 5 000 до 2 000 000 ₸. Бесплатных капсул в сутки ограниченное число: если лимит исчерпан, возвращайтесь завтра.',
      },
      {
        question: 'Почему у вещей нет фотографий?',
        answer:
          'Фото магазинов защищены авторским правом, поэтому вместо них показываем цвет вещи и 3D-примерку. Кнопка «В магазин» открывает страницу товара.',
      },
    ],
  },
  {
    title: '3D-примерка',
    questions: [
      {
        question: 'Что означают цвета на одежде?',
        answer:
          'Синий — свободно, зелёный — в самый раз, красный — тесно. Звёздочкой отмечен рекомендованный размер; соседний можно сравнить одним нажатием. Цвет вещи вернёт переключатель «Показать посадку цветом».',
      },
      {
        question: '3D-сцена не появляется или грузится долго',
        answer:
          'Нужен браузер с поддержкой WebGL (любой современный Chrome, Safari, Firefox, Edge). На старых телефонах первая загрузка дольше. Если сцена пустая, обновите страницу.',
      },
      {
        question: 'Как сменить тон кожи 3D-фигуры?',
        answer: 'Кружками в правом верхнем углу сцены. Выбор запоминается только в этом браузере.',
      },
    ],
  },
  {
    title: 'Данные и приватность',
    questions: [
      {
        question: 'Где хранятся мои данные?',
        answer: (
          <>
            Только в этом браузере: регистрации нет, на сервер мерки уходят обезличенными числами
            для расчёта и нигде не сохраняются. Удалить всё одной кнопкой можно на странице{' '}
            <Link to="/privacy" className="link-underline">
              «Приватность»
            </Link>
            .
          </>
        ),
      },
    ],
  },
]

/** Один вопрос: раскрывается по нажатию, плюс поворачивается в крестик. */
function QuestionItem({ question, answer }: Question) {
  return (
    <details className="group border-b border-line">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-lg font-medium tracking-[-0.01em] transition-colors hover:text-graphite [&::-webkit-details-marker]:hidden">
        {question}
        <Plus
          className="h-5 w-5 shrink-0 text-stone transition-transform duration-300 ease-(--ease-soft) group-open:rotate-45"
          aria-hidden
        />
      </summary>
      <div className="max-w-3xl pb-6 leading-relaxed text-stone">{answer}</div>
    </details>
  )
}

/** Страница поддержки /support. */
export function SupportPage() {
  return (
    <section>
      <PageHeader eyebrow="Поддержка" title="Чем помочь?">
        <p>Ответы на частые вопросы по каждому шагу: мерки, цветотип, капсула и 3D-примерка.</p>
      </PageHeader>
      <div className="space-y-14">
        {TOPICS.map((topic, index) => (
          <section key={topic.title} aria-labelledby={`support-topic-${index}`}>
            <h2 id={`support-topic-${index}`} className="eyebrow mb-2">
              {topic.title}
            </h2>
            <div className="border-t border-line">
              {topic.questions.map((item) => (
                <QuestionItem key={item.question} {...item} />
              ))}
            </div>
          </section>
        ))}
      </div>
      <div className="mt-16 grid gap-6 rounded-lg bg-mist p-8 md:grid-cols-[1fr_auto] md:items-center md:p-12">
        <p className="text-2xl leading-snug font-medium tracking-[-0.02em]">
          Готовы начать? Первый шаг — мерки.
        </p>
        <Link to="/measurements" className="btn-primary">
          К меркам <ArrowUpRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>
    </section>
  )
}

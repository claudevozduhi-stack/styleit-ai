// Страница о приватности: что храним, где и как удалить.
import { useState } from 'react'
import { PageHeader } from '../components/PageHeader'
import { clearAllUserData } from '../storage/localStore'

/** Объясняет обработку данных и даёт удалить всё одной кнопкой. */
export function PrivacyPage() {
  const [cleared, setCleared] = useState(false)

  return (
    <section className="max-w-3xl">
      <PageHeader eyebrow="Данные" title="Приватность" />
      <ul className="divide-y divide-line border-y border-line text-lg leading-relaxed">
        <li className="py-5">Регистрации нет: мы не знаем ваше имя, e-mail или телефон.</li>
        <li className="py-5">
          Мерки, сохранённые образы, тон кожи 3D-фигуры и локация примерки хранятся только в этом
          браузере.
        </li>
        <li className="py-5">
          Для расчёта мерки передаются на сервер обезличенными числами и нигде не сохраняются.
        </li>
        <li className="py-5">
          Фото, если вы его загрузите, обрабатывается только на вашем устройстве.
        </li>
        <li className="py-5">
          Рекомендации ИИ носят справочный характер. Перед покупкой сверяйтесь с таблицей размеров
          магазина.
        </li>
      </ul>
      <button
        type="button"
        onClick={() => {
          clearAllUserData()
          setCleared(true)
        }}
        className="mt-10 rounded-md border border-red-300 px-7 py-3.5 text-sm font-medium text-red-700 transition-colors hover:bg-red-600 hover:text-white"
      >
        Удалить мои данные
      </button>
      {cleared && (
        <p role="status" className="mt-4 text-sm">
          Все данные StyleIt удалены из этого браузера.
        </p>
      )}
    </section>
  )
}

// Стартовая страница: полноэкранный hero, шаги сервиса и обещание приватности.
import { ArrowRight, ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router-dom'

/** Шаги сценария по порядку; каждый ведёт на существующую страницу. */
const STEPS = [
  {
    to: '/measurements',
    title: 'Мерки',
    text: 'Введите мерки — они остаются только на вашем устройстве.',
  },
  { to: '/color-type', title: 'Цветотип', text: 'Подберите оттенки, которые идут именно вам.' },
  { to: '/style', title: 'Стиль', text: 'Выберите стиль, повод и бюджет.' },
  {
    to: '/capsule',
    title: 'Капсула',
    text: 'ИИ соберёт капсулу из магазинов Казахстана и подберёт размер.',
  },
  // Примерка — отдельный последний шаг. У неё нет своего адреса без вещи: вещь для примерки
  // выбирают в капсуле, поэтому карточка ведёт туда.
  {
    to: '/capsule',
    title: 'Примерка',
    text: 'Посмотрите посадку вещи на 3D-фигуре по вашим меркам.',
  },
] as const

/**
 * Полосы «тканей» в hero: цвет плюс фактура Poly Haven (CC0) из public/textures.
 * Фото людей и магазинов не используем — у них нет свободной лицензии.
 */
const FABRICS = [
  { color: '#1c1c1c', texture: 'knit', height: 'h-[78%]' },
  { color: '#8a8378', texture: 'wool', height: 'h-[92%]' },
  { color: '#e9e5dc', texture: 'woven', height: 'h-[70%]' },
  { color: '#3d4450', texture: 'denim', height: 'h-[86%]' },
] as const

/** Полотна ткани на штанге, как вещи на вешалке; при наведении полотно приподнимается. */
function FabricComposition() {
  return (
    <div aria-hidden className="relative flex h-full items-start gap-3 pt-6 sm:gap-4">
      <span className="absolute inset-x-[-4%] top-0 h-[3px] rounded-full bg-white/25" />
      {FABRICS.map((fabric, index) => (
        <div
          key={fabric.texture}
          className={`animate-rise relative flex-1 overflow-hidden rounded-md ${fabric.height} transition-transform duration-700 ease-(--ease-soft) hover:-translate-y-1.5 hover:rotate-[0.6deg]`}
          style={{ backgroundColor: fabric.color, animationDelay: `${200 + index * 120}ms` }}
        >
          <span className="absolute top-0 left-1/2 h-3 w-px -translate-x-1/2 bg-white/40" />
          <div
            className="absolute inset-0 opacity-60 mix-blend-soft-light"
            style={{
              backgroundImage: `url(/textures/fabric-${fabric.texture}-rough.jpg)`,
              backgroundSize: '140px',
              filter: 'contrast(16) grayscale(1)',
            }}
          />
          <div className="absolute inset-y-0 left-0 w-1/4 bg-gradient-to-r from-black/20 to-transparent" />
          <div className="absolute inset-y-0 right-0 w-1/4 bg-gradient-to-l from-black/25 to-transparent" />
        </div>
      ))}
    </div>
  )
}

/** Первый экран: крупный заголовок, короткий текст и переход к началу сценария. */
function Hero() {
  return (
    <section className="relative overflow-hidden bg-ink text-white">
      <div className="mx-auto grid min-h-[calc(100svh-4rem)] max-w-7xl gap-12 px-5 py-14 md:grid-cols-[1.15fr_1fr] md:items-center md:px-8 md:py-20">
        <div className="animate-rise space-y-8">
          <p className="text-[11px] tracking-[0.3em] text-white/50 uppercase">
            ИИ-стилист · 3D-примерка
          </p>
          <h1 className="text-[44px] leading-[0.95] font-semibold tracking-[-0.045em] sm:text-7xl lg:text-[88px]">
            ИИ-стилист и 3D-примерка по вашим меркам
          </h1>
          <p className="max-w-md text-base leading-relaxed text-white/65 sm:text-lg">
            Капсульный гардероб из магазинов Казахстана, точный размер и посадка на 3D-фигуре с
            вашей фигурой. Без регистрации.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link
              to="/measurements"
              className="group inline-flex items-center gap-3 rounded-md bg-white px-8 py-4 text-sm font-medium tracking-wide text-ink transition duration-300 hover:bg-white/85"
            >
              Начать
              <ArrowRight
                className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1"
                aria-hidden
              />
            </Link>
            <Link
              to="/capsule"
              className="inline-flex items-center rounded-md border border-white/30 px-8 py-4 text-sm font-medium tracking-wide transition duration-300 hover:border-white"
            >
              Моя капсула
            </Link>
          </div>
        </div>
        <div className="h-[300px] sm:h-[420px] md:h-[560px]">
          <FabricComposition />
        </div>
      </div>
    </section>
  )
}

/** Сетка шагов в виде крупных карточек-категорий. */
function Steps() {
  return (
    <section
      aria-labelledby="steps-title"
      className="mx-auto max-w-7xl px-5 pt-20 md:px-8 md:pt-28"
    >
      <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-3">
          <p className="eyebrow">Как это работает</p>
          <h2 id="steps-title" className="text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
            Пять шагов до образа
          </h2>
        </div>
      </div>
      <ol className="grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-2 lg:grid-cols-5">
        {STEPS.map((step, index) => (
          <li key={step.title} className="bg-white sm:last:col-span-2 lg:last:col-span-1">
            <Link
              to={step.to}
              className="group flex h-full min-h-56 flex-col justify-between gap-10 p-7 transition-colors duration-500 hover:bg-ink hover:text-white"
            >
              <div className="flex items-start justify-between">
                <span className="text-sm text-stone tabular-nums group-hover:text-white/50">
                  0{index + 1}
                </span>
                <ArrowUpRight
                  className="h-5 w-5 transition-transform duration-500 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                  strokeWidth={1.5}
                  aria-hidden
                />
              </div>
              <div className="space-y-2">
                <p className="text-2xl font-semibold tracking-[-0.02em]">{step.title}</p>
                <p className="min-h-[3lh] text-sm leading-relaxed text-stone group-hover:text-white/65">
                  {step.text}
                </p>
              </div>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  )
}

/** Полоса о приватности. */
function PrivacyBand() {
  return (
    <section className="mx-auto max-w-7xl px-5 pt-20 md:px-8 md:pt-28">
      <div className="grid gap-8 rounded-lg bg-mist p-8 md:grid-cols-[1fr_auto] md:items-center md:p-14">
        <div className="space-y-3">
          <p className="eyebrow">Приватность</p>
          <p className="max-w-2xl text-2xl leading-snug font-medium tracking-[-0.02em] sm:text-3xl">
            Без регистрации. Мы не храним ваши мерки и фото на сервере.
          </p>
        </div>
        <Link to="/privacy" className="btn-outline">
          Подробнее
        </Link>
      </div>
    </section>
  )
}

/** Главная страница. */
export function HomePage() {
  return (
    <>
      <Hero />
      <Steps />
      <PrivacyBand />
    </>
  )
}

// Общий каркас страниц: шапка с навигацией, мобильное меню, область контента и подвал.
import { LifeBuoy, Menu, Palette, Ruler, ShoppingBag, X } from 'lucide-react'
import { useState, type CSSProperties, type ReactNode } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { useServerWarmup } from '../features/server/serverWake'

/** Адрес шага «Цветотип»: в шапке на него ведёт отдельная кнопка. */
const COLOR_TYPE_PATH = '/color-type'

/** Пункты меню в порядке шагов: мерки → цветотип → стиль → капсула (примерка идёт из капсулы). */
const NAV_ITEMS = [
  { to: '/measurements', label: 'Мерки' },
  { to: COLOR_TYPE_PATH, label: 'Цветотип' },
  { to: '/style', label: 'Стиль' },
  { to: '/capsule', label: 'Капсула' },
  { to: '/privacy', label: 'Приватность' },
] as const

/** Пункты строки меню на широком экране: цветотип там представлен кнопкой, без повтора. */
const DESKTOP_MENU_ITEMS = NAV_ITEMS.filter((item) => item.to !== COLOR_TYPE_PATH)

/** Шаги сервиса для подвала: всё, кроме страницы приватности. */
const FOOTER_STEP_ITEMS = NAV_ITEMS.filter((item) => item.to !== '/privacy')

/** Класс пункта меню: активный — чёрный с тонкой линией снизу, остальные — серые. */
function navClass({ isActive }: { isActive: boolean }) {
  const base =
    'relative py-1 text-[13px] tracking-wide transition-colors duration-300 after:absolute after:inset-x-0 after:-bottom-0.5 after:h-px after:origin-left after:bg-ink after:transition-transform after:duration-300'
  return isActive
    ? `${base} text-ink after:scale-x-100`
    : `${base} text-stone hover:text-ink after:scale-x-0 hover:after:scale-x-100`
}

/** Логотип-надпись: капс с широкой разрядкой. */
function Wordmark() {
  return (
    <Link
      to="/"
      className="text-[15px] font-semibold tracking-[0.2em] whitespace-nowrap sm:tracking-[0.32em]"
    >
      STYLEIT<span className="text-stone">.AI</span>
    </Link>
  )
}

/**
 * Иконки быстрого доступа к своим данным: мерки (профиль) и капсула (подборка вещей).
 * Только на широком экране: на узком место занимают «Цветотип» и «Поддержка», а мерки
 * и капсула есть в меню.
 */
function QuickIcons() {
  const iconLink =
    'grid h-10 w-10 place-items-center rounded-md text-ink transition-colors hover:bg-mist'
  return (
    <div className="hidden items-center gap-1 lg:flex">
      <Link to="/measurements" aria-label="Мои мерки" title="Мои мерки" className={iconLink}>
        <Ruler className="h-[18px] w-[18px]" strokeWidth={1.6} aria-hidden />
      </Link>
      <Link to="/capsule" aria-label="Моя капсула" title="Моя капсула" className={iconLink}>
        <ShoppingBag className="h-[18px] w-[18px]" strokeWidth={1.6} aria-hidden />
      </Link>
    </div>
  )
}

/**
 * Кнопка «Цветотип» в шапке: чёрная «таблетка» с иконкой палитры и тремя кружками-оттенками,
 * которые раскрываются веером при наведении. Видна на любой ширине экрана. На странице
 * цветотипа кнопка светлая с рамкой — так видно, где вы сейчас.
 */
function ColorTypeButton() {
  return (
    <NavLink
      to={COLOR_TYPE_PATH}
      className={({ isActive }) =>
        `group inline-flex h-10 items-center gap-2 rounded-full border px-3.5 text-[13px] font-medium tracking-wide whitespace-nowrap transition duration-300 ease-(--ease-soft) active:scale-[0.97] sm:px-4 ${
          isActive
            ? 'border-ink bg-white text-ink'
            : 'border-ink bg-ink text-white hover:bg-graphite hover:shadow-[0_6px_20px_-8px_rgba(0,0,0,0.45)]'
        }`
      }
    >
      <Palette className="h-4 w-4" strokeWidth={1.7} aria-hidden />
      {/* На самом узком телефоне остаётся иконка; подпись читают экранные дикторы. */}
      <span className="max-[359px]:sr-only">Цветотип</span>
      <span aria-hidden className="hidden items-center sm:flex">
        {['#e3b99a', '#8a6a3a', '#4a6b8a'].map((hex, index) => (
          <span
            key={hex}
            className="h-2.5 w-2.5 rounded-full ring-[1.5px] ring-white/90 transition-transform duration-300 ease-(--ease-soft) group-hover:translate-x-(--spread)"
            style={
              {
                backgroundColor: hex,
                marginLeft: index === 0 ? 0 : -4,
                '--spread': `${index * 2}px`,
              } as CSSProperties
            }
          />
        ))}
      </span>
    </NavLink>
  )
}

/**
 * Кнопка «Поддержка»: светлая «таблетка» с рамкой рядом с «Цветотипом». На узких экранах
 * остаётся только круглая иконка спасательного круга, чтобы шапка не переполнялась.
 */
function SupportButton() {
  return (
    <NavLink
      to="/support"
      aria-label="Поддержка"
      title="Поддержка"
      className={({ isActive }) =>
        `inline-flex h-10 min-w-10 items-center justify-center gap-2 rounded-full border text-[13px] font-medium tracking-wide whitespace-nowrap transition duration-300 ease-(--ease-soft) active:scale-[0.97] lg:px-4 ${
          isActive
            ? 'border-ink bg-ink text-white'
            : 'border-line bg-white text-ink hover:border-ink'
        }`
      }
    >
      <LifeBuoy className="h-4 w-4" strokeWidth={1.7} aria-hidden />
      <span className="hidden lg:inline">Поддержка</span>
    </NavLink>
  )
}

/** Шапка: логотип, меню (на телефоне — выезжающая панель) и иконки. */
function Header() {
  const [open, setOpen] = useState(false)
  return (
    <header className="sticky top-0 z-40 border-b border-line/70 bg-white/85 backdrop-blur-md">
      <nav
        aria-label="Основное меню"
        className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-6 px-5 md:px-8"
      >
        <Wordmark />
        <ul className="hidden items-center gap-8 lg:flex">
          {DESKTOP_MENU_ITEMS.map((item) => (
            <li key={item.to}>
              <NavLink to={item.to} className={navClass}>
                {item.label}
              </NavLink>
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-1 sm:gap-2">
          <ColorTypeButton />
          <SupportButton />
          <QuickIcons />
          <button
            type="button"
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? 'Закрыть меню' : 'Открыть меню'}
            onClick={() => setOpen((value) => !value)}
            className="grid h-10 w-10 place-items-center rounded-md hover:bg-mist lg:hidden"
          >
            {open ? (
              <X className="h-5 w-5" aria-hidden />
            ) : (
              <Menu className="h-5 w-5" aria-hidden />
            )}
          </button>
        </div>
      </nav>
      {open && (
        <ul
          id="mobile-menu"
          className="animate-rise border-t border-line bg-white px-5 pt-2 pb-6 lg:hidden"
        >
          {NAV_ITEMS.map((item) => (
            <li key={item.to} className="border-b border-line last:border-b-0">
              <NavLink
                to={item.to}
                onClick={() => setOpen(false)}
                className={({ isActive }) =>
                  `block py-4 text-2xl font-medium tracking-[-0.02em] ${isActive ? 'text-ink' : 'text-stone'}`
                }
              >
                {item.label}
              </NavLink>
            </li>
          ))}
        </ul>
      )}
    </header>
  )
}

/** Подвал: ссылки по шагам и обещание приватности. */
function Footer() {
  return (
    <footer className="mt-24 bg-ink text-white">
      <div className="mx-auto grid max-w-7xl gap-10 px-5 py-14 md:grid-cols-[2fr_1fr_1fr] md:px-8">
        <div className="space-y-4">
          <p className="text-[15px] font-semibold tracking-[0.32em]">
            STYLEIT<span className="text-white/40">.AI</span>
          </p>
          <p className="max-w-sm text-sm leading-relaxed text-white/60">
            ИИ-стилист и 3D-примерка по вашим меркам. Без регистрации: мерки и образы хранятся
            только в вашем браузере.
          </p>
        </div>
        <div className="space-y-3">
          <p className="text-[11px] tracking-[0.22em] text-white/40 uppercase">Сервис</p>
          <ul className="space-y-2 text-sm">
            {FOOTER_STEP_ITEMS.map((item) => (
              <li key={item.to}>
                <Link to={item.to} className="text-white/80 transition-colors hover:text-white">
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div className="space-y-3">
          <p className="text-[11px] tracking-[0.22em] text-white/40 uppercase">Помощь</p>
          <Link
            to="/privacy"
            className="block text-sm text-white/80 transition-colors hover:text-white"
          >
            Приватность и удаление
          </Link>
          <Link
            to="/support"
            className="block text-sm text-white/80 transition-colors hover:text-white"
          >
            Поддержка и вопросы
          </Link>
        </div>
      </div>
      <p className="border-t border-white/10 px-5 py-5 text-center text-xs text-white/40">
        © StyleIt AI. Рекомендации носят справочный характер.
      </p>
    </footer>
  )
}

/** Оборачивает страницу в единый каркас. Главная занимает всю ширину экрана. */
export function Layout({ children }: { children: ReactNode }) {
  const isHome = useLocation().pathname === '/'
  // Будим сервер сразу при открытии любой страницы: пока человек вводит мерки, он проснётся.
  useServerWarmup()
  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main
        className={
          isHome ? 'flex-1' : 'mx-auto w-full max-w-7xl flex-1 px-5 pt-10 md:px-8 md:pt-16'
        }
      >
        {children}
      </main>
      <Footer />
    </div>
  )
}

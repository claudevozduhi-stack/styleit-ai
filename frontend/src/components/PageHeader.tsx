// Шапка внутренней страницы: подпись-шаг, крупный заголовок и пояснение.
import type { ReactNode } from 'react'

interface PageHeaderProps {
  /** Мелкая подпись над заголовком, например «Шаг 01». */
  eyebrow: string
  title: ReactNode
  /** Пояснение под заголовком; может содержать ссылки. */
  children?: ReactNode
}

/** Единая шапка внутренних страниц в стиле главной. */
export function PageHeader({ eyebrow, title, children }: PageHeaderProps) {
  return (
    <header className="animate-rise mb-10 space-y-5 md:mb-14">
      <p className="eyebrow">{eyebrow}</p>
      <h1 className="page-title max-w-4xl">{title}</h1>
      {children && (
        <div className="max-w-2xl space-y-2 text-base leading-relaxed text-stone">{children}</div>
      )}
    </header>
  )
}

/** Короткое сообщение со ссылкой, когда на странице нечего показать. */
export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <div className="animate-rise card mx-auto max-w-xl space-y-2 px-8 py-14 text-center text-lg">
      {children}
    </div>
  )
}

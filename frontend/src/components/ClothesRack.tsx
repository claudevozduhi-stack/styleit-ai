// Вешалка с одеждой для первого экрана: штанга и четыре вещи на плечиках (футболка, пальто,
// платье, брюки). Силуэты нарисованы нашим кодом в SVG, фактура ткани — карты Poly Haven
// (CC0) из public/textures. Вещи слегка покачиваются; при наведении вещь качается сильнее.
import { useId, type CSSProperties } from 'react'

/** Одна вещь: силуэт, детали (швы, пуговицы), цвет, фактура и высота подвеса. */
interface Garment {
  name: string
  /** Контур вещи в системе координат 120 × 260, крючок плечиков в точке (60, 0). */
  outline: string
  /** Линии деталей: швы, лацканы, стрелки брюк. */
  details: string
  color: string
  texture: 'knit' | 'wool' | 'woven' | 'denim'
  /** Тёмная вещь — светлые детали и плечики, иначе тёмные. */
  dark: boolean
  /** Плечики для брюк — с перекладиной, а не «треугольник». */
  trouserHanger?: boolean
}

const GARMENTS: Garment[] = [
  {
    name: 'футболка',
    outline:
      'M33 44 L15 53 L3 88 L22 95 L29 78 L29 176 Q60 182 91 176 L91 78 L98 95 L117 88 L105 53 L87 44 Q60 62 33 44 Z',
    details: 'M33 44 Q60 66 87 44 M29 78 L29 82 M91 78 L91 82 M31 170 Q60 176 89 170',
    color: '#f4f1ea',
    texture: 'knit',
    dark: false,
  },
  {
    name: 'пальто',
    outline:
      'M34 44 L17 53 Q8 125 10 204 L25 206 L29 96 L28 248 L92 248 L91 96 L95 206 L110 204 Q112 125 103 53 L86 44 L60 96 Z',
    details:
      'M34 44 L48 70 L60 96 M86 44 L72 70 L60 96 M60 96 L60 248 M29 96 L28 100 M91 96 L92 100 M38 176 L52 176 M68 176 L82 176',
    color: '#b39a78',
    texture: 'wool',
    dark: false,
  },
  {
    name: 'платье',
    outline:
      'M40 44 Q60 60 80 44 L86 49 L84 92 Q88 112 82 120 L106 240 Q60 252 14 240 L38 120 Q32 112 36 92 L34 49 Z',
    details: 'M38 120 Q60 126 82 120 M50 126 L40 240 M70 126 L80 240',
    color: '#2a2a2d',
    texture: 'woven',
    dark: true,
  },
  {
    name: 'брюки',
    outline: 'M28 52 L92 52 L95 214 L66 214 L60 98 L54 214 L25 214 Z',
    details: 'M28 62 L92 62 M40 62 L40 214 M80 62 L80 214 M60 62 L60 98',
    color: '#4a5a75',
    texture: 'denim',
    dark: true,
    trouserHanger: true,
  },
]

/** Плечики: крючок и «плечи» (для брюк — перекладина с зажимами). */
function Hanger({ trouser, color }: { trouser: boolean; color: string }) {
  const hook = 'M60 22 L60 11 Q60 1 66.5 1 Q73 1 73 8'
  if (trouser) {
    return (
      <g fill="none" stroke={color} strokeWidth="2.4" strokeLinecap="round">
        <path d={hook} />
        <path d="M60 22 L24 46 L96 46 Z" strokeLinejoin="round" />
        <path d="M30 46 L30 56 M90 46 L90 56" strokeWidth="3.4" />
      </g>
    )
  }
  return (
    <g fill="none" stroke={color} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d={hook} />
      <path d="M60 22 L22 44 Q18 47 22 48 L98 48 Q102 47 98 44 Z" />
    </g>
  )
}

/** Вещь на плечиках: цвет, фактура ткани, мягкие складки светом и тенью, детали. */
function HangingGarment({ garment, index }: { garment: Garment; index: number }) {
  const id = useId()
  const ink = garment.dark ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.16)'
  // Покачивание с разной фазой у каждой вещи, чтобы ряд не двигался в унисон.
  const style = { '--sway-delay': `${-index * 1.7}s` } as CSSProperties
  return (
    <div className="hanging-garment relative min-w-0 flex-1 [&+&]:-ml-[5%]" style={style}>
      <svg viewBox="0 0 120 260" className="h-auto w-full overflow-visible">
        <defs>
          <pattern id={`${id}-texture`} patternUnits="userSpaceOnUse" width="48" height="48">
            <image href={`/textures/fabric-${garment.texture}-rough.jpg`} width="48" height="48" />
          </pattern>
          {/* Карты шероховатости почти однотонные: усиливаем контраст, чтобы фактура читалась. */}
          <filter id={`${id}-contrast`}>
            <feComponentTransfer>
              <feFuncR type="linear" slope="7" intercept="-5" />
              <feFuncG type="linear" slope="7" intercept="-5" />
              <feFuncB type="linear" slope="7" intercept="-5" />
            </feComponentTransfer>
          </filter>
          <linearGradient id={`${id}-folds`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#000" stopOpacity="0.2" />
            <stop offset="0.2" stopColor="#000" stopOpacity="0" />
            <stop offset="0.42" stopColor="#fff" stopOpacity="0.14" />
            <stop offset="0.6" stopColor="#000" stopOpacity="0.05" />
            <stop offset="0.78" stopColor="#fff" stopOpacity="0.07" />
            <stop offset="1" stopColor="#000" stopOpacity="0.24" />
          </linearGradient>
          <linearGradient id={`${id}-drop`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#000" stopOpacity="0.16" />
            <stop offset="0.22" stopColor="#000" stopOpacity="0" />
          </linearGradient>
          <clipPath id={`${id}-clip`}>
            <path d={garment.outline} />
          </clipPath>
        </defs>
        <Hanger trouser={Boolean(garment.trouserHanger)} color="#c9c3b8" />
        <path d={garment.outline} fill={garment.color} />
        <g clipPath={`url(#${id}-clip)`}>
          <rect
            width="120"
            height="260"
            fill={`url(#${id}-texture)`}
            filter={`url(#${id}-contrast)`}
            opacity="0.22"
            style={{ mixBlendMode: 'soft-light' }}
          />
          <rect width="120" height="260" fill={`url(#${id}-folds)`} />
          <rect width="120" height="260" fill={`url(#${id}-drop)`} />
        </g>
        <path
          d={garment.details}
          fill="none"
          stroke={ink}
          strokeWidth="1"
          strokeDasharray={garment.texture === 'denim' ? '3 2' : undefined}
        />
      </svg>
    </div>
  )
}

/**
 * Напольная вешалка: штанга с заглушками, две стойки до пола с основанием и вещи на
 * плечиках, чуть перекрывающие друг друга, как в магазине. Декоративная картинка:
 * экранные дикторы её пропускают.
 */
export function ClothesRack() {
  const metal = 'bg-gradient-to-b from-white/55 to-white/25'
  return (
    <div aria-hidden className="relative h-full min-h-[380px] px-[3%] pt-[4%] pb-6">
      {/* Стойки и основание. */}
      <span className={`absolute top-[4%] bottom-6 left-[1%] w-1 rounded-full ${metal}`} />
      <span className={`absolute top-[4%] right-[1%] bottom-6 w-1 rounded-full ${metal}`} />
      <span className="absolute bottom-5 left-[-2%] h-1.5 w-[9%] rounded-full bg-white/35" />
      <span className="absolute right-[-2%] bottom-5 h-1.5 w-[9%] rounded-full bg-white/35" />
      {/* Мягкая тень на полу под вешалкой. */}
      <span className="absolute inset-x-[8%] bottom-3 h-4 rounded-[50%] bg-black/60 blur-md" />
      {/* Штанга с заглушками на концах. */}
      <span className={`absolute top-[4%] right-[-1%] left-[-1%] h-1.5 rounded-full ${metal}`} />
      <span className="absolute top-[calc(4%-3px)] left-[-2%] h-3 w-3 rounded-full bg-white/50" />
      <span className="absolute top-[calc(4%-3px)] right-[-2%] h-3 w-3 rounded-full bg-white/50" />
      <div className="relative flex items-start">
        {GARMENTS.map((garment, index) => (
          <HangingGarment key={garment.name} garment={garment} index={index} />
        ))}
      </div>
    </div>
  )
}

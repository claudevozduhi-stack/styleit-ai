// Локации 3D-примерки: фотостудия (строится кодом, см. studio.ts) и три места из панорам
// Poly Haven (CC0): городская площадь, лофт и летний парк. Панорамы собирает скрипт
// tools/build_locations.py; выбор локации хранится только в браузере (storage/localStore.ts).
// Чистые данные и функции без three.js, чтобы их можно было тестировать.

/** Локация сцены примерки. */
export type FittingLocation = 'studio' | 'street' | 'loft' | 'park'

/** Порядок в переключателе; первая — по умолчанию. */
export const FITTING_LOCATION_ORDER: readonly FittingLocation[] = [
  'studio',
  'street',
  'loft',
  'park',
]

/** По умолчанию — фотостудия: нейтральный фон, на котором лучше всего видна посадка. */
export const DEFAULT_LOCATION: FittingLocation = 'studio'

/** Направление в сцене: азимут от оси +X к оси +Z и высота над горизонтом, в градусах. */
export interface Bearing {
  azimuthDeg: number
  elevationDeg: number
}

/** Как выглядит локация-панорама в сцене. */
export interface PanoramaLook {
  /** Файлы из frontend/public/locations: фон (JPG) и свет (HDR). */
  backgroundUrl: string
  /** Тот же фон вдвое меньше по каждой стороне (2048×1024) — для телефонов. */
  backgroundSmallUrl: string
  lightingUrl: string
  /**
   * Высота камеры, снявшей панораму, над землёй (м): с такой высоты сфера фона
   * «приземляется», и плитка или трава под ногами получают верный масштаб.
   */
  photoHeightM: number
  /** Азимут части панорамы, которую панорама поворачивает за спину фигуры (градусы). */
  facingDeg: number
  /** Солнце или окно: направление из tools/build_locations.py, сила света и тени. */
  sun: Bearing
  sunIntensity: number
  /** Плотность тени фигуры на земле (0..1). */
  shadowOpacity: number
  /** Сила рассеянного света панорамы (панорама уже приведена к экспозиции сцены). */
  environmentIntensity: number
}

/** Подпись локации и, для мест из панорам, их вид. Студия панорамы не имеет. */
export interface LocationInfo {
  label: string
  panorama: PanoramaLook | null
}

/**
 * Параметры локаций. Направления солнца напечатал tools/build_locations.py (самый яркий
 * участок панорамы); высоты съёмки и силы света подобраны по виду плитки, травы и
 * теней на снимках вокруг фигуры.
 */
export const LOCATIONS: Record<FittingLocation, LocationInfo> = {
  studio: { label: 'Студия', panorama: null },
  street: {
    label: 'Улица',
    panorama: {
      backgroundUrl: '/locations/street-background.jpg',
      backgroundSmallUrl: '/locations/street-background-small.jpg',
      lightingUrl: '/locations/street-lighting.hdr',
      photoHeightM: 1.7,
      facingDeg: 0,
      sun: { azimuthDeg: 164.7, elevationDeg: 32.7 },
      sunIntensity: 0.8,
      shadowOpacity: 0.3,
      environmentIntensity: 1,
    },
  },
  loft: {
    label: 'Лофт',
    panorama: {
      backgroundUrl: '/locations/loft-background.jpg',
      backgroundSmallUrl: '/locations/loft-background-small.jpg',
      lightingUrl: '/locations/loft-lighting.hdr',
      photoHeightM: 1.6,
      facingDeg: 162,
      sun: { azimuthDeg: 56.7, elevationDeg: 14.7 },
      sunIntensity: 0.7,
      shadowOpacity: 0.35,
      environmentIntensity: 0.35,
    },
  },
  park: {
    label: 'Парк',
    panorama: {
      backgroundUrl: '/locations/park-background.jpg',
      backgroundSmallUrl: '/locations/park-background-small.jpg',
      lightingUrl: '/locations/park-lighting.hdr',
      photoHeightM: 1.7,
      facingDeg: 18,
      sun: { azimuthDeg: 10.9, elevationDeg: 67.4 },
      sunIntensity: 1.2,
      shadowOpacity: 0.35,
      environmentIntensity: 1,
    },
  },
}

/**
 * Наибольшая ширина окна (CSS-пиксели), при которой берётся лёгкий фон: телефоны и узкие
 * планшеты. На таком экране фон 2048 px не отличить от 4096 px, а грузится он в 3–4 раза быстрее.
 */
export const SMALL_SCREEN_MAX_WIDTH_PX = 768

/** Адрес фона панорамы под ширину окна: лёгкий на узком экране, полный на широком. */
export function panoramaBackgroundUrl(look: PanoramaLook, viewportWidthPx: number): string {
  return viewportWidthPx <= SMALL_SCREEN_MAX_WIDTH_PX ? look.backgroundSmallUrl : look.backgroundUrl
}

/** Проверка значения из хранилища: старое или повреждённое значение не ломает сцену. */
export function isFittingLocation(value: unknown): value is FittingLocation {
  return typeof value === 'string' && (FITTING_LOCATION_ORDER as readonly string[]).includes(value)
}

/**
 * Ключ запроса TanStack Query с текстурами локации: сцена их грузит, а переключатель по
 * тому же ключу показывает загрузку и ошибку, не подключая three.js к странице.
 */
export function locationQueryKey(
  location: FittingLocation,
): readonly ['location', FittingLocation] {
  return ['location', location]
}

const DEGREE = Math.PI / 180

/** Единичный вектор (x, y, z) направления в системе сцены three.js. */
export function bearingVector({ azimuthDeg, elevationDeg }: Bearing): [number, number, number] {
  const azimuth = azimuthDeg * DEGREE
  const elevation = elevationDeg * DEGREE
  return [
    Math.cos(elevation) * Math.cos(azimuth),
    Math.sin(elevation),
    Math.cos(elevation) * Math.sin(azimuth),
  ]
}

/**
 * Азимут фона за спиной камеры в студии: фигура смотрит в +Z, камера стоит на оси +Z и
 * смотрит в сторону −Z, то есть на азимут −90°.
 */
export const CAMERA_VIEW_AZIMUTH_DEG = -90

/**
 * Поворот панорамы вокруг вертикали (градусы), после которого участок facingDeg оказывается
 * за фигурой. Поворот объекта на θ переводит азимут a в a − θ, поэтому θ = facing + 90°.
 */
export function panoramaTurnDeg(facingDeg: number): number {
  return facingDeg - CAMERA_VIEW_AZIMUTH_DEG
}

/** Направление после поворота панорамы на turnDeg: азимут уменьшается на угол поворота. */
export function turnedBearing(bearing: Bearing, turnDeg: number): Bearing {
  return { azimuthDeg: bearing.azimuthDeg - turnDeg, elevationDeg: bearing.elevationDeg }
}

/**
 * Самый низкий свет, дающий тень. Низкое окно или закатное солнце отбросили бы тень на
 * несколько метров — за пределы пола, на котором её можно нарисовать; азимут сохраняется,
 * поэтому тень ложится в ту же сторону, что тени на снимке.
 */
export const SHADOW_MIN_ELEVATION_DEG = 35

/**
 * Положение направленного света (м) для тени фигуры: на расстоянии distance от точки между
 * стоп в сторону солнца (свет three.js по умолчанию направлен в начало координат).
 */
export function sunLightPosition(sun: Bearing, distance: number): [number, number, number] {
  const elevationDeg = Math.max(sun.elevationDeg, SHADOW_MIN_ELEVATION_DEG)
  const [x, y, z] = bearingVector({ azimuthDeg: sun.azimuthDeg, elevationDeg })
  return [x * distance, y * distance, z * distance]
}

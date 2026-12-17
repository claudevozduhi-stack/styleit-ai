// Скрытая 3D-сцена, которая рисует миниатюры вещей для карточек капсулы в виде каталожного
// фото вещи, которая ни на ком не надета: стандартный размер, без складок и объёма тела,
// камера строго спереди без перспективы, ровный мягкий свет, белый фон (фон и тень
// добавляет карточка). Сцена одна на всю страницу (браузер даёт лишь несколько
// WebGL-контекстов), вещи рисуются по очереди той же тканью, узором и кроем, что и в
// примерочной, но без манекена. Модуль грузится лениво вместе с three.js.
import { Canvas, useThree } from '@react-three/fiber'
import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { buildBodyModel } from '../avatar/sections'
import { fabricFor } from '../fitting/fabric'
import { fabricMapsQuery } from '../fitting/fabricMaps'
import { StudioEnvironment } from '../fitting/FittingScene'
import { GarmentGroup } from '../fitting/GarmentMeshes'
import { Accessories } from '../fitting/AccessoryMeshes'
import {
  accessoryCasters,
  type AccessoryMeshData,
  type SceneAccessory,
} from '../fitting/accessories/accessories'
import { buildSceneAccessories } from '../fitting/accessories/sceneAccessories'
import type { SceneGarment } from '../fitting/layers'
import { buildOutfit } from '../fitting/layers'
import { outfitSceneData, type GarmentSceneData } from '../fitting/scene'
import { CM_TO_M } from '../fitting/studio'
import { pressFlat, smoothParts } from './flatLay'
import { frameGarment, garmentBounds, meshBounds, type Framing } from './thumbnailGarment'
import {
  failThumbnail,
  hasQueuedThumbnail,
  requeueThumbnail,
  resolveThumbnail,
  subscribeThumbnails,
  takeThumbnailJob,
  type ThumbnailJob,
} from './thumbnailStore'

/** Размер кадра в CSS-пикселях: пропорции карточки 4:5. */
const FRAME_WIDTH = 320
const FRAME_HEIGHT = 400
/** Плотность пикселей кадра: картинка чёткая и на экранах с высокой плотностью. */
const FRAME_DPR = 2
/** Сжатие картинки (WebP); браузеры без WebP вернут PNG. */
const IMAGE_QUALITY = 0.9

/** Что в кадре: вещь с её сетками или аксессуар. */
type ShotView =
  | { kind: 'garment'; garment: SceneGarment; data: GarmentSceneData }
  | { kind: 'accessory'; items: AccessoryMeshData[] }

/** Подготовленный кадр: что снимаем и положение камеры. */
interface Shot {
  job: ThumbnailJob
  view: ShotView
  framing: Framing
}

/**
 * Готовит кадр: дожидается карт ткани (без них картинка была бы без фактуры), строит вещь
 * стандартного размера на гладкой процедурной фигуре без рельефа тела, убирает складки и
 * заломы, сжимает её по глубине (вещь как будто ни на ком не надета) и наводит камеру.
 */
async function prepareShot(job: ThumbnailJob, queryClient: QueryClient): Promise<Shot> {
  const { subject } = job
  if (subject.kind === 'accessory') return prepareAccessoryShot(job, subject.accessory)
  const { garment } = subject
  try {
    await queryClient.ensureQueryData(fabricMapsQuery(fabricFor(garment.category, garment.title)))
  } catch (error) {
    console.warn('Карты ткани не загрузились, миниатюра будет с процедурной фактурой', error)
  }
  const body = buildBodyModel(job.measurements)
  const [parts] = buildOutfit(body, [garment], 'product')
  const [worn] = outfitSceneData(body, [
    { parts: smoothParts(parts ?? []), category: garment.category, title: garment.title },
  ])
  const data = worn ? pressFlat(worn) : null
  const bounds = data ? garmentBounds(data) : null
  if (!data || !bounds) throw new Error(`У вещи ${job.key} нет сеток для миниатюры`)
  return {
    job,
    view: { kind: 'garment', garment, data },
    framing: frameGarment(bounds, FRAME_WIDTH / FRAME_HEIGHT),
  }
}

/**
 * Кадр аксессуара: головной убор, сумка, платок или ремень строятся на стандартной
 * процедурной фигуре, но сама фигура в кадр не попадает — вещь как будто лежит на витрине.
 */
function prepareAccessoryShot(job: ThumbnailJob, accessory: SceneAccessory): Shot {
  const body = buildBodyModel(job.measurements)
  const { accessories } = buildSceneAccessories({
    body,
    garments: [],
    parts: [],
    data: [],
    accessories: [accessory],
    head: null,
  })
  const bounds = meshBounds(accessoryCasters(accessories))
  if (!bounds) throw new Error(`У аксессуара ${job.key} нет сеток для миниатюры`)
  return {
    job,
    view: { kind: 'accessory', items: accessories },
    framing: frameGarment(bounds, FRAME_WIDTH / FRAME_HEIGHT),
  }
}

/**
 * Свет предметной съёмки: сильный рассеянный свет почти без теней и мягкий основной
 * спереди сверху — объём ткани и складки читаются, но вещь освещена ровно, как в лайтбоксе.
 * Направленный свет светит в начало координат, поэтому задаются только направления.
 */
function PackshotLights() {
  return (
    <>
      <hemisphereLight args={['#ffffff', '#e9e6e1', 1.1]} />
      <directionalLight position={[0.3, 1, 2]} color="#ffffff" intensity={1.1} />
      <directionalLight position={[-1.5, 0.4, 1]} color="#ffffff" intensity={0.45} />
    </>
  )
}

/** Наводит камеру, рисует кадр один раз и отдаёт картинку. */
function Snapshot({ shot, onCapture }: { shot: Shot; onCapture: (url: string) => void }) {
  const gl = useThree((state) => state.gl)
  const scene = useThree((state) => state.scene)
  const camera = useThree((state) => state.camera)
  useEffect(() => {
    const [x, y, z] = shot.framing.position
    const [targetX, targetY, targetZ] = shot.framing.target
    camera.position.set(x * CM_TO_M, y * CM_TO_M, z * CM_TO_M)
    camera.lookAt(targetX * CM_TO_M, targetY * CM_TO_M, targetZ * CM_TO_M)
    // Ортографическая камера r3f меряет кадр в пикселях: масштаб — пикселей на метр.
    camera.zoom = FRAME_HEIGHT / 2 / (shot.framing.halfHeight * CM_TO_M)
    camera.updateProjectionMatrix()
    // Сетки вещи уже в сцене (эффекты идут после монтирования): рисуем кадр сразу.
    gl.render(scene, camera)
    onCapture(gl.domElement.toDataURL('image/webp', IMAGE_QUALITY))
  }, [shot, gl, scene, camera, onCapture])
  return null
}

/**
 * Берёт вещи из очереди по одной: готовит кадр, рисует его и кладёт картинку в кэш.
 * Ошибка одной вещи не останавливает остальные: её карточка просто останется с цветом.
 */
function useShotQueue() {
  const queryClient = useQueryClient()
  const [shot, setShot] = useState<Shot | null>(null)
  // Счётчик завершённых вещей: после ошибки очередь снова проверяется.
  const [round, setRound] = useState(0)
  const queued = useSyncExternalStore(subscribeThumbnails, hasQueuedThumbnail)
  const preparing = useRef(false)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  useEffect(() => {
    if (shot || preparing.current || !queued) return
    const job = takeThumbnailJob()
    if (!job) return
    preparing.current = true
    prepareShot(job, queryClient)
      .then((prepared) => (mounted.current ? setShot(prepared) : requeueThumbnail(job)))
      .catch((error: unknown) => {
        console.error('Не удалось построить миниатюру вещи', error)
        failThumbnail(job.key)
        setRound((value) => value + 1)
      })
      .finally(() => {
        preparing.current = false
      })
  }, [shot, queued, round, queryClient])
  // Сцену закрыли до снимка: вещь возвращается в очередь и будет нарисована позже.
  useEffect(
    () => () => {
      if (shot) requeueThumbnail(shot.job)
    },
    [shot],
  )
  // Снимок готов: картинка в кэш, сцена свободна для следующей вещи.
  const capture = useCallback(
    (url: string) => {
      if (!shot) return
      resolveThumbnail(shot.job.key, url)
      setShot(null)
    },
    [shot],
  )
  return { shot, capture }
}

/** Скрытая сцена миниатюр. Монтируется, только пока в очереди есть вещи. */
export default function ThumbnailStudio() {
  const { shot, capture } = useShotQueue()
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed top-0 -left-[10000px]"
      style={{ width: FRAME_WIDTH, height: FRAME_HEIGHT }}
    >
      <Canvas
        frameloop="never"
        dpr={FRAME_DPR}
        gl={{ alpha: true, preserveDrawingBuffer: true, antialias: true }}
        orthographic
        camera={{ near: 0.05, far: 20 }}
      >
        <StudioEnvironment />
        {shot && (
          <>
            <PackshotLights />
            <group scale={CM_TO_M}>
              {shot.view.kind === 'garment' ? (
                <GarmentGroup
                  data={shot.view.data}
                  garment={shot.view.garment}
                  colorMode="product"
                />
              ) : (
                <Accessories items={shot.view.items} />
              )}
            </group>
            <Snapshot key={shot.job.key} shot={shot} onCapture={capture} />
          </>
        )}
      </Canvas>
    </div>
  )
}

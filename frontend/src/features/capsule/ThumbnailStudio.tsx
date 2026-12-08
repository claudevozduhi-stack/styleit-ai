// Скрытая 3D-сцена, которая рисует миниатюры вещей для карточек капсулы в виде каталожного
// фото: камера строго спереди без перспективы, ровный мягкий свет, белый фон (фон и тень
// добавляет карточка). Сцена одна на всю страницу (браузер даёт лишь несколько
// WebGL-контекстов), вещи рисуются по очереди той же тканью, узором и кроем, что и в
// примерочной, но без манекена. Модуль грузится лениво вместе с three.js.
import { Canvas, useThree } from '@react-three/fiber'
import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { fitHuman } from '../avatar/humanFit'
import { humanBodyModel } from '../avatar/humanSections'
import { smoothModestyAreas } from '../avatar/modestySmoothing'
import { buildBodyModel, type BodyModel } from '../avatar/sections'
import { fabricFor } from '../fitting/fabric'
import { fabricMapsQuery } from '../fitting/fabricMaps'
import { StudioEnvironment } from '../fitting/FittingScene'
import { GarmentGroup } from '../fitting/GarmentMeshes'
import { buildOutfit } from '../fitting/layers'
import { humanModelQuery } from '../fitting/preload'
import { outfitSceneData, type GarmentSceneData } from '../fitting/scene'
import { CM_TO_M } from '../fitting/studio'
import { frameGarment, garmentBounds, type Framing } from './thumbnailGarment'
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

/** Подготовленный кадр: вещь, её сетки и положение камеры. */
interface Shot {
  job: ThumbnailJob
  data: GarmentSceneData
  framing: Framing
}

/**
 * Фигура, на которой строится вещь: тело MakeHuman, как в примерочной (с тем же
 * сглаживанием), а если модель не загрузилась — процедурная фигура.
 */
async function garmentBody(job: ThumbnailJob, queryClient: QueryClient): Promise<BodyModel> {
  try {
    const model = await queryClient.ensureQueryData(humanModelQuery())
    const fitted = fitHuman(model, job.measurements)
    smoothModestyAreas(model, fitted)
    return humanBodyModel(model, fitted)
  } catch (error) {
    console.warn('Модель тела недоступна, миниатюра строится на процедурной фигуре', error)
    return buildBodyModel(job.measurements)
  }
}

/**
 * Готовит кадр: дожидается карт ткани (без них картинка была бы без фактуры), строит вещь
 * на фигуре и наводит на неё камеру.
 */
async function prepareShot(job: ThumbnailJob, queryClient: QueryClient): Promise<Shot> {
  const { garment } = job
  try {
    await queryClient.ensureQueryData(fabricMapsQuery(fabricFor(garment.category, garment.title)))
  } catch (error) {
    console.warn('Карты ткани не загрузились, миниатюра будет с процедурной фактурой', error)
  }
  const body = await garmentBody(job, queryClient)
  const [parts] = buildOutfit(body, [garment], 'product')
  const [data] = outfitSceneData(body, [
    { parts: parts ?? [], category: garment.category, title: garment.title },
  ])
  const bounds = data ? garmentBounds(data) : null
  if (!data || !bounds) throw new Error(`У вещи ${job.key} нет сеток для миниатюры`)
  return {
    job,
    data,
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
              <GarmentGroup data={shot.data} garment={shot.job.garment} colorMode="product" />
            </group>
            <Snapshot key={shot.job.key} shot={shot} onCapture={capture} />
          </>
        )}
      </Canvas>
    </div>
  )
}

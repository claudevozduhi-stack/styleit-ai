// Сетки вещи в сцене примерочной: ткань (с изнанкой и рисунком), швы и строчка.
import { useMemo } from 'react'
import { DoubleSide, Vector2, type Texture } from 'three'
import type { MeshData } from '../avatar/loft'
import { FABRIC_LOOK, fabricFor, roughnessFactor, type FabricKind } from './fabric'
import { useFabricBump, useFabricMaps, type FabricMaps } from './fabricMaps'
import { PLAIN_FINISH, finishFor, finishProgramKey, type FabricFinish } from './fabricFinish'
import { patternForGarment, type FabricPattern } from './fabricPattern'
import { patchFabricFinish } from './finishShader'
import type { ColorMode } from './garment'
import { REVERSE_LOOK } from './inside'
import type { SceneGarment } from './layers'
import { patchFabricPattern, patternProgramKey } from './patternShader'
import { REVERSE_PROGRAM_KEY, patchReverseSide } from './reverseShader'
import type { GarmentSceneData } from './scene'
import { CM_TO_M } from './studio'
import { useGeometry } from './useGeometry'

/** Свойства ткани, общие для деталей одной вещи: карты-сканы или процедурный рельеф. */
interface FabricSurface {
  kind: FabricKind
  maps: FabricMaps | null
  bump: Texture
  /** Рисунок ткани (клетка, полоски, горошек…); null — однотонная. */
  pattern: FabricPattern | null
  /** Прозрачность и жатая фактура. */
  finish: FabricFinish
}

/**
 * Ткань: отблеск ворса (sheen), у кожи — лаковый слой. Рельеф и матовость берутся из
 * карт-сканов; пока их нет — процедурный рельеф и ровная шероховатость. Обратная сторона
 * рисуется изнанкой этой ткани, внутри вещи свет приглушён (см. reverseShader.ts).
 * Прозрачная ткань (тюль) рисуется полупрозрачной: three.js выводит сначала дальнюю
 * сторону, затем ближнюю, поэтому сквозь перед видна спинка и тело. Дырочки ажура
 * сглаживаются alphaToCoverage (по сэмплам сглаживания, без сортировки).
 */
function GarmentMesh({ data, surface }: { data: MeshData; surface: FabricSurface }) {
  const { pattern, finish } = surface
  const sheer = finish.sheerOpacity !== null
  const programKey = `${REVERSE_PROGRAM_KEY}-${finishProgramKey(finish)}-${patternProgramKey(pattern)}`
  const geometry = useGeometry(data)
  const look = FABRIC_LOOK[surface.kind]
  const { maps } = surface
  const normalScale = useMemo(
    () => new Vector2(look.normalStrength, look.normalStrength),
    [look.normalStrength],
  )
  return (
    <mesh geometry={geometry} castShadow receiveShadow>
      <meshPhysicalMaterial
        // Новый материал при смене ткани или набора карт: шейдеру нужно пересобраться.
        key={`${surface.kind}-${maps ? 'scanned' : 'procedural'}-${programKey}`}
        onBeforeCompile={(shader) => {
          patchReverseSide(shader, REVERSE_LOOK[surface.kind])
          // Вставки идут в обратном порядке выполнения: рисунок, затем прозрачность и
          // заломы, затем изнанка (см. patternShader.ts и finishShader.ts).
          patchFabricFinish(shader, finish, pattern !== null, CM_TO_M)
          if (pattern) patchFabricPattern(shader, pattern)
        }}
        customProgramCacheKey={() => programKey}
        transparent={sheer}
        alphaToCoverage={pattern?.kind === 'openwork'}
        vertexColors
        side={DoubleSide}
        roughness={maps ? roughnessFactor(look) : look.roughness}
        roughnessMap={maps?.rough ?? null}
        normalMap={maps?.normal ?? null}
        normalScale={normalScale}
        bumpMap={maps ? null : surface.bump}
        bumpScale={look.bumpScale}
        sheen={look.sheen}
        sheenRoughness={look.sheenRoughness}
        sheenColor="#ffffff"
        clearcoat={look.clearcoat}
        clearcoatRoughness={look.clearcoatRoughness}
      />
    </mesh>
  )
}

/** Швы и строчка: матовые нитки, чуть «впереди» ткани по глубине, чтобы не мерцать. */
function TrimMesh({ data }: { data: MeshData }) {
  const geometry = useGeometry(data)
  return (
    <mesh geometry={geometry}>
      <meshStandardMaterial
        vertexColors
        side={DoubleSide}
        roughness={0.85}
        polygonOffset
        polygonOffsetFactor={-2}
        polygonOffsetUnits={-2}
      />
    </mesh>
  )
}

/** Все детали одной вещи с тканью по её названию или категории, плюс швы и строчка. */
export function GarmentGroup({
  data,
  garment,
  colorMode,
}: {
  data: GarmentSceneData
  garment: SceneGarment
  colorMode: ColorMode
}) {
  const kind = fabricFor(garment.category, garment.title)
  const maps = useFabricMaps(kind)
  const bump = useFabricBump(kind)
  // Рисунок ткани только в цветах товара: на «тепловой карте» посадки он бы мешал.
  const pattern = useMemo(
    () => (colorMode === 'product' ? patternForGarment(garment.title, garment.colorHex) : null),
    [colorMode, garment.title, garment.colorHex],
  )
  const finish = useMemo(() => finishFor(garment.title), [garment.title])
  const surface = useMemo(
    () => ({ kind, maps, bump, pattern, finish }),
    [kind, maps, bump, pattern, finish],
  )
  // Подкладка — гладкая непрозрачная ткань того же цвета, без рисунка и заломов.
  const lining = useMemo(() => ({ ...surface, pattern: null, finish: PLAIN_FINISH }), [surface])
  return (
    <>
      {data.linings.map((mesh, index) => (
        <GarmentMesh key={`lining-${index}`} data={mesh} surface={lining} />
      ))}
      {[...data.meshes, ...data.collars, ...data.facings].map((mesh, index) => (
        <GarmentMesh key={index} data={mesh} surface={surface} />
      ))}
      {data.trims.indices.length > 0 && <TrimMesh data={data.trims} />}
    </>
  )
}

// Сетки витринной стойки для сцены примерочной; раскладка — в mannequinStand.ts.
import { useEffect, useMemo } from 'react'
import { DoubleSide, LatheGeometry, Quaternion, Vector2, Vector3 } from 'three'
import { STAND_ROD_RADIUS_CM, baseProfile, type StandLayout } from './mannequinStand'

/** Металл стойки: матовая шлифованная сталь. */
const STAND_METAL = {
  color: '#c4c7cb',
  roughness: 0.3,
  metalness: 0.9,
  envMapIntensity: 2.4,
} as const
/**
 * Основание отполировано сильнее штанги: в нём мягко отражается светлая студия, а стопы
 * «стоят» на нём за счёт контактной тени (StudioMeshes.tsx).
 */
const BASE_POLISH = { ...STAND_METAL, color: '#d8dbdf', roughness: 0.22, metalness: 0.55 } as const
/** Сегментов по окружности у основания и штанги. */
const STAND_SEGMENTS = { base: 96, rod: 24 } as const

/** Цилиндр штанги между двумя точками (см). */
function RodSegment({ from, to }: { from: readonly number[]; to: readonly number[] }) {
  const { position, quaternion, length } = useMemo(() => {
    const start = new Vector3(...from)
    const end = new Vector3(...to)
    const direction = end.clone().sub(start)
    return {
      position: start.clone().add(end).multiplyScalar(0.5),
      // Цилиндр three.js стоит вдоль Y: поворачиваем его вдоль отрезка.
      quaternion: new Quaternion().setFromUnitVectors(
        new Vector3(0, 1, 0),
        direction.clone().normalize(),
      ),
      length: direction.length(),
    }
  }, [from, to])
  return (
    <mesh position={position} quaternion={quaternion} castShadow>
      <cylinderGeometry
        args={[STAND_ROD_RADIUS_CM, STAND_ROD_RADIUS_CM, length, STAND_SEGMENTS.rod]}
      />
      <meshStandardMaterial {...STAND_METAL} />
    </mesh>
  )
}

/**
 * Витринная стойка: круглое стальное основание со скошенной кромкой, вертикальная штанга
 * за ногой и горизонтальный отвод в икру, с шарниром на изгибе.
 */
export function MannequinStand({ layout }: { layout: StandLayout }) {
  const base = useMemo(
    () =>
      new LatheGeometry(
        baseProfile(layout.baseRadius).map(([radius, height]) => new Vector2(radius, height)),
        STAND_SEGMENTS.base,
      ),
    [layout.baseRadius],
  )
  useEffect(() => () => base.dispose(), [base])
  return (
    <group>
      <mesh geometry={base} position={layout.baseCenter} castShadow receiveShadow>
        <meshStandardMaterial {...BASE_POLISH} side={DoubleSide} />
      </mesh>
      <RodSegment from={layout.rodBottom} to={layout.rodElbow} />
      <RodSegment from={layout.rodElbow} to={layout.rodEnd} />
      <mesh position={layout.rodElbow} castShadow>
        <sphereGeometry args={[STAND_ROD_RADIUS_CM * 1.6, STAND_SEGMENTS.rod, 12]} />
        <meshStandardMaterial {...STAND_METAL} />
      </mesh>
    </group>
  )
}

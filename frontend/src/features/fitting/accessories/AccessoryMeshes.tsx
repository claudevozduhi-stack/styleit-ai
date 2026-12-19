// Обувь и аксессуары в сцене: сетки деталей (accessories/*.ts) с материалом кожи, ткани
// или металла фурнитуры.
import type { AccessoryPiece } from './accessoryKinds'
import { useGeometry } from '../useGeometry'

/** Одна деталь: цвет в вершинах, блеск и металл — по материалу детали. */
function AccessoryMesh({ piece }: { piece: AccessoryPiece }) {
  const geometry = useGeometry(piece.data)
  return (
    <mesh geometry={geometry} castShadow receiveShadow>
      <meshPhysicalMaterial
        vertexColors
        roughness={piece.roughness}
        metalness={piece.metalness}
        clearcoat={piece.metalness === 0 && piece.roughness < 0.5 ? 0.2 : 0}
        clearcoatRoughness={0.5}
      />
    </mesh>
  )
}

/** Все детали аксессуаров образа. */
export function Accessories({ pieces }: { pieces: readonly AccessoryPiece[] }) {
  return (
    <>
      {pieces.map((piece, index) => (
        <AccessoryMesh key={index} piece={piece} />
      ))}
    </>
  )
}

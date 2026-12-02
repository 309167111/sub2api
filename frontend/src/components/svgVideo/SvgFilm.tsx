import React from 'react'
import { Audio } from '@remotion/media'
import { interpolate, useCurrentFrame, useVideoConfig } from 'remotion'

// Normalized time, position, rotation (degrees), scale, opacity.
export type Keyframe = [number, number, number, number, number, number]
type VectorLayer = {
  reference?: never
  path?: string
  text?: string
  fill: string
  stroke?: string
  strokeWidth?: number
  fontSize?: number
  frames: Keyframe[]
}
type ImageLayer = { reference: true; width: number; frames: Keyframe[] }
export type Layer = VectorLayer | ImageLayer
export type ReferenceImage = { dataUrl: string; width: number; height: number }
export type Film = { background: string; layers: Layer[]; referenceImage?: ReferenceImage; audioSrc?: string }
export const videoConfig = { width: 960, height: 540, fps: 24 }

export function SvgFilm({ film }: { film: Film }) {
  const frame = useCurrentFrame()
  const { durationInFrames } = useVideoConfig()
  const time = frame / Math.max(1, durationInFrames - 1)
  return <>
    {film.audioSrc && <Audio src={film.audioSrc} />}
    <svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540">
      <rect width="960" height="540" fill={film.background} />
      {film.layers.map((layer, index) => {
        const { frames } = layer
        const times = frames.map(([at]) => at)
        const value = (column: number) => frames.length === 1 ? frames[0][column] :
          interpolate(time, times, frames.map(key => key[column]), { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
        const transform = `translate(${value(1)} ${value(2)}) rotate(${value(3)}) scale(${value(4)})`
        if (layer.reference) {
          const image = film.referenceImage
          if (!image) return null
          const height = layer.width * image.height / image.width
          return <image key={index} href={image.dataUrl} x={-layer.width / 2} y={-height / 2}
            width={layer.width} height={height} transform={transform} opacity={value(5)} />
        }
        return <g key={index} transform={transform} opacity={value(5)} fill={layer.fill} stroke={layer.stroke} strokeWidth={layer.strokeWidth} strokeLinejoin="round">
          {layer.path ? <path d={layer.path} /> :
            <text fontFamily="sans-serif" textAnchor="middle" fontSize={layer.fontSize ?? 36}>{layer.text}</text>}
        </g>
      })}
    </svg>
  </>
}

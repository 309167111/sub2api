import React from 'react'
import { Player } from '@remotion/player'
import { SvgFilm, videoConfig, type Film } from './SvgFilm'

export function filmPlayer(film: Film, seconds: number) {
  return <Player key={film.audioSrc || 'silent'} component={SvgFilm} inputProps={{ film }}
    durationInFrames={seconds * videoConfig.fps} fps={videoConfig.fps}
    compositionWidth={videoConfig.width} compositionHeight={videoConfig.height}
    controls loop showVolumeControls={!!film.audioSrc}
    style={{ width: '100%', aspectRatio: '16 / 9' }} />
}

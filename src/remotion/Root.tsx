import React from 'react';
import { Composition } from 'remotion';
import {
  NoticeVideo,
  VIDEO_DURATION_FRAMES,
  VIDEO_FPS,
  VIDEO_HEIGHT,
  VIDEO_WIDTH,
} from './NoticeVideo';
import { PRESET_NOTICES } from '../data/presets';

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="NoticeVideo"
      component={NoticeVideo}
      durationInFrames={VIDEO_DURATION_FRAMES}
      fps={VIDEO_FPS}
      width={VIDEO_WIDTH}
      height={VIDEO_HEIGHT}
      defaultProps={{
        notice: PRESET_NOTICES[0],
      }}
    />
  );
};

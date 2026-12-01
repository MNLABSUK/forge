import { ArrayBufferTarget, Muxer } from 'mp4-muxer';

const CODEC = 'avc1.420028';

function even(value) {
  return value - (value % 2);
}

export async function encodeMp4(canvas, { frames, fps, width, height, drawFrame, onProgress }) {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    throw new Error('This browser cannot write an MP4');
  }

  const videoWidth = even(width);
  const videoHeight = even(height);
  const bitrate = 4_000_000;
  const config = {
    codec: CODEC,
    width: videoWidth,
    height: videoHeight,
    bitrate,
    framerate: fps,
    latencyMode: 'quality',
    avc: { format: 'avc' },
  };
  const support = await VideoEncoder.isConfigSupported(config);
  if (!support.supported) throw new Error('This browser cannot write an MP4');

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    fastStart: 'in-memory',
    firstTimestampBehavior: 'offset',
    video: {
      codec: 'avc',
      width: videoWidth,
      height: videoHeight,
    },
  });

  let encoderError = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (error) => {
      encoderError = error;
    },
  });
  encoder.configure(config);

  const frameDuration = Math.round(1_000_000 / fps);
  try {
    for (let index = 0; index < frames; index += 1) {
      drawFrame(index);
      const frame = new VideoFrame(canvas, {
        timestamp: index * frameDuration,
        duration: frameDuration,
      });
      encoder.encode(frame, { keyFrame: index % fps === 0 });
      frame.close();
      if (encoderError) throw encoderError;
      if (onProgress) onProgress(index + 1, frames);
      if (index % 6 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
    }
    await encoder.flush();
    if (encoderError) throw encoderError;
    muxer.finalize();
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }

  return new Blob([target.buffer], { type: 'video/mp4' });
}

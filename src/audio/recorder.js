// Record the audio of a browser tab (or the screen) using the screen-share
// picker. The video track is thrown away straight away; only sound is kept.

const MIME_CANDIDATES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];

export class RecorderError extends Error {}

/** First audio format this browser can record, or '' to let it choose. */
export function pickMimeType(isSupported) {
  return MIME_CANDIDATES.find((type) => isSupported(type)) ?? '';
}

/** File extension for a recorded MIME type. */
export function extensionFor(mimeType) {
  if (mimeType.includes('mp4')) return 'm4a';
  if (mimeType.includes('ogg')) return 'ogg';
  return 'webm';
}

export function canRecordTabAudio(nav = globalThis.navigator) {
  return Boolean(nav?.mediaDevices?.getDisplayMedia) && typeof globalThis.MediaRecorder === 'function';
}

/**
 * Ask the user to pick a tab, then start recording its audio.
 * @param {{ onStop: (file: File) => void, onError: (message: string) => void }} handlers
 * @returns {Promise<{ stop: () => void }>}
 */
export async function startTabRecording({ onStop, onError }) {
  if (!canRecordTabAudio()) {
    throw new RecorderError('Recording a tab needs Chrome or Edge on a computer.');
  }

  let stream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
  } catch (error) {
    if (error?.name === 'NotAllowedError') throw new RecorderError('Recording was cancelled.');
    throw new RecorderError('Couldn’t start recording. Try again in Chrome or Edge.');
  }

  const stopAll = () => stream.getTracks().forEach((t) => t.stop());
  const audioTracks = stream.getAudioTracks();
  stream.getVideoTracks().forEach((t) => t.stop());
  if (audioTracks.length === 0) {
    stopAll();
    throw new RecorderError('No sound was shared. Pick a tab and turn on “Also share tab audio”.');
  }

  const mimeType = pickMimeType((t) => MediaRecorder.isTypeSupported(t));
  const recorder = new MediaRecorder(new MediaStream(audioTracks), mimeType ? { mimeType } : undefined);
  const chunks = [];

  recorder.ondataavailable = (e) => e.data.size > 0 && chunks.push(e.data);
  recorder.onerror = () => {
    stopAll();
    onError('Recording stopped because of an error.');
  };
  recorder.onstop = () => {
    stopAll();
    const type = recorder.mimeType || mimeType || 'audio/webm';
    if (chunks.length === 0) {
      onError('Nothing was recorded. Make sure the tab is playing sound.');
      return;
    }
    const stamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    onStop(new File(chunks, `Recording ${stamp}.${extensionFor(type)}`, { type }));
  };

  // Clicking the browser's own "Stop sharing" bar also ends the recording.
  audioTracks[0].addEventListener('ended', () => recorder.state !== 'inactive' && recorder.stop());
  recorder.start(1000);

  return {
    stop: () => recorder.state !== 'inactive' && recorder.stop(),
  };
}

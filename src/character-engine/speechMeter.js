const unit = value => Math.min(1, Math.max(0, value));

// About 20 ms of audio. Short enough to follow consonants, long enough to
// measure several cycles of voiced speech. Reuse buffers across frames.
export function speechMeter(analyser) {
  analyser.fftSize = 1024;
  analyser.smoothingTimeConstant = 0.35;
  const samples = new Uint8Array(analyser.fftSize);
  const spectrum = new Float32Array(analyser.frequencyBinCount);
  const hz = analyser.context.sampleRate / analyser.fftSize;
  return () => {
    analyser.getByteTimeDomainData(samples);
    let sum = 0;
    for (const sample of samples) sum += ((sample - 128) / 128) ** 2;
    const energy = unit((Math.sqrt(sum / samples.length) - 0.006) * 5);
    if (!energy) return { energy: 0, rounding: 0 };

    // Lower resonances favor a narrower mouth. This is a visual estimate,
    // never a phoneme label or a replacement for actual viseme cues.
    analyser.getFloatFrequencyData(spectrum);
    let low = -100, high = -100;
    for (let i = Math.ceil(300 / hz); i * hz < 3400 && i < spectrum.length; i++) {
      if (i * hz < 950) low = Math.max(low, spectrum[i]);
      else high = Math.max(high, spectrum[i]);
    }
    return { energy, rounding: unit((low - high - 13) / 18) };
  };
}

// Lesson players own their audio. Tap a copy of the playing track so that
// closing the teacher can never mute or redirect the lesson itself.
export function lessonMeter() {
  let media, stream, context, measure;
  function dispose() {
    stream?.getTracks().forEach(track => track.stop());
    context?.close().catch(() => {});
    media = stream = context = measure = null;
  }
  function read(element) {
    if (element !== media) {
      dispose();
      media = element;
      if (!element?.captureStream || !window.AudioContext) return null;
      try {
        stream = element.captureStream();
        stream.getVideoTracks().forEach(track => track.stop());
        if (!stream.getAudioTracks().length) return null;
        context = new AudioContext();
        const analyser = context.createAnalyser();
        context.createMediaStreamSource(stream).connect(analyser);
        measure = speechMeter(analyser);
        context.resume().catch(() => {});
      } catch {
        dispose();
        media = element;
      }
    }
    return context?.state === "running" ? measure() : null;
  }
  return { read, dispose };
}

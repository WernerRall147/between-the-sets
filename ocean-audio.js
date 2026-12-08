export function createOceanAudio() {
  let context, source, filter, gain;
  let enabled = false;
  let playing = false;
  function setLevel() {
    if (!context) return;
    gain.gain.setTargetAtTime(enabled && playing ? .12 : 0, context.currentTime, .2);
  }
  async function toggle(isPlaying) {
    if (!context) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) throw new Error('Web Audio is not supported');
      context = new AudioContext();
      const buffer = context.createBuffer(1, context.sampleRate * 6, context.sampleRate);
      const data = buffer.getChannelData(0);
      let brown = 0;
      for (let i = 0; i < data.length; i++) {
        brown = (brown + (Math.random() * 2 - 1) * .02) / 1.02;
        data[i] = brown * 3.5;
      }
      source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 600;
      gain = context.createGain();
      gain.gain.value = 0;
      source.connect(filter).connect(gain).connect(context.destination);
      source.start();
    }
    if (context.state === 'suspended') await context.resume();
    enabled = !enabled;
    playing = isPlaying;
    setLevel();
    return enabled;
  }
  return {
    toggle,
    setPlaying(value) { playing = value; setLevel(); },
    update(state) {
      if (!context || !enabled || !playing) return;
      const swell = .5 + .5 * Math.sin(state.elapsed * .65);
      filter.frequency.setTargetAtTime(380 + swell * 620 + state.player.speed * 90, context.currentTime, .3);
      gain.gain.setTargetAtTime(.07 + swell * .06, context.currentTime, .3);
    },
    dispose() {
      source?.stop();
      if (context && context.state !== 'closed') context.close().catch(error => console.warn('Audio cleanup:', error));
    }
  };
}

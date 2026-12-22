/**
 * Description: Bell sounds for the party page, made in the browser so there are no audio files.
 * Author:      Alex
 * @packageDocumentation
 */
let context: AudioContext | null = null;
/** Plays one bell note. Browsers only allow sound after a click, so failures are ignored. */
function ring(frequency: number, volume: number, length: number, delay = 0) {
  try {
    context ??= new AudioContext();
    void context.resume();
    const start = context.currentTime + delay;
    // a second, higher tone that isn't in tune is what makes a note sound like metal
    for (const [ratio, share] of [
      [1, 1],
      [2.76, 0.35],
    ]) {
      const tone = context.createOscillator(),
        gain = context.createGain();
      tone.frequency.value = frequency * ratio;
      gain.gain.setValueAtTime(volume * share, start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
      tone.connect(gain).connect(context.destination);
      tone.start(start);
      tone.stop(start + length);
    }
  } catch {
    // no sound is fine
  }
}
/** Plays the short jingle of the bell brushing past a person. */
export const tick = () => ring(2100 + Math.random() * 500, 0.03, 0.09);
/** Plays when the wreath stops on someone. */
export const land = () => [1319, 1568].forEach((f, i) => ring(f, 0.09, 1.1, i * 0.13));
/** Plays when the gift box opens. */
export const cheer = () => [1047, 1319, 1568, 2093].forEach((f, i) => ring(f, 0.09, 1.4, i * 0.09));

// Chooses which teacher clip plays. Every clip starts and ends in the same
// rest pose, so a clip that finishes can hand over to any other.
//   idle   – breathing and blinking, hands resting (loops while silent)
//   talk1-3 – explaining with hands, mouth moving (while the voice plays)
//   point  – points to her side (when the teacher points at the page)
//   nod    – smiles and nods (after an answer, or to encourage)
// Pure and clock-driven so it can be tested without a browser.

export const CLIPS = ["idle", "talk1", "talk2", "talk3", "point", "nod"];
export const TALK_CLIPS = ["talk1", "talk2", "talk3"];

const QUIET_AFTER = 0.6; // seconds of silence before she counts as not speaking
const LET_FINISH = 1.2; // a talking clip this close to its end may finish on its own
const FADE = { start: 0.25, stop: 0.35, point: 0.25, next: 0.12 };

export class VideoDirector {
  constructor({ random = Math.random } = {}) {
    this.random = random;
    this.clip = "idle";
    this.speaking = false;
    this.lastVoice = -Infinity;
    this.pending = null;
    this.lastTalk = null;
  }

  setSpeech(playing, time) {
    if (playing) this.lastVoice = time;
  }

  // "point" interrupts what she is doing; "nod" waits for the current clip.
  request(gesture) {
    if (gesture === "point" || gesture === "nod") this.pending = gesture;
  }

  pickTalk() {
    const options = TALK_CLIPS.filter((clip) => clip !== this.lastTalk);
    this.lastTalk = options[Math.min(options.length - 1, Math.floor(this.random() * options.length))];
    return this.lastTalk;
  }

  // remaining: seconds left in the playing clip; ended: it has finished.
  // Returns { clip, fade } when another clip (or the same one again) should start.
  update(time, { remaining = Infinity, ended = false } = {}) {
    const wasSpeaking = this.speaking;
    this.speaking = time - this.lastVoice < QUIET_AFTER;
    const talking = TALK_CLIPS.includes(this.clip);
    let next = null, fade = FADE.next;

    if (this.pending === "point" && this.clip !== "point") {
      next = "point"; fade = FADE.point; this.pending = null;
    } else if (this.speaking && !talking && this.clip !== "point") {
      next = this.pickTalk(); fade = FADE.start;
    } else if (!this.speaking && wasSpeaking && talking) {
      // The answer is over: smile and nod, now if the clip has a while to go.
      if (remaining > LET_FINISH) { next = "nod"; fade = FADE.stop; } else this.pending = "nod";
    } else if (ended) {
      if (this.speaking) next = this.pickTalk();
      else if (this.pending === "nod") { next = "nod"; this.pending = null; }
      else next = "idle";
    }

    if (!next) return null;
    this.clip = next;
    return { clip: next, fade };
  }
}

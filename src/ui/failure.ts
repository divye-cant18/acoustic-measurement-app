/* Why a reading failed, in plain words: what went wrong, and what to do about it. The measurement engines
   (js/measurement/analysis.js, js/services/processing.js, js/services/measurement.js, js/measurement/audio-io.js) give an
   exact, technical reason, which is what the project and the report keep. The screens show these words instead, with
   the exact reason one click away (FailureNote, src/ui/blocks.tsx).
   Read from the reason's own opening words, so saved projects are covered too. A reason not listed here is shown as it is:
   nothing is hidden or guessed. tests/failure-messages.html checks every reason the engines can give. */
export interface Failure { title: string; fix: string; known: boolean }

const AGAIN = 'then measure again.';
const EFFECTS = 'switch off sound effects and microphone enhancements in the computer\'s sound settings';

// [how the technical reason starts, what went wrong, what to do]
const WORDS: [RegExp, string, string][] = [
  // The recording as a whole (analysis.js, audio-io.js)
  [/^The recording is corrupted/, 'The recording was damaged.', 'Measure again. If it happens again, reload the page.'],
  [/^The recording is incomplete|^The microphone stopped/, 'The microphone stopped during the test.', `Check that no other app is using it, ${AGAIN}`],
  [/^No sound reached the microphone/, 'The microphone heard nothing.', `Check that it is switched on, not muted and not covered, ${AGAIN}`],
  [/^The microphone input was overloaded/, 'The test sound was too loud.', `Turn the volume down a little, ${AGAIN}`],
  [/^The test signal was only/, 'The test sound was too quiet.', `Turn the volume up and disconnect headphones and Bluetooth, ${AGAIN}`],
  [/^The test signal could not be found/, 'The microphone did not hear the test sound.', `Disconnect headphones and Bluetooth, so the sound comes from this laptop, ${AGAIN}`],
  [/^The arrival of the test signal/, 'The test sound was not clear enough.', `Keep the room quiet, ${AGAIN}`],
  [/^The recording ended too soon/, 'The recording was too short.', `Choose a longer take, ${AGAIN}`],
  [/^The measurement was interrupted/, 'The measurement was interrupted.', `Keep this page open in front, ${AGAIN}`],
  [/^The selected sound output/, 'The chosen speaker could not be used.', 'Choose another sound output in Measurement Setup.'],
  // What the device did to the sound (processing.js)
  [/^The browser kept/, 'The browser changed the sound while recording.', `Use Chrome, Edge or Firefox on a computer and ${EFFECTS}, ${AGAIN}`],
  [/^While the test signal played/, 'The laptop turned its microphone down during the test.', `To stop this, ${EFFECTS}, ${AGAIN}`],
  [/^The background was [\d.]+ dB/, 'The background sound changed during the test.', `Wait until the room is steady, ${AGAIN} If it happens again, ${EFFECTS}.`],
  [/^(A gap in the|A click in the|Audio the browser counted lost|The test signal arrived)/, 'There was a skip or a click in the recording.', `Close other apps and tabs and keep the laptop still, ${AGAIN} If it happens again, ${EFFECTS}.`],
  [/^(The decay is cut off|T30 is [\d.]+ % shorter)/, 'The sound was cut off before it faded.', `The laptop may be removing quiet sounds: ${EFFECTS}, ${AGAIN}`],
  // The room (processing.js, analysis.js)
  [/^Sounds during the take/, 'There was noise during the test, such as talking or movement.', `Keep everyone quiet and still, ${AGAIN}`],
  [/^(This room echoes longer|This band rings longer)/, 'This room echoes for longer than the recording.', 'Choose the longest take and measure again, or try another spot.'],
  [/^(The decay is not a straight line|T30 is [\d.]+ % longer)/, 'The sound did not fade evenly here.', 'Measure again, or try another spot in the room.'],
  [/^The decay is too short/, 'The sound faded too quickly to measure.', 'Measure again, or try another spot in the room.'],
  [/^Outside the test signal/, 'This microphone does not pick up enough of the sound.', `Disconnect Bluetooth headsets and use the laptop's own microphone, ${AGAIN}`],
  [/^(Only [\d.]+ dB of the room|The room's decay did not reach|The response does not rise|The recorded response is too short|No decay could be fitted|Make the room quieter|This was a \d+ s take)/,
    'The room was too noisy, or the test sound too quiet.', `Switch off fans and AC, close the doors and turn the volume up, ${AGAIN}`],
];

export function failure(reason: string | null | undefined): Failure {
  const full = String(reason || '').trim();
  if (!full) return { title: 'This reading did not work.', fix: 'Please measure again.', known: false };
  // "Only 1 of the 6 bands could be measured (at least 3 are needed). 1000 Hz: …": the cause follows.
  const cause = full.replace(/^Only \d+ of the \d+ bands could be measured \([^)]*\)\.\s*/, '').replace(/^\d+ Hz:\s*/, '');
  const hit = WORDS.find(([re]) => re.test(cause));
  // The engine worked out that a longer take could help: said as well.
  if (hit && /This was a \d+ s take/.test(full)) return { title: hit[1], fix: hit[2].replace(` ${AGAIN}`, ` ${AGAIN} A longer take can also help.`), known: true };
  return hit ? { title: hit[1], fix: hit[2], known: true } : { title: full, fix: '', known: false };
}

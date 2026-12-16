/* Step 7 · Acoustic Assessment — how does the measured room compare with the target?
   Target, measured values and the verdict stay separate things on screen. The room is judged by its AVERAGE RT60 and by
   nothing else (AM.derive.assessment, AM.services.evaluation): the average over the bands its target is set for (for a
   meeting room under DIN 18041, 250 Hz–2 kHz) within the target passes the room. No single band passes or fails it, and
   none is warned about; each band's value is in the technical details, as part of the average. With fewer than three
   bands measured there is no average: the room is not assessed and the step says why.
   The screen is drawn by the interface (src/screens/Assessment.tsx). */
(function (AM) {
  'use strict';
  const W = AM.workflow;

  W.define('assessment', {
    canContinue: p => {
      const a = AM.derive.assessment(p);
      if (!a) return { ok: false, reason: 'Assessment needs a target and a valid measurement.' };
      return a.available ? { ok: true } : { ok: false, reason: a.blocked };
    },
  });
})(window.AM);

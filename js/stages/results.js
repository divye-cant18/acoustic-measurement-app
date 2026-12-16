/* Step 6 · Results — the room as measured: its RT60, the average over the bands its target is set for, from every
   measuring position. Measured values only. The target is compared in the next step, not here.
   The room's values are the average over the valid positions, band by band (AM.derive.room, AM.services.spatial). The RT60
   is the average of those bands (AM.derive.summaryRT60, e.g. 250 Hz–2 kHz for a meeting room under DIN 18041), as soon as
   three of them have a value: the 3-band rule (AM.services.rt60Average). Each band's value, each position's and the decay
   curves are in the technical details; a band no position could support shows "Not reliable" there, never a value.
   At least two valid positions are needed to continue (AM.services.spatial.MIN_POSITIONS). 1000 Hz stays marked as the
   reference band; a take is valid with at least three bands (services/processing.js).
   The screen is drawn by the interface (src/screens/Results.tsx); this file keeps the step's check and actions. */
(function (AM) {
  'use strict';
  const W = AM.workflow, S = AM.store;

  W.define('results', {
    // A completed session: at least two valid positions (AM.services.spatial.MIN_POSITIONS).
    canContinue: p => {
      if (!AM.derive.measured(p)) return { ok: false, reason: 'There is no valid measurement yet.' };
      const s = AM.derive.positions(p);
      return s.complete ? { ok: true } : { ok: false, reason: `Measure at least ${s.required} positions: ${s.count} ${s.count === 1 ? 'is' : 'are'} measured. Next: ${s.next}.` };
    },
    continueLabel: 'Assess against target',
    actions: {
      band: (ctx, v) => S.ui({ band: Number(v) }),
      processLatest: () => S.go('processing'),
      // The next position without a valid take, selected for the next take, then Acoustic Measurement.
      nextPosition: ctx => { const nx = AM.derive.positions(ctx.project).next; if (nx) S.update(pp => { pp.setup.position = nx; }); S.go('measure'); },
      // A position chosen to be measured again (as often as wanted), selected for the next take, then Acoustic Measurement.
      // Nothing measured changes until a new valid take there replaces the one in use.
      remeasure: (ctx, v) => { if (AM.demo.POSITIONS.some(x => x.id === v)) S.update(pp => { pp.setup.position = v; }); S.go('measure'); },
      copyDiagnostics: async ctx => {
        const d = AM.derive.diagnostics(ctx.project);
        if (!d) return;
        const text = JSON.stringify(d, null, 2);
        let ok = false;
        try { await navigator.clipboard.writeText(text); ok = true; } catch (e) {
          // Without the clipboard permission (or on http): the classic copy of a selected text field.
          const ta = document.createElement('textarea');
          ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
          document.body.appendChild(ta); ta.select();
          try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
          ta.remove();
        }
        S.toast(ok ? 'Diagnostics copied. Paste them into an email or message.' : 'This browser did not allow copying. Nothing was copied.');
      },
    },
  });
})(window.AM);

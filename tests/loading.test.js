import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  feedingTargets,
  startLoading,
  addReading,
  correctReading,
  undoLastReading,
  completeStep,
  reopenStep,
  startTimer,
  stopTimer,
  reassignToNextStep,
  evaluateLoading,
  currentStepId,
  classify,
  summarizeLoading,
  loadingEndedAt,
  openDraftHint,
  decreasedScaleReading,
  timerProgress,
} from '../src/core/index.js';
import { feeds, lactatingRation, heiferRation, heiferGrassItem } from './fixtures.js';

const close = (actual, expected, eps = 1e-6) =>
  assert.ok(Math.abs(actual - expected) <= eps, `erwartet ${expected}, erhalten ${actual}`);

// Fortlaufende Zeitpunkte: jede Schaufel 75 s später
let clock = Date.parse('2026-10-09T06:00:00Z');
const at = (seconds = 75) => new Date((clock += seconds * 1000)).toISOString();
let n = 0;
const id = () => `r${++n}`;

function setup(scaleMode, ration = lactatingRation(), animalCount = 60) {
  const targets = feedingTargets(ration, feeds, { animalCount });
  return { ration, targets, session: startLoading({ scaleMode }) };
}

const step = (evaluation, stepId) => {
  const s = evaluation.steps.find((x) => x.stepId === stepId);
  assert.ok(s, `Schritt ${stepId} fehlt`);
  return /** @type {any} */ (s);
};

test('Vorschlagsregeln: jede Zeile der Tabelle (Toleranz 5 %, Soll 1000 kg)', () => {
  const fixed = { min: 1000, max: 1000 };
  assert.equal(classify(900, fixed, 0.05), 'continue');          // mehr als 5 % unter Soll
  assert.equal(classify(960, fixed, 0.05), 'completeOrTopUp');   // bis 5 % unter Soll
  assert.equal(classify(950, fixed, 0.05), 'completeOrTopUp');   // genau 5 % darunter
  assert.equal(classify(1000, fixed, 0.05), 'nextOrCorrect');    // Soll erreicht
  assert.equal(classify(1040, fixed, 0.05), 'nextOrCorrect');    // bis 5 % über Soll
  assert.equal(classify(1060, fixed, 0.05), 'overload');         // mehr als 5 % über Soll
});

test('Vorschlagsregeln mit Waagenschritt: genau bis zur gerundeten Anzeige geladen ist erreicht, auch bei kleinen Mengen (Nutzertest 26.12.2026)', () => {
  const t = (kg) => ({ min: kg, max: kg });
  assert.equal(classify(20, t(18.9), 0.05, 5), 'nextOrCorrect');  // „Laden bis 20 kg“, +5,8 %
  assert.equal(classify(15, t(12.6), 0.05, 5), 'nextOrCorrect');  // „Laden bis 15 kg“, +19 %
  assert.equal(classify(10, t(12.4), 0.05, 5), 'nextOrCorrect');  // „Laden bis 10 kg“, −19 %
  assert.equal(classify(20, t(12.6), 0.05, 5), 'overload');       // eine Stufe mehr als angezeigt
  assert.equal(classify(5, t(12.6), 0.05, 5), 'continue');
  assert.equal(classify(20, t(18.9), 0.05), 'overload');          // Feinwaage: genau wie bisher
});

test('Vorschlagsregeln mit Waagenschritt: ein Rest unter dem halben Schritt gilt als erreicht', () => {
  const fixed = { min: 830.68, max: 830.68 };
  assert.equal(classify(830, fixed, 0.05, 5), 'nextOrCorrect');   // 0,68 kg Rest: die Waage zeigt es nicht an
  assert.equal(classify(828.2, fixed, 0.05, 5), 'nextOrCorrect'); // knapp unter 2,5 kg Rest
  assert.equal(classify(825, fixed, 0.05, 5), 'completeOrTopUp'); // 5,68 kg Rest: nachladen möglich
  assert.equal(classify(830, fixed, 0.05), 'completeOrTopUp');    // ohne Waagenschritt wie bisher
  // Bereich: nahe der Obergrenze wie an der Obergrenze
  assert.equal(classify(698, { min: 500, max: 700 }, 0.05, 5), 'nextOrCorrect');
  assert.equal(classify(640, { min: 500, max: 700 }, 0.05, 5), 'completeOrTopUp');
});

test('evaluateLoading nutzt den Waagenschritt der Beladung, nicht bei der Feinwaage', () => {
  const ration = lactatingRation();
  const targets = feedingTargets(ration, feeds, { animalCount: 60, refusalAllowance: 0.06, hours: 24 });
  let session = startLoading({ scaleMode: 'perStep', scaleStep: 5 });
  // Frischhaltekonzentrat (Feinwaage, 3,5 kg): 3,4 kg sind nicht „erreicht“, obwohl unter dem halben Waagenschritt
  session = addReading(session, ration, { id: 'r1', stepId: 's2', value: 3.4, at: '2026-11-29T07:00:00.000Z' });
  assert.equal(step(evaluateLoading(session, ration, feeds, targets), 's2').suggestion, 'completeOrTopUp');
});

test('Vorschlagsregeln bei einem Bereich: der Bereich gilt als Soll', () => {
  const range = { min: 500, max: 700 };
  assert.equal(classify(400, range, 0.05), 'continue');
  assert.equal(classify(480, range, 0.05), 'completeOrTopUp');
  assert.equal(classify(640, range, 0.05), 'completeOrTopUp');
  assert.equal(classify(700, range, 0.05), 'nextOrCorrect');
  assert.equal(classify(730, range, 0.05), 'nextOrCorrect');
  assert.equal(classify(740, range, 0.05), 'overload');
});

/** Lädt den Referenzfall Schaufel für Schaufel; values = Eingaben je Schritt in Reihenfolge */
function loadReference(scaleMode) {
  let { ration, targets, session } = setup(scaleMode);
  const cumulative = scaleMode === 'cumulative';
  // s1 Grassilage 500–700 kg: zwei Schaufeln
  session = addReading(session, ration, { id: id(), value: 320, at: at() });
  session = addReading(session, ration, { id: id(), value: 640, at: at() });
  session = completeStep(session, ration, 's1', at(5));
  // s2 Frischhaltekonzentrat auf der Feinwaage
  session = addReading(session, ration, { id: id(), kind: 'direct', value: 3.55, at: at() });
  session = completeStep(session, ration, 's2', at(5));
  // s3 Grassilage Rest: insgesamt 1871 kg
  session = addReading(session, ration, { id: id(), value: cumulative ? 643.55 + 900 : 900, at: at() });
  session = addReading(session, ration, { id: id(), value: cumulative ? 643.55 + 1871 : 1871, at: at() });
  session = completeStep(session, ration, 's3', at(5));
  // s4 Pressschnitzel 885 kg, s5 Ausgleichsfutter 235 kg
  session = addReading(session, ration, { id: id(), value: cumulative ? 2514.55 + 885 : 885, at: at() });
  session = completeStep(session, ration, 's4', at(5));
  session = addReading(session, ration, { id: id(), value: cumulative ? 3399.55 + 235 : 235, at: at() });
  session = completeStep(session, ration, 's5', at(5));
  return { ration, targets, session };
}

for (const scaleMode of /** @type {const} */ (['cumulative', 'perStep'])) {
  test(`Referenz-Testfall Schaufel für Schaufel (${scaleMode})`, () => {
    const { ration, targets, session } = loadReference(scaleMode);
    const e = evaluateLoading(session, ration, feeds, targets);

    close(step(e, 's1').actualFmKg, 640);
    assert.equal(step(e, 's1').suggestion, 'completeOrTopUp');
    assert.equal(step(e, 's1').inRange, true, '640 kg liegen im Bereich 500–700 kg');
    assert.equal(step(e, 's4').inRange, false, 'festes Soll hat keinen Bereich');
    close(step(e, 's2').actualFmKg, 3.55);
    assert.equal(step(e, 's2').fineScale, true);
    // Rest-Soll richtet sich nach den 640 kg aus Schritt 1
    close(step(e, 's3').target.fmKg, 2358 * 1.06 - 640);
    close(step(e, 's3').actualFmKg, 1871);
    assert.equal(step(e, 's3').suggestion, 'nextOrCorrect');
    close(step(e, 's4').actualFmKg, 885);
    assert.equal(step(e, 's4').suggestion, 'completeOrTopUp');
    close(step(e, 's5').actualFmKg, 235);
    assert.equal(step(e, 's5').suggestion, 'nextOrCorrect');

    // Summen wie in der alten App: Gras 2511 kg, gesamt 3634,55 kg FM
    close(e.totalsByFeed.gras2.fmKg, 2511);
    close(e.totalFmKg, 3634.55);
    close(e.totalsByFeed.gras2.dmKg, 2511 * 0.285);
    assert.equal(e.warnings.length, 0);
    assert.equal(e.currentStepId, 's6');
  });
}

test('Einfache Waage: Wagen ist vor dem Laden nicht leer', () => {
  const { ration, targets } = setup('cumulative');
  let session = startLoading({ scaleMode: 'cumulative', startReading: 120 });
  session = addReading(session, ration, { id: id(), value: 760, at: at() });
  close(step(evaluateLoading(session, ration, feeds, targets), 's1').actualFmKg, 640);
});

test('Sinkender Waagenstand wird als Warnung gemeldet', () => {
  let { ration, targets, session } = setup('cumulative');
  session = addReading(session, ration, { id: 'a', value: 640, at: at() });
  session = addReading(session, ration, { id: 'b', value: 600, at: at() });
  const e = evaluateLoading(session, ration, feeds, targets);
  assert.deepEqual(e.warnings, [{ readingId: 'b', code: 'scaleDecreased' }]);
});

test('Sinkender Waagenstand wird vor dem Eintragen erkannt (Feinwaage nicht)', () => {
  let { ration, session } = setup('cumulative');
  assert.equal(decreasedScaleReading(session, { stepId: 's1', value: 640 }), undefined);
  session = addReading(session, ration, { id: 'a', value: 640, at: at(), stepId: 's1' });
  assert.equal(decreasedScaleReading(session, { stepId: 's1', value: 600 }), 640);
  assert.equal(decreasedScaleReading(session, { stepId: 's1', value: 640 }), undefined);
  assert.equal(decreasedScaleReading(session, { stepId: 's1', value: 5, kind: 'direct' }), undefined);
  // Einfache Waage je Schritt: Bezug ist der letzte Stand in diesem Schritt
  let p = setup('perStep');
  p.session = addReading(p.session, p.ration, { id: 'p1', value: 300, at: at(), stepId: 's1' });
  assert.equal(decreasedScaleReading(p.session, { stepId: 's1', value: 250 }), 300);
});

test('Korrektur mitten in der Beladung: Rest-Soll folgt dem korrigierten Wert', () => {
  let { ration, targets, session } = setup('cumulative');
  session = addReading(session, ration, { id: 'k1', value: 320, at: at() });
  session = addReading(session, ration, { id: 'k2', value: 650, at: at() });
  session = completeStep(session, ration, 's1', at());
  close(step(evaluateLoading(session, ration, feeds, targets), 's3').target.fmKg, 2358 * 1.06 - 650);
  session = correctReading(session, 'k2', 640);
  close(step(evaluateLoading(session, ration, feeds, targets), 's3').target.fmKg, 2358 * 1.06 - 640);
});

test('Rückgängig entfernt die letzte Eingabe', () => {
  let { ration, targets, session } = setup('cumulative');
  session = addReading(session, ration, { id: 'u1', value: 320, at: at() });
  session = addReading(session, ration, { id: 'u2', value: 640, at: at() });
  session = undoLastReading(session);
  close(step(evaluateLoading(session, ration, feeds, targets), 's1').actualFmKg, 320);
});

test('Nachladen nach dem Abschließen: Schritt wieder öffnen', () => {
  let { ration, session } = setup('cumulative');
  session = addReading(session, ration, { id: id(), value: 480, at: at() });
  session = completeStep(session, ration, 's1', at());
  assert.equal(currentStepId(session, ration), 's2');
  session = reopenStep(session, 's1');
  assert.equal(currentStepId(session, ration), 's1');
});

for (const scaleMode of /** @type {const} */ (['cumulative', 'perStep'])) {
  test(`Vergessen umzuschalten: Schaufel wird dem nächsten Schritt zugeordnet (${scaleMode})`, () => {
    const cumulative = scaleMode === 'cumulative';
    let { ration, targets, session } = loadReference(scaleMode);
    // Pressschnitzel und Ausgleichsfutter noch einmal neu: Schritte s4 und s5 zurücksetzen
    session = { ...session, readings: session.readings.slice(0, -2), steps: { ...session.steps, s4: {}, s5: {} } };
    session = addReading(session, ration, { id: 'p1', value: cumulative ? 2514.55 + 450 : 450, at: at() });
    session = addReading(session, ration, { id: 'p2', value: cumulative ? 2514.55 + 880 : 880, at: at() });
    // Ausgleichsfutter geladen, aber noch bei Pressschnitzel eingetippt
    session = addReading(session, ration, { id: 'p3', value: cumulative ? 2514.55 + 1115 : 1115, at: at() });
    let e = evaluateLoading(session, ration, feeds, targets);
    assert.equal(step(e, 's4').suggestion, 'overload');
    assert.equal(step(e, 's4').canReassign, true);

    session = reassignToNextStep(session, ration, 'p3', at(5));
    e = evaluateLoading(session, ration, feeds, targets);
    close(step(e, 's4').actualFmKg, 880);
    assert.equal(step(e, 's4').done, true);
    close(step(e, 's5').actualFmKg, 235);
    assert.equal(e.currentStepId, 's5');
    close(e.totalsByFeed.af.fmKg, 235);
  });
}

test('Überladung in einer einzigen Schaufel bietet kein Umbuchen an', () => {
  let { ration, targets, session } = setup('perStep');
  session = completeStep(addReading(session, ration, { id: id(), value: 640, at: at() }), ration, 's1', at());
  session = completeStep(addReading(session, ration, { id: id(), kind: 'direct', value: 3.5, at: at() }), ration, 's2', at());
  session = completeStep(addReading(session, ration, { id: id(), value: 1860, at: at() }), ration, 's3', at());
  session = addReading(session, ration, { id: id(), value: 1100, at: at() });
  const s4 = step(evaluateLoading(session, ration, feeds, targets), 's4');
  assert.equal(s4.suggestion, 'overload');
  assert.equal(s4.canReassign, false);
});

test('Freie Kategorie-Position: mehrfacher Wechsel zwischen Hauptsilo und Ballensilage', () => {
  const ration = heiferRation();
  const targets = feedingTargets(ration, feeds, { animalCount: 30 });
  let session = startLoading({ scaleMode: 'cumulative' });
  session = addReading(session, ration, { id: 'h1', value: 400, at: at(), feedId: 'ecken' });   // 112 kg TM
  session = addReading(session, ration, { id: 'h2', value: 700, at: at(), feedId: 'ballen' });  // 120 kg TM
  session = addReading(session, ration, { id: 'h3', value: 800, at: at(), feedId: 'ecken' });   // 28 kg TM
  let e = evaluateLoading(session, ration, feeds, targets);
  let r1 = step(e, 'r1');
  close(r1.actualDmKg, 260);
  close(r1.category.remainingDmKg, 40);
  close(r1.category.remainingFmByFeed.ballen, 100);
  close(r1.category.remainingFmByFeed.ecken, 40 / 0.28);
  assert.equal(r1.suggestion, 'continue');

  // Ohne Angabe gilt das zuletzt gewählte Futtermittel; hier ausdrücklich Ballensilage
  session = addReading(session, ration, { id: 'h4', value: 900, at: at(), feedId: 'ballen' });  // 40 kg TM
  e = evaluateLoading(session, ration, feeds, targets);
  r1 = step(e, 'r1');
  close(r1.actualDmKg, 300);
  assert.equal(r1.suggestion, 'nextOrCorrect');
  close(r1.byFeed.ecken.fmKg, 500);
  close(r1.byFeed.ballen.fmKg, 400);

  session = completeStep(session, ration, 'r1', at());
  session = addReading(session, ration, { id: 'h5', value: 925, at: at() });
  e = evaluateLoading(session, ration, feeds, targets);
  close(step(e, 'r2').actualFmKg, 25);
  close(e.totalFmKg, 925);
});

test('Ohne Futtermittelangabe gilt das zuletzt gewählte der Kategorie-Position', () => {
  const ration = heiferRation();
  let session = startLoading({ scaleMode: 'cumulative' });
  session = addReading(session, ration, { id: 'x1', value: 300, at: at(), feedId: 'ballen' });
  session = addReading(session, ration, { id: 'x2', value: 500, at: at() });
  assert.equal(session.readings[1].feedId, 'ballen');
  assert.throws(() => addReading(session, ration, { id: 'x3', value: 600, at: at(), feedId: 'stroh' }));
});

test('Kategorie-Position meldet überschrittene Höchst- und fehlende Mindestmengen', () => {
  const ration = heiferRation();
  ration.items[0] = heiferGrassItem(); // Grassilage 600 kg TM, Reste max. 100, 3. Schnitt min. 200
  ration.sequence.steps[0] = { kind: 'load', id: 'r1', itemId: 'i-grassilage', quantity: { type: 'fixed' } };
  const targets = feedingTargets(ration, feeds, { animalCount: 30 });
  let session = startLoading({ scaleMode: 'cumulative' });
  session = addReading(session, ration, { id: 'm1', value: 300, at: at(), feedId: 'reste' }); // 105 kg TM
  const notes = step(evaluateLoading(session, ration, feeds, targets), 'r1').category.notes;
  assert.deepEqual(notes.map((x) => `${x.feedId}:${x.code}`).sort(), ['gras3:minMissing', 'reste:maxExceeded']);
});

test('Anweisung muss bestätigt werden, bevor weiter geladen wird; Zeitschritt wird gemessen', () => {
  let { ration, targets, session } = loadReference('cumulative');
  assert.equal(currentStepId(session, ration), 's6');
  // Ein weiterer Ladeschritt hinter der Anweisung
  ration.sequence.steps.push({ kind: 'load', id: 's8', itemId: 'i-af', quantity: { type: 'fixed', fmKg: 10 } });
  ration.sequence.steps[4] = { kind: 'load', id: 's5', itemId: 'i-af', quantity: { type: 'fixed', fmKg: 221.08 } };
  assert.throws(() => addReading(session, ration, { id: id(), value: 3650, at: at(), stepId: 's8' }), /Anweisung/);

  session = completeStep(session, ration, 's6', at());
  assert.equal(currentStepId(session, ration), 's7');
  session = startTimer(session, ration, 's7', '2026-10-09T07:00:00Z');
  session = stopTimer(session, ration, 's7', '2026-10-09T07:09:50Z');
  ration.sequence.steps[6] = { kind: 'timer', id: 's7', label: 'Nachmischen', targetSeconds: 600, minSeconds: 600 };
  const s7 = step(evaluateLoading(session, ration, feeds, targets), 's7');
  assert.equal(s7.durationSeconds, 590);
  assert.equal(s7.timing, 'tooShort');
  assert.equal(currentStepId(session, ration), 's8');
});

test('Beladungszustand ist reine Daten und übersteht JSON (Neustart der App)', () => {
  const { ration, targets, session } = loadReference('cumulative');
  const restored = JSON.parse(JSON.stringify(session));
  assert.deepEqual(evaluateLoading(restored, ration, feeds, targets), evaluateLoading(session, ration, feeds, targets));
});

test('„Laden bis“ bei der einfachen Waage berücksichtigt Feinwaage und bisheriges Ist', () => {
  let { ration, targets, session } = setup('cumulative');
  session = addReading(session, ration, { id: id(), value: 640, at: at() });
  session = completeStep(session, ration, 's1', at());
  session = addReading(session, ration, { id: id(), kind: 'direct', value: 3.55, at: at() });
  session = completeStep(session, ration, 's2', at());
  let s3 = step(evaluateLoading(session, ration, feeds, targets), 's3');
  close(s3.scaleBase, 643.55);
  close(s3.loadUntil.fmKg, 643.55 + 2358 * 1.06 - 640);
  // Nach einer ersten Schaufel bleibt das Ziel auf der Waage gleich
  session = addReading(session, ration, { id: id(), value: 1500, at: at() });
  s3 = step(evaluateLoading(session, ration, feeds, targets), 's3');
  close(s3.loadUntil.fmKg, 643.55 + 2358 * 1.06 - 640);
});

test('„Laden bis“ bleibt bei Überladung und während einer Korrektur das eigentliche Ziel', () => {
  let { ration, targets, session } = setup('cumulative');
  session = addReading(session, ration, { id: id(), value: 640, at: at() });
  session = completeStep(session, ration, 's1', at());
  session = addReading(session, ration, { id: id(), kind: 'direct', value: 3.55, at: at() });
  session = completeStep(session, ration, 's2', at());
  const goal = 643.55 + 2358 * 1.06 - 640;
  // Vertippt: deutlich über dem Ziel
  session = addReading(session, ration, { id: 'tippfehler', value: 4000, at: at() });
  const s3 = step(evaluateLoading(session, ration, feeds, targets), 's3');
  assert.equal(s3.suggestion, 'overload');
  close(s3.loadUntil.fmKg, goal);
  close(s3.remaining.fmKg, 0);
});

test('„Laden bis“ bleibt bei Überladung im Bereich und je Futtermittel das Ziel', () => {
  let { ration, targets, session } = setup('cumulative');
  session = addReading(session, ration, { id: id(), value: 900, at: at() });
  const s1 = step(evaluateLoading(session, ration, feeds, targets), 's1');
  close(s1.loadUntil.minFmKg, 500);
  close(s1.loadUntil.maxFmKg, 700);

  const heifers = heiferRation();
  const ht = feedingTargets(heifers, feeds, { animalCount: 30 });
  let hs = startLoading({ scaleMode: 'cumulative' });
  hs = addReading(hs, heifers, { id: 'q1', value: 400, at: at(), feedId: 'ecken' });
  hs = addReading(hs, heifers, { id: 'q2', value: 700, at: at(), feedId: 'ballen' });
  hs = addReading(hs, heifers, { id: 'q3', value: 800, at: at(), feedId: 'ecken' });
  const before = step(evaluateLoading(hs, heifers, feeds, ht), 'r1').loadUntil.byFeed.ecken;
  hs = addReading(hs, heifers, { id: 'q4', value: 3000, at: at(), feedId: 'ecken' });
  const r1 = step(evaluateLoading(hs, heifers, feeds, ht), 'r1');
  close(r1.loadUntil.byFeed.ecken, before);
  close(r1.category.remainingDmKg, 0);
  // Zu viel: Überschuss in kg FM je Futtermittel, vorher 0
  close(r1.category.overFmByFeed.ecken, (r1.actualDmKg - r1.category.targetDmKg) / 0.28);
  assert.ok(r1.category.overFmByFeed.ecken > 1000);
  hs = addReading(startLoading({ scaleMode: 'cumulative' }), heifers, { id: 'q5', value: 400, at: at(), feedId: 'ecken' });
  close(step(evaluateLoading(hs, heifers, feeds, ht), 'r1').category.overFmByFeed.ecken, 0);
});

test('„Laden bis“ bei der Additionswaage beginnt je Schritt bei 0', () => {
  let { ration, targets, session } = setup('perStep');
  let s1 = step(evaluateLoading(session, ration, feeds, targets), 's1');
  close(s1.loadUntil.minFmKg, 500);
  close(s1.loadUntil.maxFmKg, 700);
  session = completeStep(addReading(session, ration, { id: id(), value: 640, at: at() }), ration, 's1', at());
  session = completeStep(addReading(session, ration, { id: id(), kind: 'direct', value: 3.55, at: at() }), ration, 's2', at());
  const s3 = step(evaluateLoading(session, ration, feeds, targets), 's3');
  close(s3.scaleBase, 0);
  close(s3.loadUntil.fmKg, 2358 * 1.06 - 640);
});

test('„Laden bis“ je Futtermittel bei einer Kategorie-Position', () => {
  const ration = heiferRation();
  const targets = feedingTargets(ration, feeds, { animalCount: 30 });
  let session = startLoading({ scaleMode: 'cumulative' });
  session = addReading(session, ration, { id: 'q1', value: 400, at: at(), feedId: 'ecken' });
  session = addReading(session, ration, { id: 'q2', value: 700, at: at(), feedId: 'ballen' });
  session = addReading(session, ration, { id: 'q3', value: 800, at: at(), feedId: 'ecken' });
  const r1 = step(evaluateLoading(session, ration, feeds, targets), 'r1');
  close(r1.loadUntil.byFeed.ballen, 900);
  close(r1.loadUntil.byFeed.ecken, 800 + 40 / 0.28);
});

test('Rest bis zum Soll je Schritt, beim Bereich bis Unter- und Obergrenze', () => {
  let { ration, targets, session } = setup('cumulative');
  session = addReading(session, ration, { id: id(), value: 450, at: at() });
  let s1 = step(evaluateLoading(session, ration, feeds, targets), 's1');
  close(s1.remaining.toMinFmKg, 50);
  close(s1.remaining.toMaxFmKg, 250);
  session = completeStep(session, ration, 's1', at());
  session = addReading(session, ration, { id: id(), kind: 'direct', value: 3.55, at: at() });
  session = completeStep(session, ration, 's2', at());
  session = addReading(session, ration, { id: id(), value: 1453.55, at: at() });
  const s3 = step(evaluateLoading(session, ration, feeds, targets), 's3');
  close(s3.remaining.fmKg, 2358 * 1.06 - 450 - 1000);
});

test('Übersicht: Abweichung je Futtermittel in kg und %, gesamt in FM und TM', () => {
  const { ration, targets, session } = loadReference('cumulative');
  const sum = summarizeLoading(evaluateLoading(session, ration, feeds, targets), targets);
  const gras = sum.items.find((i) => i.itemId === 'i-gras');
  close(gras.actualFmKg, 2511);
  close(gras.deviationFmKg, 2511 - 2358 * 1.06);
  close(gras.deviation, 2511 / (2358 * 1.06) - 1);
  const af = sum.items.find((i) => i.itemId === 'i-af');
  close(af.deviationFmKg, 235 - 218 * 1.06);
  close(sum.total.actualFmKg, 3634.55);
  close(sum.total.deviationFmKg, 3634.55 - 3419.3 * 1.06);
  // Gesamt in TM weicht anders ab als in FM, weil die Futtermittel verschiedene TS-Gehalte haben
  const dmTarget = 3.3 * 1.06 * 0.9 + 2358 * 1.06 * 0.285 + 840 * 1.06 * 0.22 + 218 * 1.06 * 0.88;
  const dmActual = 3.55 * 0.9 + 2511 * 0.285 + 885 * 0.22 + 235 * 0.88;
  close(sum.total.deviationDm, dmActual / dmTarget - 1);
  assert.notEqual(sum.total.deviationDm.toFixed(4), sum.total.deviationFm.toFixed(4));
});

test('Zusammenfassung: Kategorie-Positionen werden in TM bewertet, feste Futtermittel in FM', async () => {
  const { summarizeLoading } = await import('../src/core/index.js');
  const ration = heiferRation();
  const targets = feedingTargets(ration, feeds, { animalCount: 30 });
  let session = startLoading({ scaleMode: 'perStep' });
  // 300 kg TM Ziel: 900 kg Hauptsilo (TS 28 %) = 252 kg TM, dazu 120 kg Ballen (TS 40 %) = 48 kg TM → genau 300 kg TM
  session = addReading(session, ration, { id: 'q1', value: 900, at: '2026-11-28T06:00:01.000Z', feedId: 'ecken' });
  session = addReading(session, ration, { id: 'q2', value: 1020, at: '2026-11-28T06:00:02.000Z', feedId: 'ballen' });
  session = completeStep(session, ration, 'r1', '2026-11-28T06:00:03.000Z');
  const sum = summarizeLoading(evaluateLoading(session, ration, feeds, targets), targets);
  const cat = sum.items.find((i) => i.itemId === 'i-grassilage');
  close(cat.actualDmKg, 300);
  close(cat.deviation, 0);
  assert.equal(cat.basis, 'dm');
  assert.equal(sum.items.find((i) => i.itemId === 'i-stroh').basis, 'fm');
});

test('Ende des Beladens: Zeitpunkt des zuletzt abgeschlossenen Ladeschritts, unabhängig vom Speichern', () => {
  const { ration, session: empty } = setup('perStep');
  assert.equal(loadingEndedAt(empty), undefined);
  let session = addReading(empty, ration, { id: id(), value: 640, at: at() });
  assert.equal(loadingEndedAt(session), undefined); // Eingabe ohne abgeschlossenen Schritt
  session = completeStep(session, ration, 's1', '2026-10-09T06:10:00.000Z');
  session = addReading(session, ration, { id: id(), kind: 'direct', value: 3.55, at: at() });
  session = completeStep(session, ration, 's2', '2026-10-09T06:12:00.000Z');
  assert.equal(loadingEndedAt(session), '2026-10-09T06:12:00.000Z');
  // Schritt wieder öffnen und später neu abschließen: der letzte Abschluss gilt
  session = reopenStep(session, 's2');
  assert.equal(loadingEndedAt(session), '2026-10-09T06:10:00.000Z');
  session = completeStep(session, ration, 's2', '2026-10-09T06:20:00.000Z');
  assert.equal(loadingEndedAt(session), '2026-10-09T06:20:00.000Z');
  // Anweisungen und Zeitschritte zählen nicht als Beladen
  session = { ...session, steps: { ...session.steps, x: { confirmedAt: '2026-10-09T09:00:00.000Z', stoppedAt: '2026-10-09T09:05:00.000Z' } } };
  assert.equal(loadingEndedAt(session), '2026-10-09T06:20:00.000Z');
});

test('Hinweis auf offenen Entwurf: erst nach 30 Minuten ohne Eingabe, Uhrzeit = Ende des Beladens', () => {
  const { ration, session: empty } = setup('perStep');
  const startedAt = '2026-10-09T06:00:00.000Z';
  let session = addReading(empty, ration, { id: id(), value: 640, at: '2026-10-09T06:05:00.000Z' });
  session = completeStep(session, ration, 's1', '2026-10-09T06:06:00.000Z');
  const hint = (nowIso, unloadReadings = []) => openDraftHint({ session, unloadReadings, startedAt, now: nowIso });
  assert.equal(hint('2026-10-09T06:30:00.000Z'), undefined);            // 24 Minuten: noch aktiv
  assert.deepEqual(hint('2026-10-09T06:36:00.000Z'), { feedingAt: '2026-10-09T06:06:00.000Z', idleMinutes: 30 });
  // Entladen zählt als Eingabe
  assert.equal(hint('2026-10-09T06:36:00.000Z', [{ at: '2026-10-09T06:20:00.000Z' }]), undefined);
  // Ohne abgeschlossenen Ladeschritt gilt der Start
  const fresh = openDraftHint({ session: empty, unloadReadings: [], startedAt, now: '2026-10-09T07:00:00.000Z' });
  assert.deepEqual(fresh, { feedingAt: startedAt, idleMinutes: 60 });
});

test('timerProgress: Countdown bis zum Ziel, danach Zeit darüber', () => {
  const st = { startedAt: '2026-12-17T07:00:00.000Z' };
  assert.deepEqual(timerProgress(undefined, 600, '2026-12-17T07:00:35.000Z'), { elapsedSeconds: 0, remainingSeconds: 600, overSeconds: 0, share: 0, reached: false });
  const p = timerProgress(st, 600, '2026-12-17T07:00:35.000Z');
  assert.equal(p.remainingSeconds, 565);
  assert.equal(p.reached, false);
  assert.ok(Math.abs(/** @type {number} */ (p.share) - 35 / 600) < 1e-9);
  const over = timerProgress(st, 600, '2026-12-17T07:10:40.000Z');
  assert.deepEqual(over, { elapsedSeconds: 640, remainingSeconds: 0, overSeconds: 40, share: 1, reached: true });
  // gestoppt: Stand zum Stopp, nicht zum Jetzt
  assert.equal(timerProgress({ ...st, stoppedAt: '2026-12-17T07:05:00.000Z' }, 600, '2026-12-17T08:00:00.000Z').elapsedSeconds, 300);
  // ohne Ziel nur vergangene Zeit
  assert.deepEqual(timerProgress(st, undefined, '2026-12-17T07:01:00.000Z'), { elapsedSeconds: 60, overSeconds: 0, reached: false });
});

test('Knapp unter der Untergrenze: noch nicht im Zielbereich', () => {
  const { ration, targets, session } = loadReference('perStep');
  const readings = session.readings.map((r) => (r.stepId === 's1' ? { ...r, value: r.value * (490 / 640) } : r));
  const s = step(evaluateLoading({ ...session, readings }, ration, feeds, targets), 's1');
  close(s.actualFmKg, 490);
  assert.equal(s.suggestion, 'completeOrTopUp');
  assert.equal(s.inRange, false);
});

test('Abweichung beim Laden gegen das angezeigte, auf den Waagenschritt gerundete Ziel; gespeichert wird genau', async () => {
  const { buildFeedingCompletedPayload } = await import('../src/core/index.js');
  const ids = Object.keys(feeds);
  const item = (/** @type {string} */ itemId, /** @type {string} */ feedId, /** @type {number} */ kg) => ({ id: itemId, kind: 'feed', feedId, amount: { value: kg, basis: 'fm', per: 'animal' } });
  /** @type {any} */
  const ration = { ...lactatingRation(), items: [item('a', ids[0], 72), item('f', ids[1], 3.55), item('b', ids[2], 200)],
    sequence: { steps: ['a', 'f', 'b'].map((x) => ({ id: `s-${x}`, kind: 'load', itemId: x, quantity: { type: 'fixed' } })) } };
  const targets = feedingTargets(ration, feeds, { animalCount: 1, refusalAllowance: 0 });
  const load = (/** @type {number} */ kg, startReading = 0, scaleStep = 5) => addReading(startLoading({ scaleMode: 'cumulative', scaleStep, startReading }), ration, { id: id(), value: startReading + kg, at: at() });
  const first = (/** @type {any} */ s) => step(evaluateLoading(s, ration, feeds, targets), 's-a');

  assert.equal(first(load(70)).deviation, 0);
  assert.equal(first(load(70)).suggestion, 'nextOrCorrect');
  close(first(load(75)).deviation, 75 / 70 - 1);
  assert.equal(first(load(75)).suggestion, 'overload');
  close(first(load(65)).deviation, 65 / 70 - 1);
  close(first(load(70, 0, 0)).deviation, 70 / 72 - 1); // ohne Waagenschritt genau
  assert.equal(first(load(73, 2)).deviation, 0); // krummer Anfangsstand: „Laden bis“ 74 wird als 75 angezeigt

  // Spätere Schritte, auch direkt eingegebene Feinwaage-Mengen, ändern die Abweichung des ersten nicht
  let s = completeStep(load(75), ration, 's-a', at());
  s = completeStep(addReading(s, ration, { id: id(), kind: 'direct', value: 3.4, at: at() }), ration, 's-f', at());
  s = completeStep(addReading(s, ration, { id: id(), value: 280, at: at() }), ration, 's-b', at());
  const e = evaluateLoading(s, ration, feeds, targets);
  close(step(e, 's-a').deviation, 75 / 70 - 1);
  close(step(e, 's-f').deviation, 3.4 / 3.55 - 1); // Feinwaage genau

  const sum = summarizeLoading(e, targets);
  const a = /** @type {any} */ (sum.items.find((i) => i.itemId === 'a'));
  close(a.shownDeviation, 75 / 70 - 1);
  close(a.deviation, 75 / 72 - 1);
  close(sum.total.deviationFm, 280 / 275.55 - 1);
  const p = buildFeedingCompletedPayload({ ration, feedsById: feeds, groupName: 'L', setup: { animalCount: 1, refusalAllowance: 0, hours: 24, scaleMode: 'cumulative' }, session: s, startedAt: at(), completedAt: at() });
  const saved = p.items.find((/** @type {any} */ i) => i.itemId === 'a');
  close(saved.deviation, 75 / 72 - 1);
  assert.ok(!('shownDeviation' in saved)); // reine Anzeige, gehört nicht ins Ereignis
});

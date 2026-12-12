import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadModel, validateFeatures, predict, tierForScore, explain, modelHash, ValidationError } from '../src/scoring-core.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const model = loadModel(path.join(here, '..', '..', 'ml', 'model.json'));

test('JS scorer reproduces every Python reference vector', () => {
  assert.ok(model.test_vectors.length >= 5);
  for (const v of model.test_vectors) {
    const out = predict(model, validateFeatures(model, v.input));
    assert.ok(Math.abs(out.pd - v.pd) < 1e-8, `pd ${out.pd} vs ${v.pd}`);
    assert.ok(Math.abs(out.rawScore - v.raw_score) < 1e-4, `raw ${out.rawScore} vs ${v.raw_score}`);
    assert.equal(out.score, v.score);
  }
});

test('lower-risk supplier profiles score higher than higher-risk ones', () => {
  const ordered = [...model.test_vectors].sort((a, b) => a.pd - b.pd);
  const strong = ordered[0], weak = ordered.at(-1);
  assert.ok(predict(model, strong.input).score > predict(model, weak.input).score);
  assert.ok(predict(model, strong.input).pd < predict(model, weak.input).pd);
});

test('scores stay inside the configured range', () => {
  const worst = Object.fromEntries(model.features.map((f) => [f.name, f.coef > 0 ? f.max : f.min]));
  const best = Object.fromEntries(model.features.map((f) => [f.name, f.coef > 0 ? f.min : f.max]));
  assert.ok(predict(model, worst).score >= model.scaling.min_score);
  assert.ok(predict(model, best).score <= model.scaling.max_score);
  assert.ok(predict(model, worst).score < predict(model, best).score);
});

test('validation reports every invalid field', () => {
  const base = { ...model.test_vectors[0].input };
  assert.throws(
    () => validateFeatures(model, { ...base, monthly_revenue_usd: -5, verified_purchase_order: 0.5, active_buyers: 'abc', business_years: undefined }),
    (err) =>
      err instanceof ValidationError &&
      'monthly_revenue_usd' in err.details &&
      'verified_purchase_order' in err.details &&
      'active_buyers' in err.details &&
      'business_years' in err.details
  );
  // numeric strings from an HTML form are accepted
  const ok = validateFeatures(model, { ...base, monthly_revenue_usd: '45000' });
  assert.equal(ok.monthly_revenue_usd, 45000);
});

test('tier mapping mirrors the CreditRegistry cut-offs', () => {
  assert.deepEqual(model.tier_min_scores, [0, 450, 600, 750]);
  assert.equal(tierForScore(model, 449), 0);
  assert.equal(tierForScore(model, 450), 1);
  assert.equal(tierForScore(model, 600), 2);
  assert.equal(tierForScore(model, 750), 3);
});

test('explanations only list factors that matter and the model hash is a bytes32', () => {
  const out = predict(model, model.test_vectors[2].input); // weak profile
  const why = explain(out.contributions);
  assert.ok(why.increasingRisk.length > 0);
  assert.match(modelHash(model), /^0x[0-9a-f]{64}$/);
});

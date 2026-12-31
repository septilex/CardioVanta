-- Correct what an earlier version of 002_research_seed.sql said about the 61 set-aside Cleveland rows (audit P1-5):
--   * they are not a held-out test: several experiments scored them (model card of 1.0.0, section 7);
--   * its four figures belonged to an earlier, uncalibrated model, not to version 1.0.0.
-- A database made with the corrected 001 and 002 is left as it is.
ALTER TABLE cohorts DROP CONSTRAINT IF EXISTS cohorts_role_check;
UPDATE cohorts SET role = 'set_aside', name = 'Cleveland Clinic set-aside rows' WHERE code = 'cleveland_locked';
ALTER TABLE cohorts ADD CONSTRAINT cohorts_role_check CHECK (role IN ('development', 'set_aside', 'external'));

DELETE FROM metrics WHERE evaluation_id IN (SELECT id FROM evaluations WHERE method = 'locked test (evaluated once)');
UPDATE evaluations
   SET method = 'set-aside rows, scored several times', evaluated_on = '2026-10-13', source = 'reports/cardio_vanta_master_audit.md'
 WHERE method = 'locked test (evaluated once)';
INSERT INTO metrics (evaluation_id, metric, value)
SELECT ev.id, m.metric, m.value
FROM evaluations ev
CROSS JOIN (VALUES ('accuracy', 0.868852), ('roc_auc', 0.904800), ('brier', 0.128000), ('log_loss', 0.399700)) AS m (metric, value)
WHERE ev.method = 'set-aside rows, scored several times'
ON CONFLICT (evaluation_id, metric) DO NOTHING;

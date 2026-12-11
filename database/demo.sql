\set ON_ERROR_STOP on
BEGIN;
SELECT pg_advisory_xact_lock(711231);
INSERT INTO locations (id, name, area) VALUES
  ('moda', 'Moda Corner', 'Kadıköy'),
  ('galata', 'Galata Roastery', 'Beyoğlu'),
  ('karakoy', 'Karaköy Bar', 'Karaköy')
ON CONFLICT DO NOTHING;

WITH fixture (code, kind, status, location_id, start_id, age) AS (
  VALUES
    ('RL-0142', 'bowl', 'out', 'moda', 'moda', interval '18 minutes'),
    ('RL-0138', 'box', 'available', 'galata', 'karakoy', interval '46 minutes'),
    ('RL-0126', 'cup', 'out', 'karakoy', 'karakoy', interval '8 hours'),
    ('RL-0119', 'bowl', 'available', 'moda', 'galata', interval '22 hours'),
    ('RL-0104', 'box', 'out', 'galata', 'galata', interval '3 days 8 hours'),
    ('RL-0097', 'cup', 'available', 'karakoy', 'moda', interval '25 hours'),
    ('RL-0094', 'cup', 'available', 'moda', 'moda', interval '51 hours'),
    ('RL-0093', 'bowl', 'out', 'galata', 'galata', interval '36 hours'),
    ('RL-0092', 'box', 'available', 'karakoy', 'moda', interval '65 hours'),
    ('RL-0091', 'cup', 'out', 'moda', 'moda', interval '51 hours'),
    ('RL-0090', 'box', 'available', 'galata', 'moda', interval '39 hours'),
    ('RL-0089', 'bowl', 'available', 'moda', 'karakoy', interval '49 hours')
), inserted AS (
  INSERT INTO containers (code, kind, status, location_id, version, due_at, updated_at)
  SELECT code, kind, status, location_id, CASE status WHEN 'out' THEN 1 ELSE 2 END,
    CASE status WHEN 'out' THEN now() - age + interval '2 days' END, now() - age
  FROM fixture
  ON CONFLICT DO NOTHING
  RETURNING *
)
INSERT INTO movements (id, container_code, location_id, action, version, created_at)
SELECT gen_random_uuid(), i.code,
  CASE v.n WHEN 2 THEN i.location_id ELSE f.start_id END,
  CASE v.n WHEN 0 THEN 'registered' WHEN 1 THEN 'pickup' ELSE 'return' END,
  v.n,
  i.updated_at - CASE WHEN v.n = i.version THEN interval '0' WHEN v.n = 1 THEN interval '12 hours' ELSE interval '4 days' END
FROM inserted i
JOIN fixture f ON f.code = i.code
CROSS JOIN LATERAL generate_series(0, i.version) AS v(n);
COMMIT;

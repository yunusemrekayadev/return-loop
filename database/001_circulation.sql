CREATE TABLE locations (
  id text PRIMARY KEY CHECK (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(id) <= 48),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 80),
  area text NOT NULL CHECK (length(trim(area)) BETWEEN 2 AND 80),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE containers (
  code text PRIMARY KEY CHECK (code ~ '^RL-[0-9]{4,7}$'),
  kind text NOT NULL CHECK (kind IN ('bowl', 'box', 'cup')),
  status text NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'out')),
  location_id text NOT NULL REFERENCES locations(id),
  version integer NOT NULL DEFAULT 0 CHECK (version >= 0),
  due_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'out') = (due_at IS NOT NULL))
);

CREATE TABLE movements (
  id uuid PRIMARY KEY,
  container_code text NOT NULL REFERENCES containers(code),
  location_id text NOT NULL REFERENCES locations(id),
  action text NOT NULL CHECK (action IN ('registered', 'pickup', 'return')),
  version integer NOT NULL CHECK (version >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (container_code, version),
  CHECK ((action = 'registered') = (version = 0))
);

CREATE INDEX movements_recent_idx ON movements (created_at DESC, id DESC);
CREATE INDEX movements_returned_idx ON movements (created_at) WHERE action = 'return';
CREATE INDEX containers_location_idx ON containers (location_id, status);

"""Small, ordered database migrations. Add a new numbered step; never edit an old one."""
from sqlalchemy import text

STEPS = {
    1: [  # indexes for the lookups made on every page load
        'CREATE INDEX IF NOT EXISTS ix_plan_host ON plan (host_id)',
        'CREATE INDEX IF NOT EXISTS ix_join_user ON "join" (user_id)',
        'CREATE INDEX IF NOT EXISTS ix_membership_name ON membership (name)',
    ],
}


def upgrade(db):
    db.create_all()  # creates missing tables; the steps below change existing ones
    with db.engine.begin() as connection:
        connection.execute(text("CREATE TABLE IF NOT EXISTS schema_version (version INTEGER PRIMARY KEY)"))
        done = {row[0] for row in connection.execute(text("SELECT version FROM schema_version"))}
        for version in sorted(set(STEPS) - done):
            for statement in STEPS[version]:
                connection.execute(text(statement))
            connection.execute(text("INSERT INTO schema_version (version) VALUES (:v)"), {"v": version})
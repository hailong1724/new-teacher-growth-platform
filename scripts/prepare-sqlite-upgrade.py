#!/usr/bin/env python3
"""Prepare, never install, a KT SQLite candidate from a stopped, standalone legacy snapshot.

Run from the project with Python 3.9+, Node and its locked Prisma dependencies installed:
  python3 scripts/prepare-sqlite-upgrade.py --snapshot /offline/before.db --output /offline/candidate.db
Back up the stopped DB and attachments separately. No live DB, WAL or hot copy is supported.
Supports the legacy base and contiguous migrations through role-project scopes. A failed check publishes
nothing. Review the resulting file before a separate cutover; keep the original for rollback.
"""
import argparse
import hashlib
import os
from pathlib import Path
import re
import shutil
import sqlite3
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
INTAKE = "20261215000300_intake_unknown"
JUDGES = "20261216000100_judge_binding"
TRAINERS = "20261216000200_preservice_trainer"
IDENTITY = "20261216000300_staff_identity"
ROLE_PROJECTS = "20261216000400_role_projects"
GATE = "20261216000500_trainer_gate"
ENDSTATE = "20261223000100_leader_v3_endstate"
V4_OVERHAUL = "20261223000200_v4_overhaul"
NEW_TABLES = {
    TRAINERS: ("PreServiceTrainerChange",),
    IDENTITY: ("StaffIdentityBinding",),
    ROLE_PROJECTS: ("RoleProjectPolicy",),
    GATE: ("TrainerGatePolicy", "TrainerGateChange"),
    ENDSTATE: ("ProjectAnnualTarget",),
    V4_OVERHAUL: (
        "RubricTemplateFamily",
        "RubricTemplateVersion",
        "RubricDefaultBinding",
        "RehearsalEvaluationSession",
        "QualityInspectionSession",
        "QualityInspectionRecord",
        "OnboardingDailyRecord",
    ),
}
ENDSTATE_COLUMNS = {
    "MentorshipLog": ("unitTopic", "rubricScoresJson", "studyReflection"),
    "TeachingMetrics": (
        "classCount", "campusCount", "commuteCampuses", "longRenewalRate", "shortToLongRate",
    ),
}
V4_COLUMNS = {
    "PreServiceEnrollment": ("actualArrivalDate", "arrivalSource"),
    "MentorshipLog": ("sectionScoresJson", "templateVersionId", "sessionId", "scorePct", "isHistoricalImport"),
    "TeachingMetrics": ("qualitySource",),
}


def require(ok, why):
    if not ok:
        raise ValueError(why)


def digest(path):
    result = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(1024 * 1024), b""):
            result.update(block)
    return result.digest()


def standalone(path):
    return not any(os.path.lexists(str(path) + ext) for ext in ("-wal", "-shm", "-journal"))


def verify(db):
    require(db.execute("PRAGMA foreign_keys").fetchone() == (1,), "foreign keys disabled")
    require(db.execute("PRAGMA integrity_check").fetchall() == [("ok",)], "integrity check failed")
    require(db.execute("PRAGMA foreign_key_check").fetchone() is None, "foreign key check failed")


def quoted(name):
    return '"' + name.replace('"', '""') + '"'


def tables(db):
    return {name: [r[1] for r in db.execute("PRAGMA table_info(" + quoted(name) + ")")]
            for name, in db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT GLOB 'sqlite_*'")}


def fingerprint(db, columns):
    # Compare every original field on every row, including NULL vs 0. Never log row contents.
    result = {}
    for name, fields in columns.items():
        cols = ", ".join(map(quoted, fields))
        h, count = hashlib.sha256(), 0
        for row in db.execute(f"SELECT {cols} FROM {quoted(name)} ORDER BY {cols}"):
            h.update((repr(row) + "\n").encode())
            count += 1
        result[name] = (count, h.digest())
    return result


def constraints(db):
    # SQLite table recreation would silently discard custom DDL. Reject instead.
    result = {}
    for table in ("TeacherProfile", "AssessmentRecord"):
        sql = db.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name=?", (table,)).fetchone()
        require(sql and not re.search(r"\b(CHECK|COLLATE|GENERATED|DEFERRABLE|WITHOUT|STRICT|CONFLICT)\b", sql[0], re.I),
                "missing table or custom table constraint")
        require(not db.execute("SELECT 1 FROM sqlite_master WHERE type='trigger' AND tbl_name=?", (table,)).fetchone(),
                "custom trigger on rebuilt table")
        refs = sorted(r[2:] for r in db.execute("SELECT * FROM pragma_foreign_key_list(?)", (table,)))
        indexes = {}
        for _, index, unique, origin, partial in db.execute("SELECT * FROM pragma_index_list(?)", (table,)):
            keys = [r[2:] for r in db.execute("SELECT * FROM pragma_index_xinfo(?)", (index,))]
            indexes[index] = (unique, origin, partial, keys)
        result[table] = (refs, indexes)
    return result


def pending_versions(db, columns):
    require("User" in columns, "missing legacy account table")
    nullable = []
    for table, field in (("TeacherProfile", "isLocal"), ("TeacherProfile", "hasCivilServicePlan"),
                         ("AssessmentRecord", "gpiBaseScore")):
        check = db.execute('SELECT "notnull" FROM pragma_table_info(?) WHERE name=?', (table, field)).fetchone()
        require(check is not None, "missing legacy intake column")
        nullable.append(check == (0,))
    bound = [field in columns.get(table, []) for table, field in (
        ("FinalExamRecord", "judgeId"), ("FinalExamRecord", "cohortId"), ("ContestScore", "judgeId"))]
    require(all(nullable) or not any(nullable), "partial intake migration")
    require(all(bound) or not any(bound), "partial judge migration")
    endstate_columns = [field in columns.get(table, [])
                        for table, fields in ENDSTATE_COLUMNS.items() for field in fields]
    require(all(endstate_columns) or not any(endstate_columns),
            "partial " + ENDSTATE + " migration")
    # A release may only be extended, never silently reordered or partially patched.
    # The final Prisma diff rejects marker tables with missing columns, indexes, etc.
    def present(version):
        markers = [name in columns for name in NEW_TABLES[version]]
        require(all(markers) or not any(markers), "partial " + version + " migration")
        return all(markers)

    endstate_table = present(ENDSTATE)
    expected_target_cols = {
        "id", "project", "fiscalYear", "hiringTargetCount", "currentStagePlanPct",
        "targetOnboardRate", "targetRetention90", "targetChurnRate",
        "yoyOnboardCount", "yoyRetention90", "yoyRenewalRate",
        "prevMonthRetention90", "prevPeriodLabel", "updatedBy", "createdAt", "updatedAt",
    }
    expected_target_indexes = {
        "ProjectAnnualTarget_project_fiscalYear_key",
        "ProjectAnnualTarget_fiscalYear_idx",
    }
    if endstate_table:
        target_cols = set(columns.get("ProjectAnnualTarget", []))
        target_indexes = {
            row[1] for row in db.execute('PRAGMA index_list("ProjectAnnualTarget")').fetchall()
        }
        require(target_cols == expected_target_cols, "partial " + ENDSTATE + " table columns")
        require(expected_target_indexes.issubset(target_indexes), "partial " + ENDSTATE + " table indexes")
    require(endstate_table == all(endstate_columns), "partial " + ENDSTATE + " migration")
    v4_columns = [field in columns.get(table, [])
                  for table, fields in V4_COLUMNS.items() for field in fields]
    require(all(v4_columns) or not any(v4_columns), "partial " + V4_OVERHAUL + " migration")
    v4_tables = present(V4_OVERHAUL)
    require(v4_tables == all(v4_columns), "partial " + V4_OVERHAUL + " migration")
    markers = [
        (INTAKE, all(nullable)), (JUDGES, all(bound)),
        (TRAINERS, present(TRAINERS)),
        (IDENTITY, present(IDENTITY)),
        (ROLE_PROJECTS, present(ROLE_PROJECTS)),
        (GATE, present(GATE)),
        (ENDSTATE, endstate_table and all(endstate_columns)),
        (V4_OVERHAUL, v4_tables and all(v4_columns)),
    ]
    pending = []
    for version, applied in markers:
        require(not (applied and pending), "unexpected migration order")
        if not applied:
            pending.append(version)
    require(pending, "already current; not a legacy snapshot")
    return pending


def migrate(path):
    db = sqlite3.connect(path)
    try:
        db.execute("PRAGMA journal_mode=DELETE")
        db.execute("PRAGMA foreign_keys=ON")
        verify(db)
        columns = tables(db)
        before, ddl = fingerprint(db, columns), constraints(db)
        versions = pending_versions(db, columns)
        for version in versions:
            script = ROOT / "prisma/sqlite/migrations" / version / "migration.sql"
            db.executescript(script.read_text(encoding="utf-8"))
            require(not db.in_transaction, "migration did not commit")
            verify(db)
        added = {name for version in versions for name in NEW_TABLES.get(version, ())}
        require(tables(db).keys() == columns.keys() | added, "unexpected table set")
        for table in added:
            require(not db.execute(f"SELECT 1 FROM {quoted(table)} LIMIT 1").fetchone(),
                    "legacy records must not create assignments, identity bindings or decision rights")
        require(fingerprint(db, columns) == before, "legacy data changed")
        require(constraints(db) == ddl, "legacy indexes or foreign keys changed")
        if JUDGES in versions:
            require(not db.execute('SELECT 1 FROM FinalExamRecord WHERE judgeId IS NOT NULL OR cohortId IS NOT NULL').fetchone()
                    and not db.execute('SELECT 1 FROM ContestScore WHERE judgeId IS NOT NULL').fetchone(),
                    "legacy scores must stay unbound")
        return len(before), sum(count for count, _ in before.values()), versions
    finally:
        db.close()


def prepare(source, target):
    require(source.is_file() and not source.is_symlink() and standalone(source), "need a stopped standalone snapshot")
    require(not os.path.lexists(target) and standalone(target), "output and sidecars must not exist")
    original = digest(source)
    with tempfile.TemporaryDirectory(dir=target.parent.resolve()) as folder:
        tmp = Path(folder)
        copy = tmp / "candidate.db"
        shutil.copyfile(source, copy)
        copy.chmod(0o600)
        require(digest(copy) == original and standalone(source), "unstable snapshot")
        counts = migrate(copy)
        # Isolated cwd and schema: never load the project's live environment.
        shutil.copyfile(ROOT / "prisma/schema.prisma", tmp / "schema.prisma")
        subprocess.run(["node", str(ROOT / "node_modules/prisma/build/index.js"), "migrate", "diff",
                        "--from-url=file:./candidate.db", "--to-schema-datamodel=schema.prisma", "--exit-code"],
                       check=True, cwd=tmp, env={"PATH": os.environ["PATH"], "DATABASE_URL": "file:./candidate.db",
                                               "CHECKPOINT_DISABLE": "1", "PRISMA_HIDE_UPDATE_MESSAGE": "1"})
        require(standalone(source) and original == digest(source), "source changed during checks")
        require(standalone(copy) and standalone(target), "unexpected sidecars")
        os.link(copy, target)  # Same filesystem, atomic publication, no clobber.
    print(f"Verified {counts[0]} tables, {counts[1]} existing rows; applied {', '.join(counts[2])}. "
          "No grants inferred. Candidate only; no cutover.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--snapshot", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    try:
        prepare(args.snapshot, args.output)
    except (ValueError, OSError, sqlite3.Error, subprocess.CalledProcessError) as exc:
        parser.exit(1, f"Upgrade stopped: {exc}\n")


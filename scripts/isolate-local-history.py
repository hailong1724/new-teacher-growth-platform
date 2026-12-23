"""一次性拆分已核对过的开发快照。只读原库，只创建新目录，不切换连接。"""
from hashlib import sha256
from pathlib import Path
import os
import sqlite3

root = Path(__file__).resolve().parents[1] / 'prisma'
source = root / 'dev.db'
destination = root / 'isolated'
fingerprint = '337383d78574634f9f59c8d66f5a271bf07f645aaa208a1445c6b3a6d79886df'


def check(ok):
    if not ok:
        raise SystemExit('快照或核对结果发生变化，已停止。请保留原库并重新核对。')


def verified_source():
    check(not source.is_symlink() and sha256(source.read_bytes()).hexdigest() == fingerprint)
    check(not any(root.glob('dev.db-*')))


def create_db(name):
    path = destination / name
    os.close(os.open(path, os.O_CREAT | os.O_EXCL | os.O_RDWR, 0o600))
    return sqlite3.connect(path)


verified_source()
original = sqlite3.connect(source.as_uri() + '?mode=ro', uri=True)
original.execute("BEGIN")
check(original.execute('PRAGMA integrity_check').fetchone() == ('ok',))
check(not original.execute('PRAGMA foreign_key_check').fetchall())
# 仅适用于该快照。已结营本身不足以判定归档，仍在办理入职的人员不能按批次移走。
rows = original.execute("""
  SELECT t.id, t.name, t.candidateCode, t.project, t.phone, t.university,
         c.name, t.stage, count(f.id), count(distinct f.result)
  FROM TeacherProfile t JOIN Cohort c ON c.id=t.cohortId
  JOIN PreServiceEnrollment e ON e.teacherId=t.id AND e.cohortId=c.id AND e.round=t.trainingRound
  LEFT JOIN FinalExamRecord f ON f.teacherId=t.id AND f.round=e.round AND (f.cohortId=c.id OR f.cohortId IS NULL)
  WHERE t.candidateCode LIKE 'FY27Q1-%' AND c.status='已结营' AND e.status='完成'
    AND t.onboardDate IS NULL AND t.mentorId IS NULL AND coalesce(t.pendingTransferProject,'')=''
    AND NOT EXISTS (SELECT 1 FROM AdmissionApproval a WHERE a.teacherId=t.id)
    AND NOT EXISTS (SELECT 1 FROM User u WHERE u.teacherProfileId=t.id)
  GROUP BY t.id ORDER BY c.startDate, t.candidateCode
""").fetchall()
check(len(rows) == 163 and sum(r[8] for r in rows) == 134 and sum(r[9] > 1 for r in rows) == 5)
check(sum(r[7] == '待入职' for r in rows) == 48 and sum(not r[8] for r in rows) == 90)
ddl = original.execute("""SELECT sql FROM sqlite_master WHERE type IN ('table','index')
    AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL ORDER BY type DESC""").fetchall()
verified_source()
destination.mkdir(mode=0o700, exist_ok=False)
pilot = create_db('pilot.db')
with pilot:
    for (sql,) in ddl:
        pilot.execute(sql)
    for table in ('TeacherProfile', 'User', 'ChurnRecord', 'Cohort', 'SensitiveAuditLog'):
        check(pilot.execute(f'SELECT count(*) FROM "{table}"').fetchone() == (0,))
pilot.close()
archive = create_db('archive.db')
with archive:
    archive.execute('''CREATE TABLE ArchiveEntry (id TEXT PRIMARY KEY, name TEXT, candidateCode TEXT UNIQUE,
      project TEXT, phone TEXT, university TEXT, cohort TEXT, stage TEXT, exams INTEGER, opinions INTEGER)''')
    archive.executemany('INSERT INTO ArchiveEntry VALUES (?,?,?,?,?,?,?,?,?,?)', rows)
    check(archive.execute('SELECT count(*),sum(exams) FROM ArchiveEntry').fetchone() == (163, 134))
    check(archive.execute('PRAGMA integrity_check').fetchone() == ('ok',))
archive.close()
(destination / 'archive.db').chmod(0o400)
original.close()
verified_source()
print('已创建独立空白试点库和 163 份只读历史索引。原库未改动，未创建账号，未切换连接。')

import { db } from '@server/db/client';

export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

type SessionSubject = {
  kind: 'account' | 'player';
  subjectId: string;
  roomId: string | null;
};

const now = () => Math.floor(Date.now() / 1000);

/** Server-side sessions, so tokens (which name one by `sid`) can be revoked before they expire. */
export abstract class Sessions {
  static start({ kind, subjectId, roomId }: SessionSubject): string {
    const id = crypto.randomUUID();
    db.query(`DELETE FROM session WHERE expires_at <= $now`).run({ $now: now() });
    db.query(
      `INSERT INTO session (id, kind, subject_id, room_id, expires_at) VALUES ($id, $kind, $subjectId, $roomId, $expiresAt)`,
    ).run({
      $id: id,
      $kind: kind,
      $subjectId: subjectId,
      $roomId: roomId,
      $expiresAt: now() + SESSION_TTL_SECONDS,
    });
    return id;
  }

  static isActive(id: string, { kind, subjectId, roomId }: SessionSubject): boolean {
    return !!db
      .query(
        `SELECT 1 FROM session WHERE id = $id AND kind = $kind AND subject_id = $subjectId
           AND room_id IS $roomId AND expires_at > $now`,
      )
      .get({ $id: id, $kind: kind, $subjectId: subjectId, $roomId: roomId, $now: now() });
  }

  static renew(id: string) {
    db.query(`UPDATE session SET expires_at = $expiresAt WHERE id = $id`).run({
      $id: id,
      $expiresAt: now() + SESSION_TTL_SECONDS,
    });
  }

  static end(id: string) {
    db.query(`DELETE FROM session WHERE id = $id`).run({ $id: id });
  }

  static endAll({ kind, subjectId, roomId }: SessionSubject, keep?: string) {
    db.query(
      `DELETE FROM session WHERE kind = $kind AND subject_id = $subjectId AND room_id IS $roomId
         AND id IS NOT $keep`,
    ).run({ $kind: kind, $subjectId: subjectId, $roomId: roomId, $keep: keep ?? null });
  }
}

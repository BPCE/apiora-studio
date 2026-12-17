import {
  ProjectLintDiagnosticsResponseSchema,
  ProjectLintResponseSchema,
} from '@apiora/contracts';
import { STUDIO_POLICY_ID } from '@apiora/lint-persistence';
import { sql } from 'drizzle-orm';

import type { ProjectLintDiagnosticsQuery } from '@apiora/contracts';

import { effectiveVersionSql } from '@infrastructure/database/ruleset-catalogue-lock';
import {
  LintPublicationChangedError,
  ProjectNotFoundError,
  ProjectValidationError,
} from '@modules/project/domain/errors/project.error';

import type { getDb } from '@infrastructure/database/drizzle.client';
import type { ProjectLintSummaryRead } from '@modules/project/domain/ports/project-lint.port';

type Database = ReturnType<typeof getDb>;

// Scalar projection deliberately excludes both JSONB payloads. All authorization,
// freshness checks and the payload read share the same PostgreSQL statement snapshot.
const context = (workspaceId: string, projectId: string) => sql`
  WITH context AS (
    SELECT projects.id, projects.spec_revision,
      s.published_job_id, s.requested_job_id,
      COALESCE(s.requested_generation, 0)::text AS requested_generation,
      s.linted_at, s.ruleset_id,
      COALESCE(r.status::text, CASE WHEN s.linted_at > '1970-01-01'::timestamptz
        THEN 'succeeded' ELSE 'idle' END) AS status,
      r.result_quality AS quality,
      COALESCE(s.published_job_id = s.requested_job_id
        AND s.published_generation = s.requested_generation
        AND s.published_spec_revision = projects.spec_revision
        AND s.published_ruleset_version_id = ${effectiveVersionSql}
        AND j.ruleset_version_id = s.published_ruleset_version_id
        AND j.generation = s.published_generation
        AND j.spec_revision = s.published_spec_revision
        AND j.engine_id = s.published_engine_id
        AND j.policy_id = s.published_policy_id
        AND j.policy_id = ${STUDIO_POLICY_ID}
        AND j.publication_mode = 'primary'
        AND j.status = 'succeeded' AND j.result_quality = 'complete', false) AS current
    FROM projects
    LEFT JOIN project_lint_state s ON s.project_id = projects.id
    LEFT JOIN lint_jobs r ON r.id = s.requested_job_id AND r.project_id = projects.id
    LEFT JOIN lint_jobs j ON j.id = s.published_job_id AND j.project_id = projects.id
    WHERE projects.id = ${projectId}::uuid AND projects.workspace_id = ${workspaceId}::uuid
  ), identified AS (
    SELECT context.*, '"' || md5(concat_ws(':', requested_job_id,
      requested_generation, published_job_id, status, quality, current, spec_revision)) || '"' AS etag
    FROM context
  )`;

export async function readLintSummary(
  db: Database,
  workspaceId: string,
  projectId: string,
  etag?: string,
): Promise<ProjectLintSummaryRead> {
  const result = await db.execute(sql`${context(workspaceId, projectId)}
    SELECT c.*, counts.summary, counts.total
    FROM identified c
    LEFT JOIN LATERAL (
      SELECT jsonb_build_object(
        'error', count(*) FILTER (WHERE d->>'severity' = 'error'),
        'warn', count(*) FILTER (WHERE d->>'severity' = 'warn'),
        'info', count(*) FILTER (WHERE d->>'severity' = 'info'),
        'hint', count(*) FILTER (WHERE d->>'severity' = 'hint')) AS summary,
        count(*) AS total
      FROM lint_jobs j CROSS JOIN LATERAL jsonb_array_elements(j.result_diagnostics) d
      WHERE c.current AND c.etag <> ${etag ?? ''} AND j.id = c.published_job_id
    ) counts ON true`);
  const row = result.rows[0];
  if (!row) throw new ProjectNotFoundError(projectId);

  if (etag !== undefined && row.etag === etag)
    return { etag, notModified: true };
  const body = ProjectLintResponseSchema.parse({
    status: row.status,
    quality: row.quality ?? null,
    stale: !row.current,
    publicationId: row.current ? row.published_job_id : null,
    specRevision: row.current ? String(row.spec_revision) : undefined,
    requestedJobId: row.requested_job_id ?? null,
    requestedGeneration: row.requested_generation,
    lintedAt: row.current
      ? new Date(String(row.linted_at)).toISOString()
      : null,
    rulesetId: row.current ? row.ruleset_id : null,
    summary: row.summary,
    total: Number(row.total),
    hasErrors: Number((row.summary as Record<string, number>).error) > 0,
  });
  return { body, etag: String(row.etag), notModified: false };
}

const severityRank = sql`CASE d.value->>'severity'
  WHEN 'info' THEN 0 WHEN 'hint' THEN 0 WHEN 'error' THEN 1 ELSE 2 END`;

type Cursor = {
  publicationId: string;
  severity: string | null;
  rank: number;
  ordinal: number;
};

function decodeCursor(query: ProjectLintDiagnosticsQuery): Cursor | null {
  if (!query.cursor) return null;
  try {
    const value: unknown = JSON.parse(
      Buffer.from(query.cursor, 'base64url').toString('utf8'),
    );
    if (!value || typeof value !== 'object') throw new Error();
    const cursor = value as Cursor;
    if (
      cursor.publicationId !== query.publicationId ||
      cursor.severity !== (query.severity ?? null) ||
      !Number.isInteger(cursor.rank) ||
      cursor.rank < 0 ||
      cursor.rank > 2 ||
      !Number.isSafeInteger(cursor.ordinal) ||
      cursor.ordinal < 1
    )
      throw new Error();
    return cursor;
  } catch {
    throw new ProjectValidationError(
      'Invalid diagnostic cursor for this publication or filter.',
    );
  }
}

export async function readLintDiagnostics(
  db: Database,
  workspaceId: string,
  projectId: string,
  query: ProjectLintDiagnosticsQuery,
) {
  const cursor = decodeCursor(query);
  const filter =
    query.severity === 'info'
      ? sql`d.value->>'severity' IN ('info', 'hint')`
      : query.severity
        ? sql`d.value->>'severity' = ${query.severity}`
        : sql`true`;
  const after = cursor
    ? sql`(${severityRank}, d.ordinal) > (${cursor.rank}, ${cursor.ordinal}::bigint)`
    : sql`true`;
  const result = await db.execute(sql`${context(workspaceId, projectId)}
    SELECT c.current AND c.published_job_id = ${query.publicationId}::uuid AS valid,
      COALESCE(page.items, '[]'::jsonb) AS items
    FROM identified c
    LEFT JOIN LATERAL (
      SELECT jsonb_agg(jsonb_build_object('diagnostic', value, 'ordinal', ordinal, 'rank', rank)
        ORDER BY rank, ordinal) AS items
      FROM (
        SELECT d.value, d.ordinal, ${severityRank} AS rank
        FROM lint_jobs j
        CROSS JOIN LATERAL jsonb_array_elements(j.result_diagnostics) WITH ORDINALITY d(value, ordinal)
        WHERE c.current AND c.published_job_id = ${query.publicationId}::uuid
          AND j.id = c.published_job_id AND ${filter} AND ${after}
        ORDER BY rank, ordinal LIMIT ${query.limit + 1}
      ) selected
    ) page ON true`);
  const row = result.rows[0];
  if (!row) throw new ProjectNotFoundError(projectId);
  if (!row.valid) throw new LintPublicationChangedError();

  const rows = row.items as {
    diagnostic: Record<string, unknown>;
    ordinal: number;
    rank: number;
  }[];
  const items = rows.slice(0, query.limit);
  const last = items.at(-1);
  const nextCursor =
    rows.length > query.limit && last
      ? Buffer.from(
          JSON.stringify({
            publicationId: query.publicationId,
            severity: query.severity ?? null,
            rank: last.rank,
            ordinal: last.ordinal,
          } satisfies Cursor),
        ).toString('base64url')
      : null;
  return ProjectLintDiagnosticsResponseSchema.parse({
    publicationId: query.publicationId,
    items: items.map(({ diagnostic, ordinal }) => ({ ...diagnostic, ordinal })),
    nextCursor,
  });
}

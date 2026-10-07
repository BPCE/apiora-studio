import type { ActiveRulesetProjectRef } from '@shared/ports/active-ruleset-usage.port';

/** Human-readable conflict when a ruleset is still bound via activeRulesetId. */
export const formatRulesetInUseMessage = (
  projects: ReadonlyArray<ActiveRulesetProjectRef>,
): string => {
  if (projects.length === 0) {
    return 'Ruleset is still selected by at least one project';
  }

  const quote = (title: string): string =>
    `"${title.trim() || 'Untitled project'}"`;

  if (projects.length === 1) {
    return `Ruleset is still selected by project ${quote(projects[0].title)}`;
  }

  const remaining = projects.length - 1;
  const suffix = remaining === 1 ? 'project' : 'projects';
  return `Ruleset is still selected by project ${quote(projects[0].title)} and ${remaining} more ${suffix}`;
};

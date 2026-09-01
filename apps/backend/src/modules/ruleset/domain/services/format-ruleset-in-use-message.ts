export type RulesetProjectUsage = {
  id: string;
  title: string;
};

const MAX_LISTED_PROJECTS = 5;

/** Human-readable conflict when a ruleset is still bound via activeRulesetId. */
export const formatRulesetInUseMessage = (
  projects: ReadonlyArray<RulesetProjectUsage>,
): string => {
  if (projects.length === 0) {
    return 'Ruleset is still selected by at least one project';
  }

  const quote = (title: string): string =>
    `"${title.trim() || 'Untitled project'}"`;

  if (projects.length === 1) {
    return `Ruleset is still selected by project ${quote(projects[0].title)}`;
  }

  const listed = projects.slice(0, MAX_LISTED_PROJECTS);
  const titles = listed.map((project) => quote(project.title));

  if (projects.length === 2) {
    return `Ruleset is still selected by projects ${titles[0]} and ${titles[1]}`;
  }

  if (projects.length <= MAX_LISTED_PROJECTS) {
    const last = titles[titles.length - 1];
    const head = titles.slice(0, -1).join(', ');
    return `Ruleset is still selected by projects ${head}, and ${last}`;
  }

  const remaining = projects.length - MAX_LISTED_PROJECTS;
  const head = titles.join(', ');
  return `Ruleset is still selected by ${projects.length} projects including ${head}, and ${remaining} more`;
};

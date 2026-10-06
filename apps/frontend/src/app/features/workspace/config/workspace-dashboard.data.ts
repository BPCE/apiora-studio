export interface WorkspaceJourneyStep {
  icon: string;
  label: string;
  title: string;
}

export interface WorkspaceHubCard {
  icon: string;
  title: string;
  subtitle: string;
  tone: 'fuchsia' | 'blue' | 'cyan' | 'amber';
  action: 'projects' | 'coming-soon';
  comingSoonKey?: string;
}

export interface WorkspaceQuickAction {
  icon: string;
  title: string;
  subtitle: string;
  tone: 'fuchsia' | 'amber' | 'indigo' | 'blue' | 'purple';
  action: 'new-rest-api' | 'import-openapi' | 'coming-soon';
  comingSoonKey?: string;
}

export interface WorkspaceToolCard {
  icon: string;
  title: string;
  subtitle: string;
  tone: 'teal' | 'emerald' | 'purple';
  route: string;
}

export interface WorkspaceSettingCard {
  icon: string;
  title: string;
  subtitle: string;
  tone: 'orange' | 'violet';
  comingSoonKey?: string;
  route?: string;
}

export const WORKSPACE_JOURNEY_STEPS: WorkspaceJourneyStep[] = [
  {
    icon: 'ph-info',
    label: 'Info',
    title: 'Set API title, version, servers, contact, license, and base OpenAPI metadata.',
  },
  {
    icon: 'ph-lightbulb',
    label: 'Needs',
    title: 'Capture business goals and requirements that drive the API design.',
  },
  {
    icon: 'ph-path',
    label: 'Paths',
    title: 'Outline resources and high-level access patterns before concrete operations.',
  },
  {
    icon: 'ph-cube',
    label: 'Modeling',
    title: 'Shape request and response schemas and reusable business objects.',
  },
  {
    icon: 'ph-shield-check',
    label: 'Security',
    title: 'Describe authentication, authorization, and API security policies.',
  },
  {
    icon: 'ph-plugs',
    label: 'Endpoints',
    title: 'Define HTTP methods, paths, parameters, and responses on the live spec.',
  },
];

export const WORKSPACE_HUB_CARDS: WorkspaceHubCard[] = [
  {
    icon: 'ph-fill ph-git-branch',
    title: 'Projects',
    subtitle: 'Your projects',
    tone: 'fuchsia',
    action: 'projects',
  },
  {
    icon: 'ph-fill ph-database',
    title: 'Shared Assets',
    subtitle: 'Reuse across APIs',
    tone: 'blue',
    action: 'coming-soon',
    comingSoonKey: 'shared-assets',
  },
  {
    icon: 'ph-fill ph-cube-focus',
    title: 'Modeling Workshop',
    subtitle: 'Hands-on modeling sessions',
    tone: 'cyan',
    action: 'coming-soon',
    comingSoonKey: 'modeling-workshop',
  },
  {
    icon: 'ph-fill ph-graduation-cap',
    title: 'Trainings',
    subtitle: 'Upskill your API teams',
    tone: 'amber',
    action: 'coming-soon',
    comingSoonKey: 'trainings',
  },
  // AI Assistant — not developed yet
  // {
  //   icon: 'ph-fill ph-sparkle',
  //   title: 'AI Assistant',
  //   subtitle: 'Generate APIs from prompts',
  //   tone: 'fuchsia',
  //   action: 'coming-soon',
  //   comingSoonKey: 'ai-assistant',
  // },
];

export const WORKSPACE_QUICK_ACTIONS: WorkspaceQuickAction[] = [
  {
    icon: 'ph-plus',
    title: 'New REST API',
    subtitle: 'REST · OpenAPI',
    tone: 'fuchsia',
    action: 'new-rest-api',
  },
  {
    icon: 'ph-upload',
    title: 'Import OpenAPI',
    subtitle: 'Import spec',
    tone: 'purple',
    action: 'import-openapi',
  },
  {
    icon: 'ph-plus',
    title: 'New AsyncAPI',
    subtitle: 'Event APIs',
    tone: 'amber',
    action: 'coming-soon',
    comingSoonKey: 'asyncapi',
  },
  {
    icon: 'ph-plus',
    title: 'New Arazzo Spec',
    subtitle: 'Workflows',
    tone: 'indigo',
    action: 'coming-soon',
    comingSoonKey: 'arazzo',
  },
  {
    icon: 'ph-plus',
    title: 'New shared model',
    subtitle: 'Shared library',
    tone: 'blue',
    action: 'coming-soon',
    comingSoonKey: 'shared-model',
  },
];

export const WORKSPACE_OAS_TOOLS: WorkspaceToolCard[] = [
  {
    icon: 'ph-git-diff',
    title: 'OAS Diff',
    subtitle: 'Compare API contracts',
    tone: 'teal',
    route: '/workspace/oas/diff',
  },
  {
    icon: 'ph-check-circle',
    title: 'OAS Check',
    subtitle: 'Analyze your API contract',
    tone: 'emerald',
    route: '/workspace/oas/check',
  },
  {
    icon: 'ph-pencil-simple-line',
    title: 'OAS Edit',
    subtitle: 'Edit OpenAPI files',
    tone: 'purple',
    route: '/workspace/oas/edit',
  },
];

export const WORKSPACE_SETTINGS: WorkspaceSettingCard[] = [
  {
    icon: 'ph-seal-check',
    title: 'Linter',
    subtitle: 'Spectral checks on projects and files',
    tone: 'orange',
    route: '/workspace/linter',
  },
  {
    icon: 'ph-book-open',
    title: 'Guidelines',
    subtitle: 'Design standards and practices',
    tone: 'violet',
    route: '/workspace/guidelines',
  },
];

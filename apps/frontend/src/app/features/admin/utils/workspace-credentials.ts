export interface WorkspaceCredentials {
  workspace: string;
  email: string;
  password: string;
}

export function formatWorkspaceCredentials(
  credentials: WorkspaceCredentials,
): string {
  return [
    `workspace: ${credentials.workspace}`,
    `email: ${credentials.email}`,
    `password: ${credentials.password}`,
  ].join('\n');
}

interface WorkspaceJwtPayload {
  name?: string;
  email?: string;
  slug?: string;
}

function readJwtPayload(token: string): WorkspaceJwtPayload | null {
  try {
    const segment = token.split('.')[1];
    if (!segment) {
      return null;
    }
    return JSON.parse(atob(segment)) as WorkspaceJwtPayload;
  } catch {
    return null;
  }
}

/** Display label from JWT workspace `name` claim. */
export function readWorkspaceLabel(token: string): string {
  const name = readJwtPayload(token)?.name;
  return typeof name === 'string' && name.trim().length > 0 ? name.trim() : 'Workspace';
}

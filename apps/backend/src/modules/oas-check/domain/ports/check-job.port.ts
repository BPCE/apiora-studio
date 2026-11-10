import type { CheckOasRequest, CheckOasTicket } from '@apiora/contracts';

export interface CheckJobPort {
  create(workspaceId: string, input: CheckOasRequest): Promise<CheckOasTicket>;
  get(workspaceId: string, jobId: string): Promise<CheckOasTicket>;
}

import { Injectable } from '@angular/core';

import { probeLocalDocs, redirectToDocs } from './probe-local-docs.util';

@Injectable({ providedIn: 'root' })
export class LocalDocsGateway {
  probe(docsUrl: string): Promise<boolean> {
    return probeLocalDocs(docsUrl);
  }

  redirect(docsUrl: string): void {
    redirectToDocs(docsUrl);
  }
}

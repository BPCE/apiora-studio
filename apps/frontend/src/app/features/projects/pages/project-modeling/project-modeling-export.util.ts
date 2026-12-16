import { contractExportFilename } from '../../../../core/utils/contract-export-filename';

/** Export the current local contract; persistence may still be resolving independently. */
export function downloadModelingContract(yaml: string, flush: () => void): void {
  flush();
  const url = URL.createObjectURL(new Blob([yaml], { type: 'text/yaml' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = contractExportFilename(yaml, 'yaml');
  anchor.click();
  URL.revokeObjectURL(url);
}

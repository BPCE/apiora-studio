const MERMAID_SELECTOR = '.guideline-mermaid:not([data-guideline-mermaid-ready])';

let mermaidInitialized = false;

/** Turns ```mermaid placeholders into SVG diagrams (lazy-loads mermaid). */
export const hydrateGuidelineMermaid = async (root: ParentNode): Promise<void> => {
  const nodes = [...root.querySelectorAll<HTMLElement>(MERMAID_SELECTOR)];
  if (nodes.length === 0) {
    return;
  }

  const { default: mermaid } = await import('mermaid');
  if (!mermaidInitialized) {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: 'neutral',
      fontFamily: 'inherit',
    });
    mermaidInitialized = true;
  }

  for (const [index, node] of nodes.entries()) {
    const source = node.textContent?.trim() ?? '';
    // Mark before await so overlapping hydrations skip the same nodes.
    node.dataset['guidelineMermaidReady'] = '1';
    if (!source) {
      continue;
    }

    const renderId = `guideline-mermaid-${Date.now()}-${index}`;
    try {
      const { svg } = await mermaid.render(renderId, source);
      node.innerHTML = svg;
      node.removeAttribute('aria-busy');
    } catch {
      node.classList.add('guideline-mermaid--error');
      node.setAttribute('role', 'note');
      node.setAttribute('aria-label', 'Mermaid diagram could not be rendered');
      node.removeAttribute('aria-busy');
    }
  }
};

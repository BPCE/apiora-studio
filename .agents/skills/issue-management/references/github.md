# GitHub operations

## Match the tool to the operation

Use an available GitHub integration, CLI, API, or browser interface. Check both the actions exposed by the tool and the authenticated account's repository or project access. Capabilities for search, comments, issues, native types, sub-issues, dependencies, and Projects V2 are independent.

- **Issue and comments.** Read the issue, state, and relevant discussion before proposing a change. When sending a Markdown body, use the canonical form's input labels as headings in order. Use required fields as validation and placeholder text as guidance. Apply top-level defaults such as `type` and `labels` through the metadata fields where applicable. When using the UI, select the form in the owning repository if available, or use the canonical headings in a blank issue if enabled. [GitHub Issue Forms](https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests/syntax-for-issue-forms).
- **Native issue type.** Resolve the existing organization type by name. Confirm the tool can set or clear it and read the value back. The REST issue endpoints may expose the type directly. GraphQL can use the type's node ID. [REST issues](https://docs.github.com/en/rest/issues/issues), [GraphQL issues](https://docs.github.com/en/graphql/reference/issues).
- **Relations.** Resolve the exact issues on both ends. Use the native sub-issue operation for the intended parent and child and the native dependency operation for the intended blocker and blocked issue. Check for an existing parent before adding a child. Moving an issue to another parent or removing a relation requires explicit approval. Use Markdown references to provide additional context where useful. [Sub-issues](https://docs.github.com/en/rest/issues/sub-issues), [Issue dependencies](https://docs.github.com/en/rest/issues/issue-dependencies).
- **Projects V2.** Confirm the project owner and identifier, actual field names and options, and whether the issue is already in the project. Adding an issue to a project and updating a project item's fields are distinct writes. With GraphQL, resolve the issue and project, then use the project item ID and the configured field and option or iteration IDs as needed. Assignees and labels belong to the issue. [Managing Projects via API](https://docs.github.com/en/issues/planning-and-tracking-with-projects/automating-your-project/using-the-api-to-manage-projects).

## Apply and read back

Before a write, check current state for the affected content or metadata. If the state changed in a way that affects the approved proposal, show the new diff and get approval for it. Apply required issue metadata at creation when the tool supports it. For batches, create or update the issues first as needed, then use their actual identifiers for approved relations and project changes. Skip dependent operations if a prerequisite fails. Reuse any applicable items or relations already in place.

Read the issue, relation, or project item again to verify each affected value. If a request times out or returns an ambiguous result, look for the issue or change before retrying. Leave it unverified if you cannot tell whether it took effect. For partial success, report the confirmed issue URLs and exact unapplied or unverified steps. Avoid recreating an issue or re-posting a comment when retrying.

## Manual handoff

If a capability or permission is missing, identify what is unavailable. Provide the approved or proposed title and Markdown body or exact edit, target repository or issue URL, native type or label, relation direction and endpoints, and project and field values where relevant. Say which actions still need approval or manual application and which were verified. If a gap changes the approved outcome, confirm the narrower scope before applying a partial result, including when the available connector can create an issue but cannot set its required native type.

# Decision — Direct n8n Agent Output to Glide Admin Comments (2026-11-03)

Status: APPROVED DIRECTION — DOCUMENTATION ONLY; NOT IMPLEMENTED OR VERIFIED.

## Scope
For Pocket HR Partner, deliver output from the four existing n8n agents to the **admin-side Comments component** of the corresponding Glide request/ticket:
- HR Consultant Agent
- SOP Agent
- Organization Chart Agent
- Form Agent

## Approved flow
1. A Glide user submits a request with an explicit category.
2. The category-specific webhook routes to the corresponding existing n8n agent. **No orchestration agent** is required.
3. The agent produces its output.
4. n8n uses the Glide API to write that output to the correct request's admin-side comment data, using the existing ticket/comment relationship and the required Glide API write mechanism.

## Superseded integration approach
The former Google Sheets synchronization/bridge for **this agent-output-to-admin-comments path** is no longer required. Do not extend or implement that bridge for this purpose. This does **not** authorize removing Google Sheets from unrelated existing workflows or migrating other data.

## Implementation verification required
- Confirm Glide API availability, authentication, applicable table/row write capabilities and plan permissions.
- Inspect the actual Glide Comments component data source and relation (screenshot shows `Ticket_Comments_REL`); determine the precise writable comment table/columns, ticket ID mapping, author identity, and whether the comment should be visible only to admin.
- Ensure the output is attached to the correct ticket, without leaking admin-only content to the requestor.
- Verify end-to-end per category using test requests before enabling production.

## Change boundary
This record is a decision/handoff only. No n8n workflow, Glide app configuration, production data, or API credentials are changed by this documentation commit. Older documentation referring to the Sheet bridge is historical and superseded **only for the scoped output delivery path** described here.
